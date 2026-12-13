export interface User {
  id: string;
  name: string;
  email: string;
  githubUsername: string | null;
  hasPersonalGithubToken: boolean;
  hasServerGithubToken: boolean;
  preferences: {
    theme: 'dark' | 'light';
  };
  createdAt: string;
}

export interface GithubTokenVerification {
  configured: boolean;
  source: 'personal' | 'server' | 'none';
  valid: boolean;
  status: number | null;
  login?: string;
  name?: string;
  scopes?: string | null;
  rateLimitRemaining?: number | null;
  rateLimitLimit?: number | null;
  message: string;
  repoAccess?: {
    fullName: string;
    accessible: boolean;
    status: number | null;
    private?: boolean;
    message: string;
  };
}

export interface SystemHealth {
  status: string;
  service: string;
  databaseMode: 'mongodb' | 'in-memory';
  databaseConnected?: boolean;
  githubTokenConfigured: boolean;
  aiProvider: 'gemini' | 'openai' | 'rule-based';
  aiKeyConfigured: boolean;
  limits: {
    maxFilesPerRepo: number;
    maxFileSizeBytes: number;
  };
}

export interface FileTreeEntry {
  path: string;
  name: string;
  type: 'blob' | 'tree';
  size?: number;
  language?: string;
}

export interface LanguageStat {
  language: string;
  files: number;
  percentage: number;
}

export interface Repository {
  _id: string;
  owner: string;
  name: string;
  fullName: string;
  githubUrl: string;
  defaultBranch: string;
  primaryLanguage: string;
  description?: string;
  stars: number;
  isPrivate: boolean;
  isDemo: boolean;
  analysisStatus: 'pending' | 'scanning' | 'completed' | 'partial' | 'failed';
  analysisWarnings: string[];
  lastAnalyzedAt?: string;
  fileCount: number;
  scannedFileCount: number;
  edgeCount: number;
  languages: LanguageStat[];
  fileTree?: FileTreeEntry[];
  connectedAt: string;
}

export interface ImportReference {
  specifier: string;
  resolvedPath: string | null;
  kind: 'es-import' | 're-export' | 'commonjs-require' | 'dynamic-import';
  confidence: 'confirmed' | 'inferred' | 'external' | 'unresolved';
  importedSymbols: string[];
  line: number;
}

export interface ParsedFile {
  _id: string;
  repositoryId: string;
  path: string;
  name: string;
  extension: string;
  language: string;
  size: number;
  linesOfCode: number;
  moduleRole: string;
  complexity: number;
  isTest: boolean;
  exports: string[];
  imports: ImportReference[];
  content?: string;
}

export interface GraphNodeData {
  id: string;
  path: string;
  name: string;
  language: string;
  linesOfCode: number;
  moduleRole: string;
  complexity: number;
  isTest: boolean;
  exports: string[];
  importsCount: number;
}

export interface GraphEdgeData {
  id: string;
  source: string;
  target: string;
  kind: string;
  confidence: 'confirmed' | 'inferred';
  symbols: string[];
}

export interface PullSummary {
  number: number;
  title: string;
  state: string;
  author: string;
  headRef: string;
  baseRef: string;
  headSha: string;
  updatedAt: string;
  htmlUrl: string;
}

export interface ModifiedFile {
  path: string;
  status: 'added' | 'modified' | 'deleted' | 'renamed';
  additions: number;
  deletions: number;
  changes: number;
  previousPath?: string;
}

export interface AffectedFile {
  path: string;
  impactType: 'direct' | 'transitive';
  depth: number;
  confidence: 'confirmed' | 'inferred';
  dependencyPath: string[];
  moduleRole: string;
  isTest: boolean;
}

export interface RelatedTest {
  path: string;
  relationType: 'confirmed-import' | 'naming-inferred';
  coversFile: string;
}

export interface RiskFactor {
  name: string;
  weight: number;
  score: number;
  weightedContribution: number;
  status: 'measured' | 'heuristic' | 'unknown';
  detail: string;
}

export interface Analysis {
  _id: string;
  repositoryId:
    | string
    | {
        _id: string;
        owner: string;
        name: string;
        fullName: string;
        githubUrl?: string;
        defaultBranch?: string;
        primaryLanguage?: string;
        isDemo?: boolean;
      };
  commitSha: string;
  baseBranch?: string;
  headBranch?: string;
  pullRequestNumber?: number;
  pullRequestTitle?: string;
  modifiedFiles: ModifiedFile[];
  affectedFiles: AffectedFile[];
  dependencies: Array<{
    source: string;
    target: string;
    kind: string;
    confidence: 'confirmed' | 'inferred';
    symbols: string[];
  }>;
  relatedTests: RelatedTest[];
  riskScore: number;
  severity: 'Low' | 'Medium' | 'High' | 'Critical';
  riskFactors: RiskFactor[];
  isIncomplete: boolean;
  warnings: string[];
  analysisStatus: string;
  isDemo: boolean;
  createdAt: string;
}

export interface ChecklistItem {
  id: string;
  label: string;
  category: 'testing' | 'architecture' | 'security' | 'verification';
  checked: boolean;
}

export interface Report {
  _id: string;
  analysisId: string | Partial<Analysis>;
  repositoryId: string | Partial<Repository>;
  title: string;
  summary: string;
  riskFactors: RiskFactor[];
  recommendations: string[];
  testChecklist: ChecklistItem[];
  aiExplanation: string;
  aiMode: 'gemini' | 'openai' | 'rule-based';
  createdAt: string;
}
