import { Types } from 'mongoose';
import { analyzeChangeImpact } from '../analyzer/impactAnalyzer';
import { calculateExplainableRisk } from '../analyzer/riskEngine';
import { Analysis, IAnalysis, IModifiedFile } from '../models/Analysis';
import { ParsedFile } from '../models/ParsedFile';
import { IReport, Report } from '../models/Report';
import { IRepository } from '../models/Repository';
import { generateGroundedExplanation } from './aiExplainerService';

export interface RunImpactAnalysisParams {
  repo: IRepository;
  userId: string;
  commitSha: string;
  baseBranch?: string;
  headBranch?: string;
  pullRequestNumber?: number;
  pullRequestTitle?: string;
  modifiedFiles: IModifiedFile[];
  isDemo?: boolean;
}

export async function runImpactAndPassportAnalysis(
  params: RunImpactAnalysisParams
): Promise<{ analysis: IAnalysis; report: IReport }> {
  const {
    repo,
    userId,
    commitSha,
    baseBranch,
    headBranch,
    pullRequestNumber,
    pullRequestTitle,
    modifiedFiles,
    isDemo = false,
  } = params;

  const parsedFiles = await ParsedFile.find({ repositoryId: repo._id }).select(
    'path moduleRole isTest complexity imports exports'
  );

  const impact = analyzeChangeImpact(parsedFiles, modifiedFiles);
  const parsedFilesMap = new Map(parsedFiles.map((f) => [f.path, f]));

  const risk = calculateExplainableRisk({
    totalParsedFiles: parsedFiles.length,
    modifiedFiles,
    affectedFiles: impact.affectedFiles,
    relatedTests: impact.relatedTests,
    parsedFilesMap,
    fanInMap: impact.fanInMap,
  });

  const combinedWarnings = [...(repo.analysisWarnings || []), ...impact.warnings];
  const isIncomplete = combinedWarnings.length > 0 || repo.analysisStatus === 'partial';

  const analysis = await Analysis.create({
    repositoryId: repo._id,
    userId: new Types.ObjectId(userId),
    commitSha,
    baseBranch,
    headBranch,
    pullRequestNumber,
    pullRequestTitle,
    modifiedFiles,
    affectedFiles: impact.affectedFiles,
    dependencies: impact.dependencies,
    relatedTests: impact.relatedTests,
    riskScore: risk.riskScore,
    severity: risk.severity,
    riskFactors: risk.riskFactors,
    isIncomplete,
    warnings: combinedWarnings,
    analysisStatus: isIncomplete ? 'partial' : 'completed',
    isDemo,
  });

  const targetLabel = pullRequestNumber
    ? `PR #${pullRequestNumber}${pullRequestTitle ? `: ${pullRequestTitle}` : ''}`
    : baseBranch && headBranch
    ? `${baseBranch}...${headBranch}`
    : `Commit ${commitSha.slice(0, 7)}`;

  const explanation = await generateGroundedExplanation({
    repositoryName: repo.fullName,
    targetLabel,
    modifiedFiles,
    affectedFiles: impact.affectedFiles,
    relatedTests: impact.relatedTests,
    riskScore: risk.riskScore,
    severity: risk.severity,
    riskFactors: risk.riskFactors,
    warnings: combinedWarnings,
  });

  const report = await Report.create({
    analysisId: analysis._id,
    repositoryId: repo._id,
    userId: new Types.ObjectId(userId),
    title: `${repo.fullName} — ${targetLabel}`,
    summary: explanation.summary,
    riskFactors: risk.riskFactors,
    recommendations: explanation.recommendations,
    testChecklist: explanation.testChecklist,
    aiExplanation: explanation.aiExplanation,
    aiMode: explanation.aiMode,
  });

  return { analysis, report };
}
