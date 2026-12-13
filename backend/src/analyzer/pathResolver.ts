import path from 'path';

export interface TsPathConfig {
  baseUrl?: string;
  paths?: Record<string, string[]>;
}

export interface ResolvedImportResult {
  resolvedPath: string | null;
  confidence: 'confirmed' | 'inferred' | 'external' | 'unresolved';
}

const CANDIDATE_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'];

export function parseTsConfigPaths(rawJson: string): TsPathConfig {
  try {
    // Strip single-line and block comments commonly present in tsconfig.json
    const cleaned = rawJson
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
    const parsed = JSON.parse(cleaned);
    const compilerOptions = parsed?.compilerOptions || {};
    return {
      baseUrl: typeof compilerOptions.baseUrl === 'string' ? compilerOptions.baseUrl : undefined,
      paths:
        compilerOptions.paths && typeof compilerOptions.paths === 'object'
          ? compilerOptions.paths
          : undefined,
    };
  } catch {
    return {};
  }
}

function tryMatchCandidate(candidate: string, knownFiles: Set<string>): string | null {
  const normalized = path.posix.normalize(candidate).replace(/^\.\//, '');

  if (knownFiles.has(normalized)) {
    return normalized;
  }

  for (const ext of CANDIDATE_EXTENSIONS) {
    if (knownFiles.has(`${normalized}${ext}`)) {
      return `${normalized}${ext}`;
    }
  }

  // Handle TypeScript ESM imports like "./foo.js" resolving to "./foo.ts"
  if (normalized.endsWith('.js') || normalized.endsWith('.jsx')) {
    const stem = normalized.replace(/\.(js|jsx)$/, '');
    for (const ext of ['.ts', '.tsx', '.js', '.jsx']) {
      if (knownFiles.has(`${stem}${ext}`)) {
        return `${stem}${ext}`;
      }
    }
  }

  for (const ext of CANDIDATE_EXTENSIONS) {
    const indexCandidate = path.posix.join(normalized, `index${ext}`);
    if (knownFiles.has(indexCandidate)) {
      return indexCandidate;
    }
  }

  return null;
}

export function resolveImportSpecifier(
  fromFilePath: string,
  specifier: string,
  kind: 'es-import' | 're-export' | 'commonjs-require' | 'dynamic-import',
  knownFiles: Set<string>,
  tsConfig?: TsPathConfig
): ResolvedImportResult {
  const cleanSpec = specifier.split('?')[0].split('#')[0];

  // Relative imports
  if (cleanSpec.startsWith('./') || cleanSpec.startsWith('../') || cleanSpec === '.' || cleanSpec === '..') {
    const fromDir = path.posix.dirname(fromFilePath);
    const joined = path.posix.join(fromDir, cleanSpec);
    const matched = tryMatchCandidate(joined, knownFiles);
    if (matched) {
      return {
        resolvedPath: matched,
        confidence: kind === 'dynamic-import' ? 'inferred' : 'confirmed',
      };
    }
    return { resolvedPath: null, confidence: 'unresolved' };
  }

  // Absolute-style repo root import (/src/...)
  if (cleanSpec.startsWith('/')) {
    const matched = tryMatchCandidate(cleanSpec.slice(1), knownFiles);
    if (matched) {
      return { resolvedPath: matched, confidence: 'inferred' };
    }
    return { resolvedPath: null, confidence: 'unresolved' };
  }

  // tsconfig paths alias matching (e.g. "@/*": ["src/*"])
  if (tsConfig?.paths) {
    const base = tsConfig.baseUrl ? tsConfig.baseUrl.replace(/^\.\//, '') : '';
    for (const [pattern, targets] of Object.entries(tsConfig.paths)) {
      const starIdx = pattern.indexOf('*');
      if (starIdx === -1) {
        if (cleanSpec === pattern && targets[0]) {
          const targetPath = base ? path.posix.join(base, targets[0]) : targets[0];
          const matched = tryMatchCandidate(targetPath, knownFiles);
          if (matched) return { resolvedPath: matched, confidence: 'inferred' };
        }
      } else {
        const prefix = pattern.slice(0, starIdx);
        const suffix = pattern.slice(starIdx + 1);
        if (cleanSpec.startsWith(prefix) && cleanSpec.endsWith(suffix)) {
          const wildcardMatch = cleanSpec.slice(prefix.length, cleanSpec.length - suffix.length);
          for (const target of targets) {
            const replaced = target.replace('*', wildcardMatch);
            const targetPath = base ? path.posix.join(base, replaced) : replaced;
            const matched = tryMatchCandidate(targetPath, knownFiles);
            if (matched) return { resolvedPath: matched, confidence: 'inferred' };
          }
        }
      }
    }
  }

  // baseUrl matching
  if (tsConfig?.baseUrl) {
    const base = tsConfig.baseUrl.replace(/^\.\//, '');
    const matched = tryMatchCandidate(path.posix.join(base, cleanSpec), knownFiles);
    if (matched) return { resolvedPath: matched, confidence: 'inferred' };
  }

  // Heuristic for common "@/" or "~/" aliases when tsconfig wasn't present
  if (cleanSpec.startsWith('@/') || cleanSpec.startsWith('~/')) {
    const sub = cleanSpec.slice(2);
    for (const rootCandidate of [sub, `src/${sub}`, `app/${sub}`]) {
      const matched = tryMatchCandidate(rootCandidate, knownFiles);
      if (matched) return { resolvedPath: matched, confidence: 'inferred' };
    }
    return { resolvedPath: null, confidence: 'unresolved' };
  }

  // Otherwise third-party npm / Node built-in package
  return { resolvedPath: null, confidence: 'external' };
}
