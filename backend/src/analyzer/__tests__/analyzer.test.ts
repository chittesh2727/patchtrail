import { describe, expect, it } from 'vitest';
import { TypeScriptJavaScriptParser } from '../parsers/TypeScriptParser';
import { parseTsConfigPaths, resolveImportSpecifier } from '../pathResolver';
import { analyzeChangeImpact } from '../impactAnalyzer';
import { calculateExplainableRisk } from '../riskEngine';
import { parseGitHubUrl } from '../../services/githubService';
import { buildPassportPdfBuffer } from '../../services/pdfService';
import { IAnalysis } from '../../models/Analysis';
import { IReport } from '../../models/Report';
import { IRepository } from '../../models/Repository';

describe('TypeScriptJavaScriptParser', () => {
  const parser = new TypeScriptJavaScriptParser();

  it('extracts ES imports, re-exports, CommonJS requires, exports, and complexity', () => {
    const source = `
      import { verifyToken } from '../services/authService';
      const fs = require('fs');
      export { formatUser } from './userHelper';

      export function handleRequest(flag: boolean) {
        if (flag && true) {
          return verifyToken('abc');
        }
        return null;
      }
    `;
    const result = parser.parse('src/controllers/authController.ts', source);
    expect(result.moduleRole).toBe('controller');
    expect(result.isTest).toBe(false);
    expect(result.exports).toContain('handleRequest');
    expect(result.exports).toContain('formatUser');
    expect(result.complexity).toBeGreaterThanOrEqual(3);
    expect(result.rawImports.map((i) => i.specifier)).toEqual([
      '../services/authService',
      'fs',
      './userHelper',
    ]);
  });
});

describe('Path Resolver', () => {
  it('resolves relative, index, and tsconfig alias imports accurately', () => {
    const known = new Set([
      'src/services/authService.ts',
      'src/controllers/index.ts',
      'src/utils/logger.ts',
    ]);
    const tsConfig = parseTsConfigPaths(`{
      "compilerOptions": {
        "baseUrl": ".",
        "paths": { "@/*": ["src/*"] }
      }
    }`);

    const rel = resolveImportSpecifier(
      'src/controllers/authController.ts',
      '../services/authService',
      'es-import',
      known,
      tsConfig
    );
    expect(rel).toEqual({ resolvedPath: 'src/services/authService.ts', confidence: 'confirmed' });

    const idx = resolveImportSpecifier(
      'src/index.ts',
      './controllers',
      'es-import',
      known,
      tsConfig
    );
    expect(idx).toEqual({ resolvedPath: 'src/controllers/index.ts', confidence: 'confirmed' });

    const alias = resolveImportSpecifier(
      'src/services/authService.ts',
      '@/utils/logger',
      'es-import',
      known,
      tsConfig
    );
    expect(alias).toEqual({ resolvedPath: 'src/utils/logger.ts', confidence: 'inferred' });

    const ext = resolveImportSpecifier('src/index.ts', 'express', 'es-import', known, tsConfig);
    expect(ext).toEqual({ resolvedPath: null, confidence: 'external' });
  });
});

describe('Impact Analyzer & Risk Engine', () => {
  it('traces direct and transitive reverse dependencies and keeps test coverage marked unknown', () => {
    const parsedFiles = [
      {
        path: 'src/services/authService.ts',
        moduleRole: 'auth',
        isTest: false,
        complexity: 5,
        exports: ['verifyToken'],
        imports: [],
      },
      {
        path: 'src/controllers/authController.ts',
        moduleRole: 'controller',
        isTest: false,
        complexity: 4,
        exports: ['login'],
        imports: [
          {
            specifier: '../services/authService',
            resolvedPath: 'src/services/authService.ts',
            kind: 'es-import' as const,
            confidence: 'confirmed' as const,
            importedSymbols: ['verifyToken'],
            line: 1,
          },
        ],
      },
      {
        path: 'src/routes/api.ts',
        moduleRole: 'route',
        isTest: false,
        complexity: 2,
        exports: ['router'],
        imports: [
          {
            specifier: '../controllers/authController',
            resolvedPath: 'src/controllers/authController.ts',
            kind: 'es-import' as const,
            confidence: 'confirmed' as const,
            importedSymbols: ['login'],
            line: 1,
          },
        ],
      },
      {
        path: 'tests/authService.test.ts',
        moduleRole: 'test',
        isTest: true,
        complexity: 2,
        exports: [],
        imports: [
          {
            specifier: '../src/services/authService',
            resolvedPath: 'src/services/authService.ts',
            kind: 'es-import' as const,
            confidence: 'confirmed' as const,
            importedSymbols: ['verifyToken'],
            line: 1,
          },
        ],
      },
    ];

    const modifiedFiles = [
      {
        path: 'src/services/authService.ts',
        status: 'modified' as const,
        additions: 15,
        deletions: 4,
        changes: 19,
      },
    ];

    const impact = analyzeChangeImpact(parsedFiles, modifiedFiles);
    expect(impact.affectedFiles.find((f) => f.path === 'src/controllers/authController.ts')?.impactType).toBe('direct');
    expect(impact.affectedFiles.find((f) => f.path === 'src/routes/api.ts')?.impactType).toBe('transitive');
    expect(impact.affectedFiles.find((f) => f.path === 'src/routes/api.ts')?.dependencyPath).toEqual([
      'src/services/authService.ts',
      'src/controllers/authController.ts',
      'src/routes/api.ts',
    ]);
    expect(impact.relatedTests[0].path).toBe('tests/authService.test.ts');

    const parsedFilesMap = new Map(parsedFiles.map((f) => [f.path, f]));
    const risk = calculateExplainableRisk({
      totalParsedFiles: parsedFiles.length,
      modifiedFiles,
      affectedFiles: impact.affectedFiles,
      relatedTests: impact.relatedTests,
      parsedFilesMap,
      fanInMap: impact.fanInMap,
    });

    expect(risk.riskScore).toBeGreaterThanOrEqual(0);
    expect(risk.riskScore).toBeLessThanOrEqual(100);
    const coverageFactor = risk.riskFactors.find((f) => f.name === 'Test Coverage');
    expect(coverageFactor?.status).toBe('unknown');
    expect(coverageFactor?.detail).toContain('Unknown');
    expect(coverageFactor?.detail).toContain('uncertainty penalty');
  });

  it('validates GitHub repository URLs safely', () => {
    expect(parseGitHubUrl('https://github.com/facebook/react').fullName).toBe('facebook/react');
    expect(parseGitHubUrl('vercel/next.js').fullName).toBe('vercel/next.js');
    expect(() => parseGitHubUrl('https://evil.example.com/a/b')).toThrow();
  });

  it('paginates Change Impact Passport PDF cleanly across multiple pages with all sections', async () => {
    const modifiedFiles = Array.from({ length: 18 }, (_, i) => ({
      path: `src/services/module${i}.ts`,
      status: 'modified' as const,
      additions: 10 + i,
      deletions: 3,
      changes: 13 + i,
    }));
    const affectedFiles = Array.from({ length: 24 }, (_, i) => ({
      path: `src/routes/handler${i}.ts`,
      impactType: (i % 2 === 0 ? 'direct' : 'transitive') as 'direct' | 'transitive',
      depth: i % 2 === 0 ? 1 : 2,
      confidence: 'confirmed' as const,
      dependencyPath: ['src/services/module0.ts', `src/routes/handler${i}.ts`],
      moduleRole: 'route',
      isTest: false,
    }));

    const mockRepo = {
      fullName: 'acme/sample-service',
      githubUrl: 'https://github.com/acme/sample-service',
      primaryLanguage: 'TypeScript',
      defaultBranch: 'main',
      scannedFileCount: 42,
    } as unknown as IRepository;

    const mockAnalysis = {
      pullRequestNumber: 12,
      pullRequestTitle: 'Harden auth & routing pipeline',
      baseBranch: 'main',
      headBranch: 'feat/auth-hardening',
      commitSha: 'abcdef1234567890',
      riskScore: 68,
      severity: 'High',
      isDemo: false,
      modifiedFiles,
      affectedFiles,
      relatedTests: [],
    } as unknown as IAnalysis;

    const mockReport = {
      _id: '65f000000000000000000001',
      createdAt: new Date('2026-12-13T10:00:00Z'),
      aiMode: 'rule-based',
      summary: 'Summary of verified impact across 18 modified and 24 affected modules.',
      aiExplanation: 'Paragraph one of technical explanation.\n\nParagraph two covering downstream route impacts.',
      recommendations: ['Add integration coverage for modified handlers.', 'Verify auth middleware behavior.'],
      testChecklist: [
        { id: '1', category: 'security', label: 'Audit token validation path', checked: false },
        { id: '2', category: 'testing', label: 'Run regression tests', checked: true },
      ],
      riskFactors: [
        {
          name: 'Dependency Impact',
          weight: 0.35,
          score: 80,
          weightedContribution: 28,
          status: 'measured' as const,
          detail: '12 direct and 12 transitive module(s) depend on modified files.',
        },
        {
          name: 'Test Coverage',
          weight: 0.2,
          score: 85,
          weightedContribution: 17,
          status: 'unknown' as const,
          detail: 'Runtime line/branch coverage is Unknown.',
        },
      ],
    } as unknown as IReport;

    const buf = await buildPassportPdfBuffer(mockReport, mockAnalysis, mockRepo);
    expect(buf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(buf.length).toBeGreaterThan(2500);

    // Count PDF page objects (/Type /Page excluding /Pages)
    const raw = buf.toString('latin1');
    const pageMatches = raw.match(/\/Type\s*\/Page\b/g) || [];
    expect(pageMatches.length).toBeGreaterThanOrEqual(2);
  });
});
