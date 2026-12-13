export type ModuleRole =
  | 'controller'
  | 'service'
  | 'route'
  | 'model'
  | 'middleware'
  | 'auth'
  | 'component'
  | 'hook'
  | 'utility'
  | 'config'
  | 'test'
  | 'entrypoint'
  | 'module';

export interface RawImport {
  specifier: string;
  kind: 'es-import' | 're-export' | 'commonjs-require' | 'dynamic-import';
  importedSymbols: string[];
  line: number;
}

export interface ParsedSourceSummary {
  language: string;
  linesOfCode: number;
  complexity: number;
  isTest: boolean;
  moduleRole: ModuleRole;
  exports: string[];
  rawImports: RawImport[];
}

export interface LanguageParser {
  readonly id: string;
  readonly supportedExtensions: string[];
  readonly languageName: string;
  parse(filePath: string, content: string): ParsedSourceSummary;
}

export function classifyModuleRole(filePath: string): { role: ModuleRole; isTest: boolean } {
  const lower = filePath.toLowerCase();
  const base = lower.split('/').pop() || lower;

  const isTest =
    /\.(test|spec)\.(ts|tsx|js|jsx|mjs|cjs|py|java)$/.test(base) ||
    /(^|\/)(__tests__|tests|test|spec)\//.test(lower);

  if (isTest) return { role: 'test', isTest: true };
  if (/(^|\/)(auth|security|oauth|jwt|session)\//.test(lower)) {
    return { role: 'auth', isTest: false };
  }
  if (/(^|\/)controllers?\//.test(lower) || base.includes('controller')) {
    return { role: 'controller', isTest: false };
  }
  if (/(^|\/)middlewares?\//.test(lower) || base.includes('middleware')) {
    return { role: 'middleware', isTest: false };
  }
  if (base.includes('auth') || base.includes('jwt') || base.includes('oauth')) {
    return { role: 'auth', isTest: false };
  }
  if (/(^|\/)services?\//.test(lower) || base.includes('service')) {
    return { role: 'service', isTest: false };
  }
  if (/(^|\/)routes?\//.test(lower) || base.includes('route') || base.includes('router')) {
    return { role: 'route', isTest: false };
  }
  if (/(^|\/)(models?|schemas?|entities)\//.test(lower) || base.includes('model')) {
    return { role: 'model', isTest: false };
  }
  if (/(^|\/)hooks?\//.test(lower) || /^use[A-Z]/.test(filePath.split('/').pop() || '')) {
    return { role: 'hook', isTest: false };
  }
  if (/(^|\/)(components?|pages?|views?|ui)\//.test(lower) || lower.endsWith('.tsx') || lower.endsWith('.jsx')) {
    return { role: 'component', isTest: false };
  }
  if (/(^|\/)(config|configs|env)\//.test(lower) || base.includes('config')) {
    return { role: 'config', isTest: false };
  }
  if (/(^|\/)(utils?|helpers?|lib|shared)\//.test(lower)) {
    return { role: 'utility', isTest: false };
  }
  if (/^(src\/)?(index|main|app|server)\.(ts|tsx|js|jsx|mjs|cjs)$/.test(lower)) {
    return { role: 'entrypoint', isTest: false };
  }
  return { role: 'module', isTest: false };
}
