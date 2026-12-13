import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, HelpCircle, Info, ShieldAlert } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { analysisApi, extractErrorMessage } from '../api/client';
import { DemoBadge, FactorStatusBadge, SeverityBadge } from '../components/ui/Badges';
import { Card, EmptyState, LoadingState } from '../components/ui/Common';
import { useAuth } from '../context/AuthContext';
import { Analysis, Report } from '../types';

const STATUS_COLOR: Record<'measured' | 'heuristic' | 'unknown', string> = {
  measured: '#06B6D4',
  heuristic: '#3B82F6',
  unknown: '#F59E0B',
};

const STATUS_LABEL: Record<'measured' | 'heuristic' | 'unknown', string> = {
  measured: 'Measured (AST / Graph)',
  heuristic: 'Heuristic (Structural)',
  unknown: 'Unknown (Not Measured)',
};

export function RiskIntelligencePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { notify } = useAuth();
  const [analyses, setAnalyses] = useState<Analysis[]>([]);
  const [selectedId, setSelectedId] = useState<string>(searchParams.get('analysis') || '');
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    analysisApi
      .list()
      .then((list) => {
        setAnalyses(list);
        if (!selectedId && list.length > 0) {
          setSelectedId(list[0]._id);
        }
      })
      .catch((err) => notify('error', extractErrorMessage(err, 'Failed to load analyses')))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedId) return;
    setSearchParams({ analysis: selectedId }, { replace: true });
    analysisApi
      .report(selectedId)
      .then((res) => setReport(res.report))
      .catch(() => setReport(null));
  }, [selectedId]);

  if (loading) return <LoadingState message="Loading Risk Intelligence Engine..." />;

  if (analyses.length === 0) {
    return (
      <EmptyState
        icon={<ShieldAlert className="w-6 h-6" />}
        title="No risk analyses available yet"
        description="Analyze a Pull Request or branch diff in Change Impact Explorer to inspect its explainable risk breakdown."
        action={
          <Link
            to="/app/impact"
            className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium"
          >
            Go to Change Impact
          </Link>
        }
      />
    );
  }

  const active = analyses.find((a) => a._id === selectedId) || analyses[0];

  const basisSummary = (['measured', 'heuristic', 'unknown'] as const).map((status) => {
    const matching = active.riskFactors.filter((f) => f.status === status);
    const points = matching.reduce((sum, f) => sum + f.weightedContribution, 0);
    const maxWeightPts = matching.reduce((sum, f) => sum + Math.round(f.weight * 100), 0);
    return {
      status,
      count: matching.length,
      points: Number(points.toFixed(1)),
      maxWeightPts,
    };
  });

  const testCoverageFactor = active.riskFactors.find((f) => f.name === 'Test Coverage');
  const rawContributionSum = Number(
    active.riskFactors.reduce((sum, f) => sum + f.weightedContribution, 0).toFixed(1)
  );

  const chartData = active.riskFactors.map((f) => ({
    name: f.status === 'unknown' ? `${f.name} (Unknown)` : f.name,
    rawName: f.name,
    score: f.score,
    weight: Math.round(f.weight * 100),
    weightedContribution: f.weightedContribution,
    status: f.status,
    color: STATUS_COLOR[f.status],
  }));

  const repoLabel =
    typeof active.repositoryId === 'object' ? active.repositoryId.fullName : 'Repository';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Risk Intelligence Engine
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Transparent, weighted risk model separating measured AST metrics, structural heuristics, and unknown runtime signals.
          </p>
        </div>

        <select
          value={active._id}
          onChange={(e) => setSelectedId(e.target.value)}
          className="px-3 py-2 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-strong)] text-xs text-[var(--text-primary)] w-full sm:w-auto max-w-sm"
        >
          {analyses.map((a) => {
            const name = typeof a.repositoryId === 'object' ? a.repositoryId.fullName : 'Repo';
            const ref = a.pullRequestNumber
              ? `PR #${a.pullRequestNumber}`
              : a.headBranch || a.commitSha.slice(0, 7);
            return (
              <option key={a._id} value={a._id}>
                {name} · {ref} — Score {a.riskScore} ({a.severity})
              </option>
            );
          })}
        </select>
      </div>

      {/* Explicit Estimate & Evidence Disclaimer */}
      <div className="p-3.5 rounded-xl bg-blue-500/10 border border-blue-500/25 flex items-start gap-2.5 text-xs text-blue-200">
        <Info className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong>Scoring Transparency Notice:</strong> This risk score ({active.riskScore}/100) is an{' '}
          <strong>estimate</strong> combining static dependency measurements and structural heuristics,{' '}
          <strong>not a guarantee of software safety</strong>. Runtime line/branch test coverage is{' '}
          <strong>Unknown</strong> (never simulated or reported as measured coverage).
        </p>
      </div>

      {/* Measurement Basis Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {basisSummary.map((item) => {
          const borderCls =
            item.status === 'measured'
              ? 'border-cyan-500/30 bg-cyan-500/5'
              : item.status === 'heuristic'
              ? 'border-blue-500/30 bg-blue-500/5'
              : 'border-amber-500/30 bg-amber-500/5';
          const textCls =
            item.status === 'measured'
              ? 'text-cyan-300'
              : item.status === 'heuristic'
              ? 'text-blue-300'
              : 'text-amber-300';
          const desc =
            item.status === 'measured'
              ? 'Directly counted from parsed AST & reverse-dependency graph.'
              : item.status === 'heuristic'
              ? 'Estimated from module role sensitivity & fan-in centrality.'
              : 'Not directly measured (no runtime coverage runner or unparsed files).';

          return (
            <Card key={item.status} className={`p-4 border ${borderCls}`}>
              <div className="flex items-center justify-between gap-2">
                <span className={`text-xs font-semibold uppercase tracking-wider ${textCls}`}>
                  {STATUS_LABEL[item.status]}
                </span>
                <span className="text-xs font-mono text-[var(--text-primary)]">
                  {item.count} factor{item.count === 1 ? '' : 's'}
                </span>
              </div>
              <p className="mt-1.5 text-lg font-bold font-mono text-[var(--text-primary)]">
                +{item.points} <span className="text-xs font-normal text-[var(--text-muted)]">/ {item.maxWeightPts} max pts</span>
              </p>
              <p className="mt-1 text-[11px] text-[var(--text-secondary)] leading-relaxed">{desc}</p>
            </Card>
          );
        })}
      </div>

      {/* Score Hero + Factor Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-4 p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono uppercase tracking-wider text-[var(--text-muted)]">
                Overall Risk Score
              </span>
              {active.isDemo && <DemoBadge />}
            </div>

            <div className="mt-5 flex items-baseline gap-3">
              <span className="text-5xl font-bold tracking-tight text-[var(--text-primary)]">
                {active.riskScore}
              </span>
              <span className="text-sm text-[var(--text-muted)]">/ 100</span>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <SeverityBadge severity={active.severity} />
              <span className="text-xs text-[var(--text-muted)] truncate">{repoLabel}</span>
            </div>

            <div className="mt-5 h-2.5 w-full rounded-full bg-[var(--bg-tertiary)] overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  active.riskScore >= 80
                    ? 'bg-rose-500'
                    : active.riskScore >= 60
                    ? 'bg-orange-500'
                    : active.riskScore >= 30
                    ? 'bg-amber-500'
                    : 'bg-emerald-500'
                }`}
                style={{ width: `${active.riskScore}%` }}
              />
            </div>
            <div className="mt-2 flex justify-between text-[10px] font-mono text-[var(--text-muted)]">
              <span>0 Low</span>
              <span>30 Med</span>
              <span>60 High</span>
              <span>80 Crit</span>
            </div>

            <div className="mt-4 pt-3 border-t border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)] space-y-1">
              <div className="flex justify-between font-mono">
                <span className="text-[var(--text-muted)]">Weighted sum:</span>
                <span>
                  {rawContributionSum} → <strong>{active.riskScore}/100</strong>
                </span>
              </div>
              <p className="text-[var(--text-muted)]">
                Calculated as ∑ (factor risk score × factor weight), rounded to 0–100.
              </p>
            </div>
          </div>

          {report && (
            <Link
              to={`/app/reports/${report._id}`}
              className="mt-6 w-full py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-center text-xs font-medium text-white transition-colors"
            >
              View Full Change Impact Passport
            </Link>
          )}
        </Card>

        <Card className="lg:col-span-8 p-5">
          <div className="flex flex-wrap items-start justify-between gap-2 mb-1">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Factor Risk Contributions (0–100 Risk Scale · Higher = Higher Risk)
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Weights: Dependency Impact 35% · Module Criticality 30% · Test Coverage Uncertainty 20% · Code Complexity 15%
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-cyan-300">
                <span className="w-2.5 h-2.5 rounded-sm bg-cyan-500" /> Measured
              </span>
              <span className="inline-flex items-center gap-1.5 text-blue-300">
                <span className="w-2.5 h-2.5 rounded-sm bg-blue-500" /> Heuristic
              </span>
              <span className="inline-flex items-center gap-1.5 text-amber-300">
                <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" /> Unknown
              </span>
            </div>
          </div>
          <div className="h-64 mt-3">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} layout="vertical" margin={{ top: 5, right: 20, left: 10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f222e" horizontal={false} />
                <XAxis type="number" domain={[0, 100]} stroke="#71717a" fontSize={12} />
                <YAxis type="category" dataKey="name" stroke="#a1a1aa" fontSize={11} width={165} />
                <Tooltip
                  content={({ active: isHovered, payload }) => {
                    if (!isHovered || !payload || !payload.length) return null;
                    const d = payload[0].payload as (typeof chartData)[number];
                    return (
                      <div className="rounded-lg border border-[#2d3142] bg-[#161821] px-3 py-2 text-xs text-zinc-100 shadow-lg space-y-1">
                        <div className="font-semibold">{d.rawName}</div>
                        <div>
                          Risk Score: <span className="font-mono font-bold">{d.score}/100</span> (Weight {d.weight}%)
                        </div>
                        <div>
                          Contribution: <span className="font-mono font-bold">+{d.weightedContribution} pts</span>
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          Basis: {STATUS_LABEL[d.status]}
                        </div>
                        {d.rawName === 'Test Coverage' && (
                          <div className="text-[11px] text-amber-300 max-w-[230px]">
                            Represents missing-coverage risk penalty, not measured % test coverage.
                          </div>
                        )}
                      </div>
                    );
                  }}
                />
                <Bar dataKey="score" radius={[0, 6, 6, 0]} maxBarSize={28}>
                  {chartData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Detailed Contributing Factors */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {active.riskFactors.map((factor) => (
          <Card key={factor.name} className="p-5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  {factor.name}
                </h3>
                <p className="text-xs text-[var(--text-muted)]">
                  Weight: {Math.round(factor.weight * 100)}% · Weighted contribution:{' '}
                  <strong className="text-[var(--text-primary)]">+{factor.weightedContribution}</strong> pts
                </p>
              </div>
              <div className="flex items-center gap-2">
                <FactorStatusBadge status={factor.status} factorName={factor.name} />
                <span className="text-sm font-mono font-bold text-[var(--text-primary)]">
                  {factor.score}/100
                </span>
              </div>
            </div>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">{factor.detail}</p>
          </Card>
        ))}
      </div>

      {/* Recommendations & Test Gaps */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-400" />
            Test Signal Assessment &amp; Unknown Coverage Impact
          </h3>

          <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200 space-y-1">
            <div className="font-semibold flex items-center gap-1.5 text-amber-300">
              <HelpCircle className="w-3.5 h-3.5 shrink-0" />
              Actual Line &amp; Branch Coverage: Unknown (Not Measured)
            </div>
            <p className="leading-relaxed">
              PatchTrail does not execute your test suite or ingest runtime coverage reports (such as Istanbul/c8/lcov).{' '}
              {testCoverageFactor ? (
                <>
                  Because runtime coverage is unknown, this assessment adds{' '}
                  <strong>+{testCoverageFactor.weightedContribution} pts</strong> (out of 20.0 max) to the overall risk
                  score using static test-file matching as a conservative proxy—never claiming lines are verified.
                </>
              ) : null}
            </p>
          </div>

          <p className="text-xs text-[var(--text-secondary)]">
            {active.relatedTests.length === 0
              ? 'No unit or integration test files were statically matched to the modified modules.'
              : `${active.relatedTests.length} test file(s) matched by static import or file naming convention:`}
          </p>
          <div className="space-y-1.5">
            {active.relatedTests.map((t) => (
              <div
                key={t.path}
                className="px-3 py-2 rounded-lg bg-[var(--bg-tertiary)] text-xs font-mono flex justify-between gap-2"
              >
                <span className="text-emerald-300 truncate">{t.path}</span>
                <span className="text-[var(--text-muted)] shrink-0">{t.relationType}</span>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-cyan-400" />
            Recommended Actions
          </h3>
          <ul className="space-y-2 text-xs text-[var(--text-secondary)]">
            {(report?.recommendations || []).map((rec, i) => (
              <li
                key={i}
                className="p-2.5 rounded-lg bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] leading-relaxed"
              >
                {rec}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
