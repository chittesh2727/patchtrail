import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { AuthRequest, requireAuth } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { Analysis } from '../models/Analysis';
import { Report } from '../models/Report';
import { Repository } from '../models/Repository';
import { buildPassportPdfBuffer } from '../services/pdfService';

const router = Router();
router.use(requireAuth);

const checklistPatchSchema = z.object({
  itemId: z.string().min(1),
  checked: z.boolean(),
});

router.get('/', async (req: AuthRequest, res, next) => {
  try {
    const reports = await Report.find({ userId: new Types.ObjectId(req.userId) })
      .populate('repositoryId', 'owner name fullName primaryLanguage defaultBranch isDemo')
      .populate(
        'analysisId',
        'commitSha pullRequestNumber pullRequestTitle baseBranch headBranch riskScore severity modifiedFiles affectedFiles createdAt isDemo'
      )
      .sort({ createdAt: -1 })
      .limit(100);
    res.json({ reports });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req: AuthRequest, res, next) => {
  try {
    const id = String(req.params.id);
    if (!Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid report ID', 400, 'INVALID_ID');
    }
    const report = await Report.findOne({
      _id: id,
      userId: new Types.ObjectId(req.userId),
    });
    if (!report) {
      throw new AppError('Report not found', 404, 'REPORT_NOT_FOUND');
    }

    const [analysis, repository] = await Promise.all([
      Analysis.findById(report.analysisId),
      Repository.findById(report.repositoryId).select('-fileTree'),
    ]);

    res.json({ report, analysis, repository });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/checklist', async (req: AuthRequest, res, next) => {
  try {
    const id = String(req.params.id);
    if (!Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid report ID', 400, 'INVALID_ID');
    }
    const parsed = checklistPatchSchema.parse(req.body);
    const report = await Report.findOne({
      _id: id,
      userId: new Types.ObjectId(req.userId),
    });
    if (!report) {
      throw new AppError('Report not found', 404, 'REPORT_NOT_FOUND');
    }

    const item = report.testChecklist.find((c) => c.id === parsed.itemId);
    if (!item) {
      throw new AppError('Checklist item not found', 404, 'CHECKLIST_ITEM_NOT_FOUND');
    }
    item.checked = parsed.checked;
    await report.save();

    res.json({ report });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/pdf', async (req: AuthRequest, res, next) => {
  try {
    const id = String(req.params.id);
    if (!Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid report ID', 400, 'INVALID_ID');
    }
    const report = await Report.findOne({
      _id: id,
      userId: new Types.ObjectId(req.userId),
    });
    if (!report) {
      throw new AppError('Report not found', 404, 'REPORT_NOT_FOUND');
    }

    const [analysis, repository] = await Promise.all([
      Analysis.findById(report.analysisId),
      Repository.findById(report.repositoryId).select('-fileTree'),
    ]);

    if (!analysis || !repository) {
      throw new AppError('Associated analysis or repository not found', 404, 'NOT_FOUND');
    }

    const pdfBuffer = await buildPassportPdfBuffer(report, analysis, repository);
    const safeName = repository.fullName.replace(/[^A-Za-z0-9_-]/g, '-');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="PatchTrail-Passport-${safeName}.pdf"`
    );
    res.send(pdfBuffer);
  } catch (err) {
    next(err);
  }
});

export default router;
