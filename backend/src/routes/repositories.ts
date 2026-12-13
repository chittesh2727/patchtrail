import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { AuthRequest, requireAuth } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { Analysis } from '../models/Analysis';
import { ParsedFile } from '../models/ParsedFile';
import { Report } from '../models/Report';
import { Repository } from '../models/Repository';
import { runImpactAndPassportAnalysis } from '../services/analysisOrchestrator';
import { DEMO_PULL_REQUESTS, provisionDemoRepository } from '../services/demoSeedService';
import {
  fetchBranchComparison,
  fetchPullRequestDetail,
  fetchRepoBranches,
  fetchRepoMetadata,
  fetchRepoPulls,
  parseGitHubUrl,
} from '../services/githubService';
import { scanAndParseGitHubRepository } from '../services/repoScannerService';
import { resolveEffectiveGithubToken } from '../utils/userToken';

const router = Router();
router.use(requireAuth);

const connectSchema = z.object({
  githubUrl: z.string().min(3).max(300),
  branch: z.string().trim().max(120).optional(),
});

const compareSchema = z.object({
  base: z.string().min(1).max(120),
  head: z.string().min(1).max(120),
});

async function findOwnedRepo(repoId: string, userId: string) {
  if (!Types.ObjectId.isValid(repoId)) {
    throw new AppError('Invalid repository ID', 400, 'INVALID_ID');
  }
  const repo = await Repository.findOne({
    _id: repoId,
    userId: new Types.ObjectId(userId),
  });
  if (!repo) {
    throw new AppError('Repository not found', 404, 'REPO_NOT_FOUND');
  }
  return repo;
}

router.post('/demo', async (req: AuthRequest, res, next) => {
  try {
    const result = await provisionDemoRepository(req.userId!);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/connect', async (req: AuthRequest, res, next) => {
  try {
    const parsed = connectSchema.parse(req.body);
    const ref = parseGitHubUrl(parsed.githubUrl);
    const token = await resolveEffectiveGithubToken(req.userId!);

    const metadata = await fetchRepoMetadata(ref.owner, ref.name, token);
    const existing = await Repository.findOne({
      userId: new Types.ObjectId(req.userId),
      fullName: metadata.fullName,
      isDemo: false,
    });

    if (existing) {
      existing.defaultBranch = parsed.branch || metadata.defaultBranch;
      existing.primaryLanguage = metadata.primaryLanguage;
      existing.description = metadata.description;
      existing.stars = metadata.stars;
      await existing.save();
      res.json({ repository: existing, alreadyConnected: true });
      return;
    }

    const repo = await Repository.create({
      owner: metadata.owner,
      name: metadata.name,
      fullName: metadata.fullName,
      githubUrl: metadata.githubUrl,
      defaultBranch: parsed.branch || metadata.defaultBranch,
      primaryLanguage: metadata.primaryLanguage,
      description: metadata.description,
      stars: metadata.stars,
      isPrivate: metadata.isPrivate,
      isDemo: false,
      analysisStatus: 'pending',
      userId: new Types.ObjectId(req.userId),
    });

    res.status(201).json({ repository: repo, alreadyConnected: false });
  } catch (err) {
    next(err);
  }
});

router.get('/', async (req: AuthRequest, res, next) => {
  try {
    const repos = await Repository.find({ userId: new Types.ObjectId(req.userId) })
      .select('-fileTree')
      .sort({ connectedAt: -1 });
    res.json({ repositories: repos });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req: AuthRequest, res, next) => {
  try {
    const repo = await findOwnedRepo(String(req.params.id), req.userId!);
    res.json({ repository: repo });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req: AuthRequest, res, next) => {
  try {
    const repo = await findOwnedRepo(String(req.params.id), req.userId!);
    await Promise.all([
      ParsedFile.deleteMany({ repositoryId: repo._id }),
      Analysis.deleteMany({ repositoryId: repo._id }),
      Report.deleteMany({ repositoryId: repo._id }),
      Repository.deleteOne({ _id: repo._id }),
    ]);
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/analyze', async (req: AuthRequest, res, next) => {
  try {
    const repo = await findOwnedRepo(String(req.params.id), req.userId!);
    if (repo.isDemo) {
      const demo = await provisionDemoRepository(req.userId!);
      res.json({ repository: demo.repository });
      return;
    }
    const token = await resolveEffectiveGithubToken(req.userId!);
    const updated = await scanAndParseGitHubRepository(repo, token);
    res.json({ repository: updated });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/files', async (req: AuthRequest, res, next) => {
  try {
    const repo = await findOwnedRepo(String(req.params.id), req.userId!);
    const parsedFiles = await ParsedFile.find({ repositoryId: repo._id })
      .select('-content')
      .sort({ path: 1 });
    res.json({
      fileTree: repo.fileTree,
      parsedFiles,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/file', async (req: AuthRequest, res, next) => {
  try {
    const repo = await findOwnedRepo(String(req.params.id), req.userId!);
    const filePath = String(req.query.path || '');
    if (!filePath) {
      throw new AppError('File path query parameter is required', 400, 'MISSING_PATH');
    }
    const parsedFile = await ParsedFile.findOne({ repositoryId: repo._id, path: filePath });
    if (!parsedFile) {
      throw new AppError(
        'File was not parsed or is outside supported JS/TS source limits',
        404,
        'FILE_NOT_FOUND'
      );
    }
    res.json({ file: parsedFile });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/graph', async (req: AuthRequest, res, next) => {
  try {
    const repo = await findOwnedRepo(String(req.params.id), req.userId!);
    const files = await ParsedFile.find({ repositoryId: repo._id }).select(
      'path name language linesOfCode moduleRole complexity isTest exports imports'
    );

    const filePathSet = new Set(files.map((f) => f.path));
    const nodes = files.map((f) => ({
      id: f.path,
      path: f.path,
      name: f.name,
      language: f.language,
      linesOfCode: f.linesOfCode,
      moduleRole: f.moduleRole,
      complexity: f.complexity,
      isTest: f.isTest,
      exports: f.exports,
      importsCount: f.imports.filter((i) => i.resolvedPath && filePathSet.has(i.resolvedPath)).length,
    }));

    const edges: Array<{
      id: string;
      source: string;
      target: string;
      kind: string;
      confidence: string;
      symbols: string[];
    }> = [];

    for (const f of files) {
      for (const imp of f.imports) {
        if (
          imp.resolvedPath &&
          filePathSet.has(imp.resolvedPath) &&
          (imp.confidence === 'confirmed' || imp.confidence === 'inferred')
        ) {
          edges.push({
            id: `${f.path}->${imp.resolvedPath}:${imp.line}`,
            source: f.path,
            target: imp.resolvedPath,
            kind: imp.kind,
            confidence: imp.confidence,
            symbols: imp.importedSymbols,
          });
        }
      }
    }

    res.json({ nodes, edges, repository: repo });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/branches', async (req: AuthRequest, res, next) => {
  try {
    const repo = await findOwnedRepo(String(req.params.id), req.userId!);
    if (repo.isDemo) {
      res.json({
        branches: ['main', 'feat/session-claims-v2', 'feat/promo-tiers'],
      });
      return;
    }
    const token = await resolveEffectiveGithubToken(req.userId!);
    const branches = await fetchRepoBranches(repo.owner, repo.name, token);
    res.json({ branches });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/pulls', async (req: AuthRequest, res, next) => {
  try {
    const repo = await findOwnedRepo(String(req.params.id), req.userId!);
    if (repo.isDemo) {
      res.json({ pulls: DEMO_PULL_REQUESTS });
      return;
    }
    const token = await resolveEffectiveGithubToken(req.userId!);
    const pulls = await fetchRepoPulls(repo.owner, repo.name, token);
    res.json({ pulls });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/pulls/:number/analyze', async (req: AuthRequest, res, next) => {
  try {
    const repo = await findOwnedRepo(String(req.params.id), req.userId!);
    const prNumber = Number(req.params.number);
    if (!Number.isInteger(prNumber) || prNumber <= 0) {
      throw new AppError('Invalid pull request number', 400, 'INVALID_PR_NUMBER');
    }

    if (repo.scannedFileCount === 0 && !repo.isDemo) {
      const token = await resolveEffectiveGithubToken(req.userId!);
      await scanAndParseGitHubRepository(repo, token);
    }

    if (repo.isDemo) {
      const demoPr =
        DEMO_PULL_REQUESTS.find((p) => p.number === prNumber) || DEMO_PULL_REQUESTS[0];
      const { analysis, report } = await runImpactAndPassportAnalysis({
        repo,
        userId: req.userId!,
        commitSha: demoPr.headSha,
        baseBranch: demoPr.baseRef,
        headBranch: demoPr.headRef,
        pullRequestNumber: demoPr.number,
        pullRequestTitle: demoPr.title,
        modifiedFiles: demoPr.files,
        isDemo: true,
      });
      res.status(201).json({ analysis, report });
      return;
    }

    const token = await resolveEffectiveGithubToken(req.userId!);
    const prDetail = await fetchPullRequestDetail(repo.owner, repo.name, prNumber, token);
    const { analysis, report } = await runImpactAndPassportAnalysis({
      repo,
      userId: req.userId!,
      commitSha: prDetail.headSha,
      baseBranch: prDetail.baseRef,
      headBranch: prDetail.headRef,
      pullRequestNumber: prDetail.number,
      pullRequestTitle: prDetail.title,
      modifiedFiles: prDetail.files,
      isDemo: false,
    });

    res.status(201).json({ analysis, report });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/compare/analyze', async (req: AuthRequest, res, next) => {
  try {
    const repo = await findOwnedRepo(String(req.params.id), req.userId!);
    const parsed = compareSchema.parse(req.body);

    if (repo.scannedFileCount === 0 && !repo.isDemo) {
      const token = await resolveEffectiveGithubToken(req.userId!);
      await scanAndParseGitHubRepository(repo, token);
    }

    if (repo.isDemo) {
      const demoPr =
        DEMO_PULL_REQUESTS.find((p) => p.headRef === parsed.head) || DEMO_PULL_REQUESTS[0];
      const { analysis, report } = await runImpactAndPassportAnalysis({
        repo,
        userId: req.userId!,
        commitSha: demoPr.headSha,
        baseBranch: parsed.base,
        headBranch: parsed.head,
        modifiedFiles: demoPr.files,
        isDemo: true,
      });
      res.status(201).json({ analysis, report });
      return;
    }

    const token = await resolveEffectiveGithubToken(req.userId!);
    const diff = await fetchBranchComparison(
      repo.owner,
      repo.name,
      parsed.base,
      parsed.head,
      token
    );

    const { analysis, report } = await runImpactAndPassportAnalysis({
      repo,
      userId: req.userId!,
      commitSha: diff.commitSha,
      baseBranch: parsed.base,
      headBranch: parsed.head,
      modifiedFiles: diff.files,
      isDemo: false,
    });

    res.status(201).json({ analysis, report });
  } catch (err) {
    next(err);
  }
});

export default router;
