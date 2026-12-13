import { Router } from 'express';
import { Types } from 'mongoose';
import { AuthRequest, requireAuth } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { Analysis } from '../models/Analysis';
import { Report } from '../models/Report';

const router = Router();
router.use(requireAuth);

async function findOwnedAnalysis(id: string, userId: string) {
  if (!Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid analysis ID', 400, 'INVALID_ID');
  }
  const analysis = await Analysis.findOne({
    _id: id,
    userId: new Types.ObjectId(userId),
  }).populate('repositoryId', 'owner name fullName githubUrl defaultBranch primaryLanguage isDemo');
  if (!analysis) {
    throw new AppError('Analysis not found', 404, 'ANALYSIS_NOT_FOUND');
  }
  return analysis;
}

router.get('/', async (req: AuthRequest, res, next) => {
  try {
    const analyses = await Analysis.find({ userId: new Types.ObjectId(req.userId) })
      .populate('repositoryId', 'owner name fullName primaryLanguage isDemo')
      .sort({ createdAt: -1 })
      .limit(100);
    res.json({ analyses });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req: AuthRequest, res, next) => {
  try {
    const analysis = await findOwnedAnalysis(String(req.params.id), req.userId!);
    res.json({ analysis });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/dependencies', async (req: AuthRequest, res, next) => {
  try {
    const analysis = await findOwnedAnalysis(String(req.params.id), req.userId!);
    res.json({
      analysisId: analysis._id,
      dependencies: analysis.dependencies,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/impact', async (req: AuthRequest, res, next) => {
  try {
    const analysis = await findOwnedAnalysis(String(req.params.id), req.userId!);
    res.json({
      analysisId: analysis._id,
      modifiedFiles: analysis.modifiedFiles,
      affectedFiles: analysis.affectedFiles,
      relatedTests: analysis.relatedTests,
      riskScore: analysis.riskScore,
      severity: analysis.severity,
      riskFactors: analysis.riskFactors,
      isIncomplete: analysis.isIncomplete,
      warnings: analysis.warnings,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/report', async (req: AuthRequest, res, next) => {
  try {
    const analysis = await findOwnedAnalysis(String(req.params.id), req.userId!);
    const report = await Report.findOne({
      analysisId: analysis._id,
      userId: new Types.ObjectId(req.userId),
    });
    if (!report) {
      throw new AppError('Change Impact Passport not found for this analysis', 404, 'REPORT_NOT_FOUND');
    }
    res.json({ report, analysis });
  } catch (err) {
    next(err);
  }
});

export default router;
