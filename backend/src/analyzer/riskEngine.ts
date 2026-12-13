import { IAffectedFile, IModifiedFile, IRelatedTest, IRiskFactor } from '../models/Analysis';
import { IParsedFile } from '../models/ParsedFile';

export interface RiskScoringInput {
  totalParsedFiles: number;
  modifiedFiles: IModifiedFile[];
  affectedFiles: IAffectedFile[];
  relatedTests: IRelatedTest[];
  parsedFilesMap: Map<
    string,
    Pick<IParsedFile, 'path' | 'moduleRole' | 'complexity' | 'isTest'>
  >;
  fanInMap: Map<string, number>;
}

export interface RiskScoringOutput {
  riskScore: number;
  severity: 'Low' | 'Medium' | 'High' | 'Critical';
  riskFactors: IRiskFactor[];
}

const ROLE_CRITICALITY_SCORE: Record<string, number> = {
  auth: 92,
  middleware: 84,
  config: 80,
  entrypoint: 82,
  model: 76,
  service: 70,
  controller: 68,
  route: 65,
  hook: 52,
  utility: 58,
  module: 50,
  component: 42,
  test: 15,
};

export function calculateExplainableRisk(input: RiskScoringInput): RiskScoringOutput {
  const {
    totalParsedFiles,
    modifiedFiles,
    affectedFiles,
    relatedTests,
    parsedFilesMap,
    fanInMap,
  } = input;

  // 1. Dependency Impact (Weight: 35%)
  const nonTestAffected = affectedFiles.filter((f) => !f.isTest);
  const directCount = nonTestAffected.filter((f) => f.impactType === 'direct').length;
  const transitiveCount = nonTestAffected.filter((f) => f.impactType === 'transitive').length;
  const maxDepth = nonTestAffected.reduce((max, f) => Math.max(max, f.depth), 0);
  const denom = Math.max(totalParsedFiles, 10);
  const blastRatio = Math.min(1, (directCount * 1.4 + transitiveCount * 0.8) / Math.min(denom * 0.45, 22));
  const depthBoost = Math.min(20, maxDepth * 4);
  const dependencyScore = Math.round(Math.min(100, blastRatio * 80 + (nonTestAffected.length > 0 ? depthBoost : 0)));

  const depFactor: IRiskFactor = {
    name: 'Dependency Impact',
    weight: 0.35,
    score: dependencyScore,
    weightedContribution: Number((dependencyScore * 0.35).toFixed(1)),
    status: 'measured',
    detail:
      nonTestAffected.length === 0
        ? 'No downstream source modules depend on the modified files in the parsed dependency graph.'
        : `${directCount} direct and ${transitiveCount} transitive module(s) depend on modified files (max hop depth: ${maxDepth}).`,
  };

  // 2. Module Criticality (Weight: 30%)
  const matchedModFiles = modifiedFiles
    .map((m) => parsedFilesMap.get(m.path))
    .filter((f): f is NonNullable<typeof f> => Boolean(f));

  let criticalityScore = 50;
  let criticalityStatus: IRiskFactor['status'] = 'heuristic';
  let criticalityDetail = '';

  if (matchedModFiles.length === 0) {
    criticalityScore = 40;
    criticalityStatus = 'unknown';
    criticalityDetail =
      'Unknown: modified files were not parsed by the JS/TS AST analyzer (e.g., docs, binary, or unsupported language). Neutral baseline (40/100) applied.';
  } else {
    let highestRoleScore = 0;
    let highestRoleName = 'module';
    let maxFanIn = 0;
    for (const f of matchedModFiles) {
      const rScore = ROLE_CRITICALITY_SCORE[f.moduleRole] ?? 50;
      if (rScore > highestRoleScore) {
        highestRoleScore = rScore;
        highestRoleName = f.moduleRole;
      }
      maxFanIn = Math.max(maxFanIn, fanInMap.get(f.path) || 0);
    }
    const fanInBonus = Math.min(15, maxFanIn * 3);
    criticalityScore = Math.min(100, Math.round(highestRoleScore * 0.85 + fanInBonus));
    criticalityDetail = `Structural heuristic based on highest-sensitivity module role ("${highestRoleName}") and peak fan-in centrality (${maxFanIn} direct importer(s)). Runtime criticality metrics are unavailable.`;
  }

  const critFactor: IRiskFactor = {
    name: 'Module Criticality',
    weight: 0.3,
    score: criticalityScore,
    weightedContribution: Number((criticalityScore * 0.3).toFixed(1)),
    status: criticalityStatus,
    detail: criticalityDetail,
  };

  // 3. Test Coverage (Weight: 20%) — NEVER fabricate line/branch coverage!
  const nonTestModified = modifiedFiles.filter((m) => !parsedFilesMap.get(m.path)?.isTest);
  const confirmedTestLinks = relatedTests.filter((t) => t.relationType === 'confirmed-import').length;
  const inferredTestLinks = relatedTests.filter((t) => t.relationType === 'naming-inferred').length;

  let testRiskScore = 60;
  let testDetail = '';
  if (nonTestModified.length === 0 && modifiedFiles.length > 0) {
    // Only test files were modified
    testRiskScore = 15;
    const pts = (testRiskScore * 0.2).toFixed(1);
    testDetail = `Runtime line/branch coverage is Unknown (no coverage report executed). Only test files were modified, so the missing-coverage uncertainty penalty is kept low (${testRiskScore}/100, +${pts} of 20.0 max pts).`;
  } else if (relatedTests.length === 0) {
    testRiskScore = 85;
    const pts = (testRiskScore * 0.2).toFixed(1);
    testDetail = `Runtime line/branch coverage is Unknown (no coverage report executed) and 0 test files were statically matched to the ${nonTestModified.length} modified source file(s). A conservative uncertainty penalty (${testRiskScore}/100, +${pts} of 20.0 max pts) is applied so unverified changes are not understated.`;
  } else {
    const coveredTargets = new Set(relatedTests.map((t) => t.coversFile)).size;
    const ratio = Math.min(1, coveredTargets / Math.max(nonTestModified.length, 1));
    testRiskScore = Math.round(75 - ratio * 45);
    const pts = (testRiskScore * 0.2).toFixed(1);
    testDetail = `Runtime line/branch coverage is Unknown (no coverage report executed — this score is NOT measured coverage). Static linkage found ${confirmedTestLinks} import-linked and ${inferredTestLinks} naming-matched test(s) for ${coveredTargets}/${nonTestModified.length} modified file(s), partially lowering the uncertainty penalty to ${testRiskScore}/100 (+${pts} of 20.0 max pts).`;
  }

  const testFactor: IRiskFactor = {
    name: 'Test Coverage',
    weight: 0.2,
    score: testRiskScore,
    weightedContribution: Number((testRiskScore * 0.2).toFixed(1)),
    status: 'unknown',
    detail: testDetail,
  };

  // 4. Code Complexity & Churn (Weight: 15%)
  let complexityScore = 35;
  let complexityStatus: IRiskFactor['status'] = 'measured';
  let complexityDetail = '';

  const totalChurn = modifiedFiles.reduce((sum, m) => sum + (m.changes || m.additions + m.deletions), 0);

  if (matchedModFiles.length === 0) {
    complexityScore = Math.min(80, Math.round(25 + Math.min(55, totalChurn / 8)));
    complexityStatus = 'unknown';
    complexityDetail = `AST complexity unavailable for unparsed files; estimated from diff churn (${totalChurn} changed line(s)).`;
  } else {
    const avgComplexity =
      matchedModFiles.reduce((sum, f) => sum + f.complexity, 0) / matchedModFiles.length;
    const maxComplexity = matchedModFiles.reduce((m, f) => Math.max(m, f.complexity), 0);
    const astComponent = Math.min(65, maxComplexity * 3.2 + avgComplexity * 1.5);
    const churnComponent = Math.min(35, totalChurn / 10);
    complexityScore = Math.round(Math.min(100, astComponent + churnComponent));
    complexityDetail = `Measured AST cyclomatic complexity (max: ${maxComplexity}, avg: ${avgComplexity.toFixed(
      1
    )}) across ${matchedModFiles.length} parsed modified file(s) with ${totalChurn} changed line(s).`;
  }

  const compFactor: IRiskFactor = {
    name: 'Code Complexity',
    weight: 0.15,
    score: complexityScore,
    weightedContribution: Number((complexityScore * 0.15).toFixed(1)),
    status: complexityStatus,
    detail: complexityDetail,
  };

  const riskFactors = [depFactor, critFactor, testFactor, compFactor];
  const rawTotal = riskFactors.reduce((sum, f) => sum + f.weightedContribution, 0);
  const riskScore = Math.max(0, Math.min(100, Math.round(rawTotal)));

  let severity: RiskScoringOutput['severity'] = 'Low';
  if (riskScore >= 80) severity = 'Critical';
  else if (riskScore >= 60) severity = 'High';
  else if (riskScore >= 30) severity = 'Medium';

  return { riskScore, severity, riskFactors };
}
