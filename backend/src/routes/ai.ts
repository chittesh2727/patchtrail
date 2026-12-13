import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { AuthRequest, requireAuth } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { Analysis } from '../models/Analysis';
import { Report } from '../models/Report';
import { Repository } from '../models/Repository';
import { generateGroundedExplanation } from '../services/aiExplainerService';

const router = Router();
router.use(requireAuth);

const aiRequestSchema = z.object({
  analysisId: z.string().min(1),
});

async function loadGroundedAnalysis(analysisId: string, userId: string) {
  if (!Types.ObjectId.isValid(analysisId)) {
    throw new AppError('Invalid analysis ID', 400, 'INVALID_ID');
  }
  const analysis = await Analysis.findOne({
    _id: analysisId,
    userId: new Types.ObjectId(userId),
  });
  if (!analysis) {
    throw new AppError('Analysis not found', 404, 'ANALYSIS_NOT_FOUND');
  }
  const repo = await Repository.findById(analysis.repositoryId).select('fullName');
  const targetLabel = analysis.pullRequestNumber
    ? `PR #${analysis.pullRequestNumber}`
    : analysis.baseBranch && analysis.headBranch
    ? `${analysis.baseBranch}...${analysis.headBranch}`
    : analysis.commitSha.slice(0, 7);

  return generateGroundedExplanation({
    repositoryName: repo?.fullName || 'Repository',
    targetLabel,
    modifiedFiles: analysis.modifiedFiles,
    affectedFiles: analysis.affectedFiles,
    relatedTests: analysis.relatedTests,
    riskScore: analysis.riskScore,
    severity: analysis.severity,
    riskFactors: analysis.riskFactors,
    warnings: analysis.warnings,
  });
}

router.post('/explain', async (req: AuthRequest, res, next) => {
  try {
    const { analysisId } = aiRequestSchema.parse(req.body);
    const result = await loadGroundedAnalysis(analysisId, req.userId!);

    await Report.updateOne(
      { analysisId: new Types.ObjectId(analysisId), userId: new Types.ObjectId(req.userId) },
      {
        $set: {
          summary: result.summary,
          aiExplanation: result.aiExplanation,
          aiMode: result.aiMode,
        },
      }
    );

    res.json({
      summary: result.summary,
      aiExplanation: result.aiExplanation,
      aiMode: result.aiMode,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/recommendations', async (req: AuthRequest, res, next) => {
  try {
    const { analysisId } = aiRequestSchema.parse(req.body);
    const result = await loadGroundedAnalysis(analysisId, req.userId!);

    await Report.updateOne(
      { analysisId: new Types.ObjectId(analysisId), userId: new Types.ObjectId(req.userId) },
      {
        $set: {
          recommendations: result.recommendations,
          testChecklist: result.testChecklist,
        },
      }
    );

    res.json({
      recommendations: result.recommendations,
      testChecklist: result.testChecklist,
      aiMode: result.aiMode,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
