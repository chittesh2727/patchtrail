import path from 'path';
import { env } from '../config/env';
import { parserRegistry } from '../analyzer/parsers/ParserRegistry';
import {
  parseTsConfigPaths,
  resolveImportSpecifier,
  TsPathConfig,
} from '../analyzer/pathResolver';
import { IFileTreeEntry, ILanguageStat, IRepository, Repository } from '../models/Repository';
import { IImportReference, ParsedFile } from '../models/ParsedFile';
import { fetchBlobContent, fetchRepoTree, GitHubTreeEntry } from './githubService';

const EXCLUDED_DIRS = [
  'node_modules/',
  '.git/',
  'dist/',
  'build/',
  'out/',
  '.next/',
  '.nuxt/',
  'coverage/',
  'vendor/',
  '__pycache__/',
  '.venv/',
  'venv/',
];

const EXTENSION_LANGUAGE_MAP: Record<string, string> = {
  '.ts': 'TypeScript',
  '.tsx': 'TypeScript',
  '.js': 'JavaScript',
  '.jsx': 'JavaScript',
  '.mjs': 'JavaScript',
  '.cjs': 'JavaScript',
  '.py': 'Python',
  '.java': 'Java',
  '.go': 'Go',
  '.rs': 'Rust',
  '.css': 'CSS',
  '.scss': 'CSS',
  '.html': 'HTML',
  '.json': 'JSON',
  '.md': 'Markdown',
  '.yml': 'YAML',
  '.yaml': 'YAML',
};

function isExcludedPath(filePath: string): boolean {
  const normalized = filePath.replace(/^\/+/, '');
  if (EXCLUDED_DIRS.some((dir) => normalized.includes(dir))) return true;
  const base = path.posix.basename(normalized);
  if (base === 'package-lock.json' || base === 'yarn.lock' || base === 'pnpm-lock.yaml') {
    return true;
  }
  if (base.endsWith('.min.js') || base.endsWith('.d.ts')) return true;
  return false;
}

function detectLanguageFromPath(filePath: string): string {
  const ext = path.posix.extname(filePath).toLowerCase();
  return EXTENSION_LANGUAGE_MAP[ext] || 'Other';
}

export async function scanAndParseGitHubRepository(
  repo: IRepository,
  githubToken?: string
): Promise<IRepository> {
  repo.analysisStatus = 'scanning';
  repo.analysisWarnings = [];
  await repo.save();

  try {
    const { entries, truncated } = await fetchRepoTree(
      repo.owner,
      repo.name,
      repo.defaultBranch,
      githubToken
    );

    const warnings: string[] = [];
    if (truncated) {
      warnings.push(
        'GitHub repository tree exceeded API recursive limit and was truncated. Some deep paths may be missing.'
      );
    }

    const filteredEntries = entries.filter((e) => !isExcludedPath(e.path));
    const blobs = filteredEntries.filter((e) => e.type === 'blob');

    // Language breakdown across visible blobs
    const langCounts = new Map<string, number>();
    const fileTree: IFileTreeEntry[] = [];

    for (const entry of filteredEntries.slice(0, 1500)) {
      const lang = entry.type === 'blob' ? detectLanguageFromPath(entry.path) : undefined;
      fileTree.push({
        path: entry.path,
        name: path.posix.basename(entry.path),
        type: entry.type,
        size: entry.size,
        language: lang,
      });
      if (entry.type === 'blob' && lang && lang !== 'Other') {
        langCounts.set(lang, (langCounts.get(lang) || 0) + 1);
      }
    }

    const totalLangFiles = Array.from(langCounts.values()).reduce((a, b) => a + b, 0) || 1;
    const languages: ILanguageStat[] = Array.from(langCounts.entries())
      .map(([language, files]) => ({
        language,
        files,
        percentage: Math.round((files / totalLangFiles) * 100),
      }))
      .sort((a, b) => b.files - a.files);

    // Filter supported JS/TS source blobs respecting file-size limit and count limit
    const supportedBlobs = blobs.filter((b) => parserRegistry.isSupported(b.path));
    const nonSupportedCodeCount = blobs.filter((b) => {
      const lang = detectLanguageFromPath(b.path);
      return ['Python', 'Java', 'Go', 'Rust'].includes(lang);
    }).length;

    if (nonSupportedCodeCount > 0) {
      warnings.push(
        `${nonSupportedCodeCount} non-JS/TS source file(s) (e.g., Python/Java/Go/Rust) were inventoried but skipped by the current JS/TS AST dependency parser.`
      );
    }

    const oversizedBlobs = supportedBlobs.filter(
      (b) => (b.size || 0) > env.maxFileSizeBytes
    );
    if (oversizedBlobs.length > 0) {
      warnings.push(
        `${oversizedBlobs.length} supported file(s) exceeded the ${Math.round(
          env.maxFileSizeBytes / 1024
        )} KB safety limit and were skipped.`
      );
    }

    const eligibleBlobs = supportedBlobs.filter((b) => (b.size || 0) <= env.maxFileSizeBytes);
    if (eligibleBlobs.length > env.maxFilesPerRepo) {
      warnings.push(
        `Repository contains ${eligibleBlobs.length} supported JS/TS files; scanned the first ${env.maxFilesPerRepo} files (MAX_FILES_PER_REPO limit).`
      );
    }

    const blobsToScan: GitHubTreeEntry[] = eligibleBlobs.slice(0, env.maxFilesPerRepo);

    // Optional tsconfig.json for alias resolution
    let tsConfig: TsPathConfig | undefined;
    const tsconfigEntry = blobs.find((b) => b.path === 'tsconfig.json');
    if (tsconfigEntry && (tsconfigEntry.size || 0) <= env.maxFileSizeBytes) {
      try {
        const rawTsConfig = await fetchBlobContent(
          repo.owner,
          repo.name,
          tsconfigEntry.sha,
          githubToken
        );
        tsConfig = parseTsConfigPaths(rawTsConfig);
      } catch {
        // Non-fatal
      }
    }

    // Fetch file contents in small bounded batches to respect GitHub rate limits
    const fetchedContents = new Map<string, { content: string; size: number }>();
    const BATCH_SIZE = 10;
    for (let i = 0; i < blobsToScan.length; i += BATCH_SIZE) {
      const batch = blobsToScan.slice(i, i + BATCH_SIZE);
      const results = await Promise.all(
        batch.map(async (blob) => {
          const content = await fetchBlobContent(repo.owner, repo.name, blob.sha, githubToken);
          return { path: blob.path, content, size: blob.size || Buffer.byteLength(content, 'utf8') };
        })
      );
      for (const item of results) {
        fetchedContents.set(item.path, { content: item.content, size: item.size });
      }
    }

    const knownFiles = new Set<string>(blobsToScan.map((b) => b.path));
    // Also include all eligible paths in knownFiles so unresolved vs out-of-window is distinguishable
    for (const b of eligibleBlobs) knownFiles.add(b.path);

    await ParsedFile.deleteMany({ repositoryId: repo._id });

    const parsedDocs: Array<Record<string, unknown>> = [];
    let edgeCount = 0;

    for (const blob of blobsToScan) {
      const fileData = fetchedContents.get(blob.path);
      if (!fileData) continue;

      const parser = parserRegistry.getParserForFile(blob.path);
      if (!parser) continue;

      const summary = parser.parse(blob.path, fileData.content);
      const imports: IImportReference[] = summary.rawImports.map((imp) => {
        const resolved = resolveImportSpecifier(
          blob.path,
          imp.specifier,
          imp.kind,
          knownFiles,
          tsConfig
        );
        if (
          resolved.resolvedPath &&
          (resolved.confidence === 'confirmed' || resolved.confidence === 'inferred')
        ) {
          edgeCount += 1;
        }
        return {
          specifier: imp.specifier,
          resolvedPath: resolved.resolvedPath,
          kind: imp.kind,
          confidence: resolved.confidence,
          importedSymbols: imp.importedSymbols,
          line: imp.line,
        };
      });

      parsedDocs.push({
        repositoryId: repo._id,
        path: blob.path,
        name: path.posix.basename(blob.path),
        extension: path.posix.extname(blob.path),
        language: summary.language,
        size: fileData.size,
        linesOfCode: summary.linesOfCode,
        moduleRole: summary.moduleRole,
        complexity: summary.complexity,
        isTest: summary.isTest,
        exports: summary.exports,
        imports,
        content: fileData.content,
      });
    }

    if (parsedDocs.length > 0) {
      await ParsedFile.insertMany(parsedDocs);
    }

    repo.fileCount = blobs.length;
    repo.scannedFileCount = parsedDocs.length;
    repo.edgeCount = edgeCount;
    repo.languages = languages;
    repo.fileTree = fileTree;
    repo.analysisWarnings = warnings;
    repo.analysisStatus = warnings.length > 0 ? 'partial' : 'completed';
    repo.lastAnalyzedAt = new Date();
    await repo.save();

    return repo;
  } catch (err) {
    repo.analysisStatus = 'failed';
    repo.analysisWarnings = [
      err instanceof Error ? err.message : 'Repository scan failed unexpectedly',
    ];
    await repo.save();
    throw err;
  }
}
