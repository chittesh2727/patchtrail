import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckSquare,
  Download,
  FileCheck2,
  Loader2,
  Sparkles,
  Square,
} from 'lucide-react';
import { extractErrorMessage, repoApi, reportApi } from '../api/client';
import { DependencyGraphCanvas } from '../components/graphs/DependencyGraphCanvas';
import {
  ConfidenceBadge,
  DemoBadge,
  FactorStatusBadge,
  RoleBadge,
  SeverityBadge,
} from '../components/ui/Badges';
import { Card, LoadingState } from '../components/ui/Common';
import { useAuth } from '../context/AuthContext';
import { Analysis, GraphEdgeData, GraphNodeData, Report, Repository } from '../types';

export function ReportDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { notify } = useAuth();
  const [report, setReport] = useState<Report | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [repository, setRepository] = useState<Repository | null>(null);
  const [graphNodes, setGraphNodes] = useState<GraphNodeData[]>([]);
  const [graphEdges, setGraphEdges] = useState<GraphEdgeData[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    reportApi
      .get(id)
      .then(async (res) => {
        setReport(res.report);
        setAnalysis(res.analysis);
        setRepository(res.repository);
        if (res.repository?._id) {
          const graph = await repoApi.graph(res.repository._id).catch(() => ({ nodes: [], edges: [] }));
          setGraphNodes(graph.nodes);
          setGraphEdges(graph.edges);
        }
      })
      .catch((err) => notify('error', extractErrorMessage(err, 'Failed to load Change Impact Passport')))
      .finally(() => setLoading(false));
  }, [id]);

  const handleToggleChecklist = async (itemId: string, nextChecked: boolean) => {
    if (!report) return;
    try {
      const updated = await reportApi.toggleChecklist(report._id, itemId, nextChecked);
      setReport(updated);
    } catch (err) {
      notify('error', extractErrorMessage(err, 'Failed to update checklist'));
    }
  };

  const handleDownloadPdf = async () => {
    if (!report) return;
    setDownloading(true);
    try {
      const safeName = (repository?.fullName || 'repo').replace(/[^A-Za-z0-9_-]/g, '-');
      await reportApi.downloadPdf(report._id, `PatchTrail-Passport-${safeName}.pdf`);
      notify('success', 'Downloaded Change Impact Passport PDF');
    } catch (err) {
      notify('error', extractErrorMessage(err, 'PDF export failed'));
    } finally {
      setDownloading(false);
    }
  };

  const modifiedPaths = useMemo(
    () => (analysis ? analysis.modifiedFiles.map((m) => m.path) : []),
    [analysis]
  );
  const directPaths = useMemo(
    () =>
      analysis
        ? analysis.affectedFiles.filter((f) => f.impactType === 'direct').map((f) => f.path)
        : [],
    [analysis]
  );
  const transitivePaths = useMemo(
    () =>
      analysis
        ? analysis.affectedFiles.filter((f) => f.impactType === 'transitive').map((f) => f.path)
        : [],
    [analysis]
  );

  if (loading) return <LoadingState message="Assembling Change Impact Passport..." />;
  if (!report || !analysis || !repository) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <Link
            to="/app/reports"
            className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] mb-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Safety Reports
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <FileCheck2 className="w-5 h-5 text-cyan-400" />
            <h1 className="text-xl sm:text-2xl font-bold text-[var(--text-primary)]">
              Change Impact Passport
            </h1>
            <SeverityBadge severity={analysis.severity} />
            {repository.isDemo && <DemoBadge />}
          </div>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Passport ID: <span className="font-mono">{report._id}</span> · Generated{' '}
            {new Date(report.createdAt).toLocaleString()}
          </p>
        </div>

        <button
          onClick={handleDownloadPdf}
          disabled={downloading}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-60 text-white text-xs font-medium"
        >
          {downloading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          Download PDF Passport
        </button>
      </div>

      {/* 1 & 2: Repository + PR/Commit Info + 6: Risk Score */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="p-5 space-y-2">
          <p className="text-xs font-mono uppercase tracking-wider text-violet-400">
            1. Repository Information
          </p>
          <h2 className="text-base font-semibold text-[var(--text-primary)]">{repository.fullName}</h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Language: {repository.primaryLanguage} · Branch: {repository.defaultBranch}
          </p>
          <p className="text-xs text-[var(--text-muted)]">
            {repository.scannedFileCount} parsed modules · {repository.edgeCount} verified edges
          </p>
        </Card>

        <Card className="p-5 space-y-2">
          <p className="text-xs font-mono uppercase tracking-wider text-blue-400">
            2. Pull Request / Commit
          </p>
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            {analysis.pullRequestNumber
              ? `PR #${analysis.pullRequestNumber}: ${analysis.pullRequestTitle || ''}`
              : analysis.baseBranch && analysis.headBranch
              ? `${analysis.baseBranch} ... ${analysis.headBranch}`
              : `Commit ${analysis.commitSha.slice(0, 7)}`}
          </h2>
          <p className="text-xs font-mono text-[var(--text-secondary)]">
            SHA: {analysis.commitSha.slice(0, 12)}
          </p>
          {analysis.baseBranch && analysis.headBranch && (
            <p className="text-xs text-[var(--text-muted)]">
              {analysis.baseBranch} ← {analysis.headBranch}
            </p>
          )}
        </Card>

        <Card className="p-5 space-y-2">
          <p className="text-xs font-mono uppercase tracking-wider text-cyan-400">
            6. Estimated Risk Score
          </p>
          <div className="flex items-baseline gap-2.5">
            <span className="text-4xl font-bold text-[var(--text-primary)]">{analysis.riskScore}</span>
            <span className="text-xs text-[var(--text-muted)]">/ 100</span>
            <SeverityBadge severity={analysis.severity} />
          </div>
          <p className="text-[11px] text-[var(--text-muted)]">
            Static analysis estimate, not a guarantee of software safety.
          </p>
        </Card>
      </div>

      {/* 3 & 4: Modified & Affected Files */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            3. Modified Files ({analysis.modifiedFiles.length})
          </h3>
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {analysis.modifiedFiles.map((m) => (
              <div
                key={m.path}
                className="p-2.5 rounded-lg bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] flex items-center justify-between gap-2 text-xs"
              >
                <span className="font-mono text-[var(--text-primary)] truncate">{m.path}</span>
                <span className="font-mono text-[11px] shrink-0">
                  <span className="uppercase text-violet-300 mr-2">{m.status}</span>
                  <span className="text-emerald-400">+{m.additions}</span> /{' '}
                  <span className="text-rose-400">-{m.deletions}</span>
                </span>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            4. Potentially Affected Files ({analysis.affectedFiles.length})
          </h3>
          {analysis.affectedFiles.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-6 text-center">
              No downstream modules depend on the modified files.
            </p>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {analysis.affectedFiles.map((aff) => (
                <div
                  key={aff.path}
                  className="p-2.5 rounded-lg bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[var(--text-primary)] truncate">{aff.path}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <RoleBadge role={aff.moduleRole} />
                      <ConfidenceBadge confidence={aff.confidence} />
                    </div>
                  </div>
                  <p className="text-[11px] font-mono text-[var(--text-muted)]">
                    {aff.impactType.toUpperCase()} (d={aff.depth}): {aff.dependencyPath.join(' → ')}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* 5: Dependency Graph */}
      {graphNodes.length > 0 && (
        <Card className="p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            5. Dependency & Impact Graph
          </h3>
          <DependencyGraphCanvas
            nodes={graphNodes}
            edges={graphEdges}
            modifiedPaths={modifiedPaths}
            directPaths={directPaths}
            transitivePaths={transitivePaths}
            height="420px"
          />
        </Card>
      )}

      {/* 7: Risk Contributing Factors */}
      <Card className="p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            7. Risk Contributing Factors
          </h3>
          <span className="text-[11px] text-[var(--text-muted)]">
            Measured = AST/graph counts · Heuristic = structural proxy · Unknown = not measured at runtime
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {report.riskFactors.map((f) => (
            <div
              key={f.name}
              className="p-3.5 rounded-lg bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-xs space-y-1.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-[var(--text-primary)]">
                  {f.name} ({Math.round(f.weight * 100)}% · +{f.weightedContribution} pts)
                </span>
                <div className="flex items-center gap-2">
                  <FactorStatusBadge status={f.status} factorName={f.name} />
                  <span className="font-mono font-bold text-[var(--text-primary)]">{f.score}/100</span>
                </div>
              </div>
              <p className="text-[var(--text-secondary)] leading-relaxed">{f.detail}</p>
            </div>
          ))}
        </div>
      </Card>

      {/* 8 & 9: Test Recommendations & AI Explanation */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            8. Test Recommendations
          </h3>
          {analysis.relatedTests.length > 0 && (
            <div className="space-y-1.5 pb-2 border-b border-[var(--border-subtle)]">
              <p className="text-xs text-[var(--text-muted)]">Detected Related Tests:</p>
              {analysis.relatedTests.map((t) => (
                <div
                  key={t.path}
                  className="px-2.5 py-1.5 rounded bg-[var(--bg-tertiary)] text-xs font-mono flex justify-between gap-2"
                >
                  <span className="text-emerald-300 truncate">{t.path}</span>
                  <ConfidenceBadge confidence={t.relationType} />
                </div>
              ))}
            </div>
          )}
          <ul className="space-y-2 text-xs text-[var(--text-secondary)]">
            {report.recommendations.map((r, i) => (
              <li key={i} className="p-2.5 rounded-lg bg-[var(--bg-tertiary)] leading-relaxed">
                {r}
              </li>
            ))}
          </ul>
        </Card>

        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-violet-400" />
              9. Grounded AI Explanation
            </h3>
            <span className="px-2 py-0.5 rounded text-[11px] bg-violet-500/15 text-violet-300 border border-violet-500/30">
              {report.aiMode === 'rule-based' ? 'Rule-Based Mode' : `${report.aiMode.toUpperCase()} Mode`}
            </span>
          </div>
          <p className="text-xs font-medium text-[var(--text-primary)]">{report.summary}</p>
          <div className="p-3.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] whitespace-pre-wrap leading-relaxed max-h-72 overflow-y-auto">
            {report.aiExplanation}
          </div>
        </Card>
      </div>

      {/* 10: Interactive Reviewer Checklist */}
      <Card className="p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            10. Reviewer Sign-Off Checklist
          </h3>
          <span className="text-xs text-[var(--text-muted)]">
            {report.testChecklist.filter((c) => c.checked).length} / {report.testChecklist.length} completed
          </span>
        </div>
        <div className="space-y-2">
          {report.testChecklist.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => handleToggleChecklist(item.id, !item.checked)}
              className={`w-full p-3 rounded-lg border text-left flex items-start gap-3 text-xs transition-colors ${
                item.checked
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-[var(--text-primary)]'
                  : 'bg-[var(--bg-tertiary)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
              }`}
            >
              {item.checked ? (
                <CheckSquare className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <Square className="w-4 h-4 text-[var(--text-muted)] shrink-0 mt-0.5" />
              )}
              <div className="flex-1">
                <span className={item.checked ? 'line-through opacity-80' : ''}>{item.label}</span>
                <span className="ml-2 px-1.5 py-0.5 rounded bg-[var(--bg-primary)] text-[10px] uppercase font-mono text-[var(--text-muted)]">
                  {item.category}
                </span>
              </div>
            </button>
          ))}
        </div>
      </Card>
    </div>
  );
}
