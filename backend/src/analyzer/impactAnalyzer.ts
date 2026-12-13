import path from 'path';
import { IAffectedFile, IDependencyEdge, IModifiedFile, IRelatedTest } from '../models/Analysis';
import { IParsedFile } from '../models/ParsedFile';

export interface ImpactAnalysisResult {
  affectedFiles: IAffectedFile[];
  dependencies: IDependencyEdge[];
  relatedTests: IRelatedTest[];
  fanInMap: Map<string, number>;
  warnings: string[];
}

function stripTestSuffix(filePath: string): string {
  const base = path.posix.basename(filePath);
  return base
    .replace(/\.(test|spec)\.(ts|tsx|js|jsx|mjs|cjs)$/i, '')
    .replace(/\.(ts|tsx|js|jsx|mjs|cjs)$/i, '')
    .toLowerCase();
}

export function analyzeChangeImpact(
  parsedFiles: Pick<
    IParsedFile,
    'path' | 'moduleRole' | 'isTest' | 'complexity' | 'imports' | 'exports'
  >[],
  modifiedFiles: IModifiedFile[]
): ImpactAnalysisResult {
  const fileMap = new Map(parsedFiles.map((f) => [f.path, f]));
  const reverseAdj = new Map<string, Array<{ dependent: string; edge: IDependencyEdge }>>();
  const allEdges: IDependencyEdge[] = [];
  const fanInMap = new Map<string, number>();

  for (const file of parsedFiles) {
    for (const imp of file.imports) {
      if (
        imp.resolvedPath &&
        (imp.confidence === 'confirmed' || imp.confidence === 'inferred') &&
        fileMap.has(imp.resolvedPath)
      ) {
        const edge: IDependencyEdge = {
          source: file.path, // source imports target
          target: imp.resolvedPath,
          kind: imp.kind,
          confidence: imp.confidence,
          symbols: imp.importedSymbols || [],
        };
        allEdges.push(edge);
        fanInMap.set(imp.resolvedPath, (fanInMap.get(imp.resolvedPath) || 0) + 1);

        const list = reverseAdj.get(imp.resolvedPath) || [];
        list.push({ dependent: file.path, edge });
        reverseAdj.set(imp.resolvedPath, list);
      }
    }
  }

  const warnings: string[] = [];
  const modifiedSet = new Set(modifiedFiles.map((m) => m.path));

  for (const mod of modifiedFiles) {
    if (!fileMap.has(mod.path)) {
      warnings.push(
        `Changed file "${mod.path}" (${mod.status}) was not in the statically parsed JS/TS file set; downstream impact from this file may be incomplete.`
      );
    }
  }

  // BFS on reverse dependency graph: if A imports B and B changed, A is affected.
  const visited = new Map<string, IAffectedFile>();
  const queue: Array<{
    path: string;
    depth: number;
    confidence: 'confirmed' | 'inferred';
    chain: string[];
  }> = [];

  for (const modPath of modifiedSet) {
    const dependents = reverseAdj.get(modPath) || [];
    for (const { dependent, edge } of dependents) {
      if (modifiedSet.has(dependent)) continue;
      queue.push({
        path: dependent,
        depth: 1,
        confidence: edge.confidence,
        chain: [modPath, dependent],
      });
    }
  }

  while (queue.length > 0) {
    const current = queue.shift()!;
    const existing = visited.get(current.path);
    if (existing && existing.depth <= current.depth) {
      continue;
    }

    const meta = fileMap.get(current.path);
    visited.set(current.path, {
      path: current.path,
      impactType: current.depth === 1 ? 'direct' : 'transitive',
      depth: current.depth,
      confidence: current.confidence,
      dependencyPath: current.chain,
      moduleRole: meta?.moduleRole || 'module',
      isTest: Boolean(meta?.isTest),
    });

    if (current.depth < 8) {
      const nextDependents = reverseAdj.get(current.path) || [];
      for (const { dependent, edge } of nextDependents) {
        if (modifiedSet.has(dependent)) continue;
        const nextConfidence =
          current.confidence === 'confirmed' && edge.confidence === 'confirmed'
            ? 'confirmed'
            : 'inferred';
        queue.push({
          path: dependent,
          depth: current.depth + 1,
          confidence: nextConfidence,
          chain: [...current.chain, dependent],
        });
      }
    }
  }

  const affectedFiles = Array.from(visited.values()).sort((a, b) => a.depth - b.depth);

  // Identify related tests:
  // 1) Confirmed: test files appearing in modifiedSet or affectedFiles (meaning they import a changed/affected module)
  // 2) Inferred by naming convention: *.test.* / *.spec.* sharing stem with a modified or direct affected file
  const relatedTestsMap = new Map<string, IRelatedTest>();

  for (const modPath of modifiedSet) {
    const meta = fileMap.get(modPath);
    if (meta?.isTest) {
      relatedTestsMap.set(modPath, {
        path: modPath,
        relationType: 'confirmed-import',
        coversFile: modPath,
      });
    }
  }

  for (const aff of affectedFiles) {
    if (aff.isTest) {
      relatedTestsMap.set(aff.path, {
        path: aff.path,
        relationType: 'confirmed-import',
        coversFile: aff.dependencyPath[0] || aff.path,
      });
    }
  }

  const targetStems = new Map<string, string>();
  for (const modPath of modifiedSet) {
    const meta = fileMap.get(modPath);
    if (!meta?.isTest) {
      targetStems.set(stripTestSuffix(modPath), modPath);
    }
  }
  for (const aff of affectedFiles) {
    if (!aff.isTest && aff.depth === 1) {
      const stem = stripTestSuffix(aff.path);
      if (!targetStems.has(stem)) {
        targetStems.set(stem, aff.path);
      }
    }
  }

  for (const file of parsedFiles) {
    if (!file.isTest || relatedTestsMap.has(file.path)) continue;
    const stem = stripTestSuffix(file.path);
    const matchedTarget = targetStems.get(stem);
    if (matchedTarget) {
      relatedTestsMap.set(file.path, {
        path: file.path,
        relationType: 'naming-inferred',
        coversFile: matchedTarget,
      });
    }
  }

  return {
    affectedFiles,
    dependencies: allEdges,
    relatedTests: Array.from(relatedTestsMap.values()),
    fanInMap,
    warnings,
  };
}
