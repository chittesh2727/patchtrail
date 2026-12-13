import path from 'path';
import { Types } from 'mongoose';
import { parserRegistry } from '../analyzer/parsers/ParserRegistry';
import { resolveImportSpecifier } from '../analyzer/pathResolver';
import { IModifiedFile } from '../models/Analysis';
import { IImportReference, ParsedFile } from '../models/ParsedFile';
import { IRepository, Repository } from '../models/Repository';
import { GitHubPullSummary } from './githubService';
import { runImpactAndPassportAnalysis } from './analysisOrchestrator';

interface DemoFileSpec {
  path: string;
  content: string;
}

const DEMO_REPO_FILES: DemoFileSpec[] = [
  {
    path: 'src/config/env.ts',
    content: `export const config = {
  jwtIssuer: 'commerce-platform',
  tokenTtlSeconds: 900,
  refreshTtlDays: 7,
  taxRate: 0.0825,
};
`,
  },
  {
    path: 'src/services/authService.ts',
    content: `import { config } from '../config/env';

export interface SessionClaims {
  userId: string;
  role: 'customer' | 'admin';
  issuedAt: number;
}

export function issueSessionToken(userId: string, role: 'customer' | 'admin'): string {
  const payload: SessionClaims = {
    userId,
    role,
    issuedAt: Date.now(),
  };
  return Buffer.from(JSON.stringify({ ...payload, iss: config.jwtIssuer })).toString('base64url');
}

export function verifySessionToken(token: string): SessionClaims | null {
  if (!token || token.length < 10) return null;
  try {
    const decoded = JSON.parse(Buffer.from(token, 'base64url').toString('utf8'));
    if (decoded.iss !== config.jwtIssuer || !decoded.userId) return null;
    return decoded;
  } catch {
    return null;
  }
}
`,
  },
  {
    path: 'src/middleware/requireAuth.ts',
    content: `import { verifySessionToken, SessionClaims } from '../services/authService';

export interface AuthenticatedContext {
  claims: SessionClaims;
}

export function requireAuthMiddleware(authHeader?: string): AuthenticatedContext {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new Error('Missing bearer token');
  }
  const claims = verifySessionToken(authHeader.slice(7));
  if (!claims) {
    throw new Error('Invalid or expired session');
  }
  return { claims };
}
`,
  },
  {
    path: 'src/services/userService.ts',
    content: `import { verifySessionToken } from './authService';

export interface UserProfile {
  id: string;
  email: string;
  tier: 'standard' | 'pro';
}

export async function getUserBySession(token: string): Promise<UserProfile> {
  const claims = verifySessionToken(token);
  if (!claims) throw new Error('Unauthorized');
  return {
    id: claims.userId,
    email: \`\${claims.userId}@example.com\`,
    tier: claims.role === 'admin' ? 'pro' : 'standard',
  };
}
`,
  },
  {
    path: 'src/controllers/authController.ts',
    content: `import { issueSessionToken, verifySessionToken } from '../services/authService';
import { getUserBySession } from '../services/userService';

export async function loginHandler(userId: string) {
  const token = issueSessionToken(userId, 'customer');
  return { token };
}

export async function currentUserHandler(token: string) {
  const claims = verifySessionToken(token);
  if (!claims) throw new Error('Invalid token');
  return getUserBySession(token);
}
`,
  },
  {
    path: 'src/controllers/profileController.ts',
    content: `import { requireAuthMiddleware } from '../middleware/requireAuth';
import { getUserBySession } from '../services/userService';

export async function getProfile(authHeader: string) {
  const { claims } = requireAuthMiddleware(authHeader);
  const profile = await getUserBySession(authHeader.slice(7));
  return { userId: claims.userId, profile };
}
`,
  },
  {
    path: 'src/services/cartService.ts',
    content: `import { config } from '../config/env';
import { getUserBySession } from './userService';

export interface CartItem {
  sku: string;
  unitPrice: number;
  quantity: number;
}

export async function calculateCartTotals(token: string, items: CartItem[], promoCode?: string) {
  const user = await getUserBySession(token);
  const subtotal = items.reduce((acc, item) => acc + item.unitPrice * item.quantity, 0);
  const discount = promoCode === 'VIP20' || user.tier === 'pro' ? subtotal * 0.2 : 0;
  const taxable = Math.max(0, subtotal - discount);
  const tax = Number((taxable * config.taxRate).toFixed(2));
  return { subtotal, discount, tax, total: Number((taxable + tax).toFixed(2)) };
}
`,
  },
  {
    path: 'src/services/paymentGateway.ts',
    content: `export interface ChargeRequest {
  orderId: string;
  amount: number;
  currency: string;
}

export async function authorizeCharge(req: ChargeRequest) {
  if (req.amount <= 0) throw new Error('Charge amount must be positive');
  return { transactionId: \`tx_\${req.orderId}\`, status: 'authorized' as const };
}
`,
  },
  {
    path: 'src/controllers/orderController.ts',
    content: `import { requireAuthMiddleware } from '../middleware/requireAuth';
import { calculateCartTotals, CartItem } from '../services/cartService';
import { authorizeCharge } from '../services/paymentGateway';

export async function submitOrder(authHeader: string, items: CartItem[], promoCode?: string) {
  const { claims } = requireAuthMiddleware(authHeader);
  const totals = await calculateCartTotals(authHeader.slice(7), items, promoCode);
  const charge = await authorizeCharge({
    orderId: \`ord_\${claims.userId}\`,
    amount: totals.total,
    currency: 'USD',
  });
  return { orderId: charge.transactionId, totals, status: charge.status };
}
`,
  },
  {
    path: 'src/routes/apiRouter.ts',
    content: `import { loginHandler, currentUserHandler } from '../controllers/authController';
import { getProfile } from '../controllers/profileController';
import { submitOrder } from '../controllers/orderController';

export const routes = {
  'POST /auth/login': loginHandler,
  'GET /auth/me': currentUserHandler,
  'GET /profile': getProfile,
  'POST /orders': submitOrder,
};
`,
  },
  {
    path: 'src/index.ts',
    content: `import { routes } from './routes/apiRouter';

export function bootstrapServer() {
  return { routeCount: Object.keys(routes).length, status: 'ready' };
}
`,
  },
  {
    path: 'tests/authService.test.ts',
    content: `import { issueSessionToken, verifySessionToken } from '../src/services/authService';

export function testTokenRoundTrip() {
  const token = issueSessionToken('u_123', 'customer');
  const claims = verifySessionToken(token);
  if (!claims || claims.userId !== 'u_123') throw new Error('Assertion failed');
}
`,
  },
  {
    path: 'tests/orderFlow.test.ts',
    content: `import { submitOrder } from '../src/controllers/orderController';
import { issueSessionToken } from '../src/services/authService';

export async function testOrderCheckout() {
  const token = issueSessionToken('u_999', 'pro');
  return submitOrder(\`Bearer \${token}\`, [{ sku: 'SKU-1', unitPrice: 50, quantity: 2 }]);
}
`,
  },
];

export const DEMO_PULL_REQUESTS: Array<
  GitHubPullSummary & { files: IModifiedFile[] }
> = [
  {
    number: 42,
    title: 'Harden session token claims & rotate JWT issuer format',
    state: 'open',
    author: 'alex-dev',
    headRef: 'feat/session-claims-v2',
    baseRef: 'main',
    headSha: '9f4a21c8e7b104431a2f8b0c9d5e6a1122334455',
    updatedAt: new Date().toISOString(),
    htmlUrl: 'https://github.com/patchtrail-demo/commerce-platform/pull/42',
    files: [
      {
        path: 'src/services/authService.ts',
        status: 'modified',
        additions: 24,
        deletions: 9,
        changes: 33,
      },
      {
        path: 'src/middleware/requireAuth.ts',
        status: 'modified',
        additions: 11,
        deletions: 4,
        changes: 15,
      },
    ],
  },
  {
    number: 39,
    title: 'Support tiered promo codes in cart calculation',
    state: 'open',
    author: 'maya-eng',
    headRef: 'feat/promo-tiers',
    baseRef: 'main',
    headSha: '3b18d702aa91f5c6e44019881bcde12004998877',
    updatedAt: new Date(Date.now() - 86400000).toISOString(),
    htmlUrl: 'https://github.com/patchtrail-demo/commerce-platform/pull/39',
    files: [
      {
        path: 'src/services/cartService.ts',
        status: 'modified',
        additions: 18,
        deletions: 5,
        changes: 23,
      },
    ],
  },
];

export async function provisionDemoRepository(userId: string): Promise<{
  repository: IRepository;
  analysisId: string;
  reportId: string;
}> {
  const existing = await Repository.findOne({
    userId: new Types.ObjectId(userId),
    fullName: 'patchtrail-demo/commerce-platform',
    isDemo: true,
  });

  if (existing) {
    const { analysis, report } = await runImpactAndPassportAnalysis({
      repo: existing,
      userId,
      commitSha: DEMO_PULL_REQUESTS[0].headSha,
      baseBranch: DEMO_PULL_REQUESTS[0].baseRef,
      headBranch: DEMO_PULL_REQUESTS[0].headRef,
      pullRequestNumber: DEMO_PULL_REQUESTS[0].number,
      pullRequestTitle: DEMO_PULL_REQUESTS[0].title,
      modifiedFiles: DEMO_PULL_REQUESTS[0].files,
      isDemo: true,
    });
    return {
      repository: existing,
      analysisId: String(analysis._id),
      reportId: String(report._id),
    };
  }

  const knownFiles = new Set(DEMO_REPO_FILES.map((f) => f.path));
  const fileTree = DEMO_REPO_FILES.map((f) => ({
    path: f.path,
    name: path.posix.basename(f.path),
    type: 'blob' as const,
    size: Buffer.byteLength(f.content, 'utf8'),
    language: 'TypeScript',
  }));

  const repo = await Repository.create({
    owner: 'patchtrail-demo',
    name: 'commerce-platform',
    fullName: 'patchtrail-demo/commerce-platform',
    githubUrl: 'https://github.com/patchtrail-demo/commerce-platform',
    defaultBranch: 'main',
    primaryLanguage: 'TypeScript',
    description:
      '[DEMO REPOSITORY] Sample TypeScript e-commerce backend analyzed by PatchTrail real AST engine.',
    stars: 0,
    isPrivate: false,
    isDemo: true,
    analysisStatus: 'completed',
    analysisWarnings: [
      'Demo Mode active: analyzing built-in sample TypeScript repository with PatchTrail AST parser.',
    ],
    lastAnalyzedAt: new Date(),
    fileCount: DEMO_REPO_FILES.length,
    scannedFileCount: DEMO_REPO_FILES.length,
    edgeCount: 0,
    languages: [{ language: 'TypeScript', files: DEMO_REPO_FILES.length, percentage: 100 }],
    fileTree,
    userId: new Types.ObjectId(userId),
  });

  let edgeCount = 0;
  const parsedDocs: Array<Record<string, unknown>> = [];

  for (const spec of DEMO_REPO_FILES) {
    const parser = parserRegistry.getParserForFile(spec.path)!;
    const summary = parser.parse(spec.path, spec.content);
    const imports: IImportReference[] = summary.rawImports.map((imp) => {
      const resolved = resolveImportSpecifier(spec.path, imp.specifier, imp.kind, knownFiles);
      if (resolved.resolvedPath) edgeCount += 1;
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
      path: spec.path,
      name: path.posix.basename(spec.path),
      extension: path.posix.extname(spec.path),
      language: summary.language,
      size: Buffer.byteLength(spec.content, 'utf8'),
      linesOfCode: summary.linesOfCode,
      moduleRole: summary.moduleRole,
      complexity: summary.complexity,
      isTest: summary.isTest,
      exports: summary.exports,
      imports,
      content: spec.content,
    });
  }

  await ParsedFile.insertMany(parsedDocs);
  repo.edgeCount = edgeCount;
  await repo.save();

  const pr = DEMO_PULL_REQUESTS[0];
  const { analysis, report } = await runImpactAndPassportAnalysis({
    repo,
    userId,
    commitSha: pr.headSha,
    baseBranch: pr.baseRef,
    headBranch: pr.headRef,
    pullRequestNumber: pr.number,
    pullRequestTitle: pr.title,
    modifiedFiles: pr.files,
    isDemo: true,
  });

  return {
    repository: repo,
    analysisId: String(analysis._id),
    reportId: String(report._id),
  };
}
