import axios from 'axios';
import { env } from '../config/env';
import {
  IAffectedFile,
  IModifiedFile,
  IRelatedTest,
  IRiskFactor,
} from '../models/Analysis';
import { IChecklistItem } from '../models/Report';

export interface ExplanationInput {
  repositoryName: string;
  targetLabel: string;
  modifiedFiles: IModifiedFile[];
  affectedFiles: IAffectedFile[];
  relatedTests: IRelatedTest[];
  riskScore: number;
  severity: 'Low' | 'Medium' | 'High' | 'Critical';
  riskFactors: IRiskFactor[];
  warnings: string[];
}

export interface ExplanationResult {
  summary: string;
  aiExplanation: string;
  recommendations: string[];
  testChecklist: IChecklistItem[];
  aiMode: 'gemini' | 'openai' | 'rule-based';
}

function buildRuleBasedExplanation(input: ExplanationInput): ExplanationResult {
  const {
    repositoryName,
    targetLabel,
    modifiedFiles,
    affectedFiles,
    relatedTests,
    riskScore,
    severity,
    riskFactors,
    warnings,
  } = input;

  const nonTestAffected = affectedFiles.filter((f) => !f.isTest);
  const directAffected = nonTestAffected.filter((f) => f.impactType === 'direct');
  const transitiveAffected = nonTestAffected.filter((f) => f.impactType === 'transitive');

  const modList = modifiedFiles.map((m) => `\`${m.path}\` (${m.status})`).join(', ');
  const summary = `Change analysis for ${repositoryName} (${targetLabel}) identified ${modifiedFiles.length} changed file(s) with ${directAffected.length} direct and ${transitiveAffected.length} transitive downstream module(s) potentially affected. Estimated risk score: ${riskScore}/100 (${severity}).`;

  const lines: string[] = [
    `[Rule-Based Explanation Mode — Derived strictly from verified static analysis]`,
    '',
    `1. Why this change carries ${severity} (${riskScore}/100) estimated risk:`,
    `Modified files: ${modList || 'None detected'}.`,
  ];

  if (directAffected.length > 0) {
    lines.push(
      `Direct dependents (${directAffected.length}): ${directAffected
        .slice(0, 8)
        .map((f) => `${f.path} [${f.moduleRole}, ${f.confidence}]`)
        .join('; ')}.`
    );
  } else {
    lines.push('No direct downstream source modules import the modified files.');
  }

  if (transitiveAffected.length > 0) {
    lines.push(
      `Transitive blast radius (${transitiveAffected.length}): ${transitiveAffected
        .slice(0, 8)
        .map((f) => `${f.path} (depth ${f.depth})`)
        .join('; ')}.`
    );
  }

  lines.push('');
  lines.push('2. Scoring Factor Breakdown:');
  for (const factor of riskFactors) {
    lines.push(
      `- ${factor.name} (${Math.round(factor.weight * 100)}% weight): ${factor.score}/100 [${factor.status.toUpperCase()}] — ${factor.detail}`
    );
  }

  if (warnings.length > 0) {
    lines.push('');
    lines.push('3. Scope & Completeness Notes:');
    for (const w of warnings) {
      lines.push(`- ${w}`);
    }
  }

  lines.push('');
  lines.push(
    'Note: Risk scores are static-analysis estimates and do not guarantee runtime or behavioral correctness.'
  );

  const recommendations: string[] = [];
  if (directAffected.length > 0) {
    recommendations.push(
      `Verify exported contracts and return types in ${modifiedFiles
        .slice(0, 3)
        .map((m) => m.path)
        .join(', ')} against direct consumers (${directAffected
        .slice(0, 3)
        .map((a) => a.path)
        .join(', ')}).`
    );
  }
  if (relatedTests.length > 0) {
    recommendations.push(
      `Run identified test suite(s): ${relatedTests
        .slice(0, 5)
        .map((t) => `${t.path} (${t.relationType})`)
        .join(', ')}.`
    );
  } else {
    recommendations.push(
      'No statically linked or naming-matched test files were detected for the modified modules. Add targeted unit/integration tests before merging.'
    );
  }

  const hasAuthOrMiddleware =
    modifiedFiles.some((m) => /auth|security|middleware|config/i.test(m.path)) ||
    affectedFiles.some((a) => a.moduleRole === 'auth' || a.moduleRole === 'middleware');
  if (hasAuthOrMiddleware) {
    recommendations.push(
      'Security-sensitive modules (auth/middleware/config) are in the change or impact path. Audit permission checks, token validation, and error handling.'
    );
  }

  if (transitiveAffected.length >= 3) {
    recommendations.push(
      'Transitive blast radius spans multiple layers; execute end-to-end integration tests across downstream entrypoints/routes.'
    );
  }

  if (recommendations.length < 3) {
    recommendations.push(
      'Confirm no breaking runtime assumptions (e.g. dynamic imports, env vars, or external API schemas) were altered.'
    );
  }

  const testChecklist: IChecklistItem[] = [
    {
      id: 'chk-exports',
      label: `Verify function signatures and exported interfaces of modified file(s): ${modifiedFiles
        .slice(0, 3)
        .map((m) => m.path)
        .join(', ')}`,
      category: 'architecture',
      checked: false,
    },
    {
      id: 'chk-direct',
      label:
        directAffected.length > 0
          ? `Review ${directAffected.length} direct dependent module(s) for behavioral compatibility`
          : 'Confirm modified files are isolated or entrypoints with no broken internal callers',
      category: 'verification',
      checked: false,
    },
    {
      id: 'chk-tests',
      label:
        relatedTests.length > 0
          ? `Execute ${relatedTests.length} identified related test file(s) and verify assertions match updated logic`
          : 'Add unit or integration tests covering modified modules (none found statically)',
      category: 'testing',
      checked: false,
    },
    {
      id: 'chk-edge',
      label: hasAuthOrMiddleware
        ? 'Audit authentication, authorization, and edge-case failure paths in touched security/middleware files'
        : 'Review error handling, null/undefined guards, and backward compatibility',
      category: hasAuthOrMiddleware ? 'security' : 'verification',
      checked: false,
    },
  ];

  return {
    summary,
    aiExplanation: lines.join('\n'),
    recommendations,
    testChecklist,
    aiMode: 'rule-based',
  };
}

function buildGroundedPrompt(input: ExplanationInput): string {
  const verifiedPayload = {
    repository: input.repositoryName,
    target: input.targetLabel,
    riskScore: input.riskScore,
    severity: input.severity,
    modifiedFiles: input.modifiedFiles.map((m) => ({
      path: m.path,
      status: m.status,
      additions: m.additions,
      deletions: m.deletions,
    })),
    affectedFiles: input.affectedFiles.slice(0, 30).map((a) => ({
      path: a.path,
      impactType: a.impactType,
      depth: a.depth,
      confidence: a.confidence,
      dependencyPath: a.dependencyPath,
      moduleRole: a.moduleRole,
    })),
    relatedTests: input.relatedTests.slice(0, 20),
    riskFactors: input.riskFactors,
    warnings: input.warnings,
  };

  return `You are a senior software architect assisting a code reviewer in PatchTrail.
CRITICAL RULES:
1. Rely ONLY on the verified static-analysis JSON below.
2. NEVER invent, guess, or claim any file path, module, test, or dependency relationship that is not explicitly present in the JSON.
3. Explicitly note that Test Coverage is Unknown unless actual coverage data is provided.
4. Keep explanations clear, concise, and practical for developers.

Verified Analysis Data:
${JSON.stringify(verifiedPayload, null, 2)}

Return STRICT JSON matching this schema (no markdown fences):
{
  "summary": "2-sentence plain-English executive summary",
  "explanation": "Clear multi-paragraph technical explanation covering why the change has this risk level, direct/transitive impacts, and limitations",
  "recommendations": ["3 to 5 concise, specific action items grounded in the files above"]
}`;
}

export async function generateGroundedExplanation(
  input: ExplanationInput
): Promise<ExplanationResult> {
  const fallback = buildRuleBasedExplanation(input);

  if (env.aiProvider === 'rule-based') {
    return fallback;
  }

  const prompt = buildGroundedPrompt(input);

  try {
    let rawText = '';
    if (env.aiProvider === 'gemini' && env.geminiApiKey) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(
        env.geminiApiKey
      )}`;
      const res = await axios.post(
        url,
        {
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
        },
        { timeout: env.requestTimeoutMs }
      );
      rawText = res.data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    } else if (env.aiProvider === 'openai' && env.openaiApiKey) {
      const res = await axios.post(
        'https://api.openai.com/v1/chat/completions',
        {
          model: 'gpt-4o-mini',
          temperature: 0.2,
          response_format: { type: 'json_object' },
          messages: [{ role: 'user', content: prompt }],
        },
        {
          timeout: env.requestTimeoutMs,
          headers: { Authorization: `Bearer ${env.openaiApiKey}` },
        }
      );
      rawText = res.data?.choices?.[0]?.message?.content || '';
    }

    if (!rawText) return fallback;
    const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const parsed = JSON.parse(cleaned) as {
      summary?: string;
      explanation?: string;
      recommendations?: string[];
    };

    return {
      summary: parsed.summary || fallback.summary,
      aiExplanation: parsed.explanation || fallback.aiExplanation,
      recommendations:
        Array.isArray(parsed.recommendations) && parsed.recommendations.length > 0
          ? parsed.recommendations
          : fallback.recommendations,
      testChecklist: fallback.testChecklist,
      aiMode: env.aiProvider,
    };
  } catch (err) {
    console.warn('[AIExplainer] External AI call failed, falling back to Rule-Based Mode:', err);
    return fallback;
  }
}
