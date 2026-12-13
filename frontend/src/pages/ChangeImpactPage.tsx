import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  FileCheck2,
  FlaskConical,
  GitBranch,
  GitPullRequest,
  Loader2,
  Play,
  Sparkles,
} from 'lucide-react';
import { aiApi, analysisApi, extractErrorMessage, repoApi } from '../api/client';
import { DependencyGraphCanvas } from '../components/graphs/DependencyGraphCanvas';
import { ConfidenceBadge, DemoBadge, RoleBadge, SeverityBadge } from '../components/ui/Badges';
import { Card, EmptyState, LoadingState } from '../components/ui/Common';
import { useAuth } from '../context/AuthContext';
import {
  Analysis,
  GraphEdgeData,
  GraphNodeData,
  PullSummary,
  Report,
  Repository,
} from '../types';

export function ChangeImpactPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { notify } = useAuth();

  const [repos, setRepos] = useState<Repository[]>([]);
  const [selectedRepoId, setSelectedRepoId] = useState<string>(searchParams.get('repo') || '');
  const [mode, setMode] = useState<'pr' | 'compare'>('pr');
  const [pulls, setPulls] = useState<PullSummary[]>([]);
  const [branches, setBranches] = useState<string[]>([]);
  const [selectedPr, setSelectedPr] = useState<number | ''>('');
  const [baseBranch, setBaseBranch] = useState('');
  const [headBranch, setHeadBranch] = useState('');
  const [graphNodes, setGraphNodes] = useState<GraphNodeData[]>([]);
  const [graphEdges, setGraphEdges] = useState<GraphEdgeData[]>([]);

  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [metaLoading, setMetaLoading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [aiRefreshing, setAiRefreshing] = useState(false);

  useEffect(() => {
    const initialAnalysisId = searchParams.get('analysis');
    Promise.all([
      repoApi.list(),
      initialAnalysisId ? analysisApi.report(initialAnalysisId).catch(() => null) : Promise.resolve(null),
    ])
      .then(([repoList, existing]) => {
        setRepos(repoList);
        if (existing) {
          setAnalysis(existing.analysis);
          setReport(existing.report);
          const rId =
            typeof existing.analysis.repositoryId === 'string'
              ? existing.analysis.repositoryId
              : existing.analysis.repositoryId._id;
          setSelectedRepoId(rId);
        } else if (!selectedRepoId && repoList.length > 0) {
          const scanned = repoList.find((r) => r.scannedFileCount > 0) || repoList[0];
          setSelectedRepoId(scanned._id);
        }
      })
      .catch((err) => notify('error', extractErrorMessage(err, 'Failed to load repositories')))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedRepoId) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('repo', selectedRepoId);
        return next;
      },
      { replace: true }
    );
    setMetaLoading(true);
    Promise.all([
      repoApi.pulls(selectedRepoId).catch(() => []),
      repoApi.branches(selectedRepoId).catch(() => []),
      repoApi.graph(selectedRepoId).catch(() => ({ nodes: [], edges: [] })),
    ])
      .then(([pullList, branchList, graphData]) => {
        setPulls(pullList);
        setSelectedPr(pullList.length > 0 ? pullList[0].number : '');
        setBranches(branchList);
        setBaseBranch(branchList[0] || '');
        setHeadBranch(branchList[1] || branchList[0] || '');
        setGraphNodes(graphData.nodes);
        setGraphEdges(graphData.edges);
      })
      .finally(() => setMetaLoading(false));
  }, [selectedRepoId]);

  const handleAnalyzePr = async () => {
    if (!selectedRepoId || !selectedPr) return;
    setAnalyzing(true);
    try {
      const res = await repoApi.analyzePull(selectedRepoId, Number(selectedPr));
      setAnalysis(res.analysis);
      setReport(res.report);
      const graphData = await repoApi.graph(selectedRepoId);
      setGraphNodes(graphData.nodes);
      setGraphEdges(graphData.edges);
      notify('success', `Analyzed PR #${selectedPr} — Change Impact Passport ready`);
    } catch (err) {
      notify('error', extractErrorMessage(err, 'Pull Request analysis failed'));
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAnalyzeCompare = async () => {
    if (!selectedRepoId || !baseBranch || !headBranch) return;
    if (baseBranch === headBranch) {
      notify('error', 'Select two different branches to compare');
      return;
    }
    setAnalyzing(true);
    try {
      const res = await repoApi.analyzeCompare(selectedRepoId, baseBranch, headBranch);
      setAnalysis(res.analysis);
      setReport(res.report);
      const graphData = await repoApi.graph(selectedRepoId);
      setGraphNodes(graphData.nodes);
      setGraphEdges(graphData.edges);
      notify('success', `Analyzed diff ${baseBranch}...${headBranch}`);
    } catch (err) {
      notify('error', extractErrorMessage(err, 'Branch comparison analysis failed'));
    } finally {
      setAnalyzing(false);
    }
  };

  const handleRegenerateAi = async () => {
    if (!analysis) return;
    setAiRefreshing(true);
    try {
      const res = await aiApi.explain(analysis._id);
      setReport((prev) =>
        prev
          ? {
              ...prev,
              summary: res.summary,
              aiExplanation: res.aiExplanation,
              aiMode: res.aiMode,
            }
          : prev
      );
      notify('success', `Updated explanation (${res.aiMode} mode)`);
    } catch (err) {
      notify('error', extractErrorMessage(err, 'Could not refresh explanation'));
    } finally {
      setAiRefreshing(false);
    }
  };

  const activeRepo = repos.find((r) => r._id === selectedRepoId);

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

  if (loading) return <LoadingState message="Loading Change Impact Explorer..." />;

  if (repos.length === 0) {
    return (
      <EmptyState
        icon={<GitPullRequest className="w-6 h-6" />}
        title="No repositories connected"
        description="Connect a GitHub repository or load the Demo Repository to analyze Pull Requests and branch diffs."
        action={
          <Link
            to="/app/repositories"
            className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium"
          >
            Connect Repository
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Change Impact Explorer
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Select a GitHub Pull Request or branch diff to trace direct & transitive blast radius and generate a Change Impact Passport.
          </p>
        </div>
        {activeRepo?.isDemo && <DemoBadge />}
      </div>

      {/* Analysis Control Bar */}
      <Card className="p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-4">
            <label className="block text-xs font-medium text-[var(--text-muted)] mb-1.5">
              Repository
            </label>
            <select
              value={selectedRepoId}
              onChange={(e) => {
                setSelectedRepoId(e.target.value);
                setAnalysis(null);
                setReport(null);
              }}
              className="w-full px-3 py-2.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
            >
              {repos.map((r) => (
                <option key={r._id} value={r._id}>
                  {r.fullName} {r.isDemo ? '(Demo)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-8 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setMode('pr')}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors ${
                mode === 'pr'
                  ? 'bg-violet-600/20 border-violet-500/40 text-violet-300'
                  : 'bg-[var(--bg-primary)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
              }`}
            >
              <GitPullRequest className="w-3.5 h-3.5 inline mr-1.5" />
              Pull Request
            </button>
            <button
              type="button"
              onClick={() => setMode('compare')}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors ${
                mode === 'compare'
                  ? 'bg-violet-600/20 border-violet-500/40 text-violet-300'
                  : 'bg-[var(--bg-primary)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
              }`}
            >
              <GitBranch className="w-3.5 h-3.5 inline mr-1.5" />
              Compare Branches
            </button>
          </div>
        </div>

        {metaLoading ? (
          <div className="text-xs text-[var(--text-muted)] flex items-center gap-2 py-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin" /> Fetching pull requests & branches...
          </div>
        ) : mode === 'pr' ? (
          <div className="flex flex-col sm:flex-row gap-3">
            <select
              value={selectedPr}
              onChange={(e) => setSelectedPr(e.target.value ? Number(e.target.value) : '')}
              className="flex-1 px-3 py-2.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
            >
              {pulls.length === 0 ? (
                <option value="">No pull requests found in this repository</option>
              ) : (
                pulls.map((pr) => (
                  <option key={pr.number} value={pr.number}>
                    #{pr.number} [{pr.state}] — {pr.title} ({pr.baseRef} ← {pr.headRef})
                  </option>
                ))
              )}
            </select>
            <button
              onClick={handleAnalyzePr}
              disabled={analyzing || !selectedPr}
              className="px-5 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors"
            >
              {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
              {analyzing ? 'Analyzing Impact...' : 'Analyze Pull Request'}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
            <div className="sm:col-span-4">
              <select
                value={baseBranch}
                onChange={(e) => setBaseBranch(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-xs"
              >
                {branches.map((b) => (
                  <option key={b} value={b}>
                    Base: {b}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-1 text-center text-[var(--text-muted)] text-xs">...</div>
            <div className="sm:col-span-4">
              <select
                value={headBranch}
                onChange={(e) => setHeadBranch(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-xs"
              >
                {branches.map((b) => (
                  <option key={b} value={b}>
                    Head: {b}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-3">
              <button
                onClick={handleAnalyzeCompare}
                disabled={analyzing || branches.length < 2}
                className="w-full px-4 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-xs font-medium inline-flex items-center justify-center gap-2"
              >
                {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                Analyze Diff
              </button>
            </div>
          </div>
        )}
      </Card>

      {/* Analysis Output */}
      {analysis && (
        <div className="space-y-6">
          {/* Summary Banner */}
          <Card className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-violet-500/30">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <SeverityBadge severity={analysis.severity} />
                <span className="text-sm font-semibold text-[var(--text-primary)]">
                  Risk Score: {analysis.riskScore} / 100
                </span>
                {analysis.isDemo && <DemoBadge />}
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                {report?.summary ||
                  `${analysis.modifiedFiles.length} modified file(s), ${analysis.affectedFiles.length} potentially affected module(s), ${analysis.relatedTests.length} related test(s).`}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                onClick={() => navigate(`/app/risk?analysis=${analysis._id}`)}
                className="px-3.5 py-2 rounded-lg border border-[var(--border-strong)] hover:bg-[var(--bg-tertiary)] text-xs font-medium"
              >
                Risk Breakdown
              </button>
              {report && (
                <Link
                  to={`/app/reports/${report._id}`}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/20 border border-cyan-500/30 text-cyan-300 text-xs font-medium"
                >
                  <FileCheck2 className="w-4 h-4" />
                  Open Change Impact Passport
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              )}
            </div>
          </Card>

          {analysis.warnings && analysis.warnings.length > 0 && (
            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-start gap-2.5 text-xs text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold text-amber-300">Incomplete Analysis Scope Notice</p>
                {analysis.warnings.map((w, i) => (
                  <p key={i}>{w}</p>
                ))}
              </div>
            </div>
          )}

          {/* Interactive Impact Map */}
          {graphNodes.length > 0 && (
            <Card className="p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Interactive Change Impact Map
                </h2>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--text-muted)]">
                  <span className="text-violet-300">● Changed ({modifiedPaths.length})</span>
                  <span className="text-amber-300">● Direct ({directPaths.length})</span>
                  <span className="text-cyan-300">● Transitive ({transitivePaths.length})</span>
                </div>
              </div>
              <DependencyGraphCanvas
                nodes={graphNodes}
                edges={graphEdges}
                modifiedPaths={modifiedPaths}
                directPaths={directPaths}
                transitivePaths={transitivePaths}
                height="440px"
              />
            </Card>
          )}

          {/* Modified, Affected, Tests */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Modified Files */}
            <Card className="p-5 space-y-3">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Modified Files ({analysis.modifiedFiles.length})
              </h3>
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {analysis.modifiedFiles.map((mod) => (
                  <div
                    key={mod.path}
                    className="p-2.5 rounded-lg bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[var(--text-primary)] truncate">
                        {mod.path}
                      </span>
                      <span className="uppercase text-[10px] font-semibold px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-300">
                        {mod.status}
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
                      <span className="text-emerald-400">+{mod.additions}</span> /{' '}
                      <span className="text-rose-400">-{mod.deletions}</span>
                    </p>
                  </div>
                ))}
              </div>
            </Card>

            {/* Affected Files */}
            <Card className="p-5 space-y-3">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Potentially Affected Modules ({analysis.affectedFiles.length})
              </h3>
              {analysis.affectedFiles.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                  No downstream modules depend on the changed files in the parsed graph.
                </p>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {analysis.affectedFiles.map((aff) => (
                    <div
                      key={aff.path}
                      className="p-2.5 rounded-lg bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[var(--text-primary)] truncate">
                          {aff.path}
                        </span>
                        <ConfidenceBadge confidence={aff.confidence} />
                      </div>
                      <div className="flex items-center gap-2 text-[11px]">
                        <span
                          className={
                            aff.impactType === 'direct' ? 'text-amber-300 font-medium' : 'text-cyan-300 font-medium'
                          }
                        >
                          {aff.impactType.toUpperCase()} (d={aff.depth})
                        </span>
                        <RoleBadge role={aff.moduleRole} />
                      </div>
                      <p className="text-[10px] font-mono text-[var(--text-muted)] break-all">
                        {aff.dependencyPath.join(' → ')}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            {/* Related Tests */}
            <Card className="p-5 space-y-3">
              <h3 className="text-sm font-semibold text-[var(--text-primary)] flex items-center gap-2">
                <FlaskConical className="w-4 h-4 text-emerald-400" />
                Related Tests ({analysis.relatedTests.length})
              </h3>
              {analysis.relatedTests.length === 0 ? (
                <div className="p-4 rounded-lg bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200">
                  No statically linked or naming-matched test files were detected for these changes. Consider adding unit tests before merging.
                </div>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {analysis.relatedTests.map((t) => (
                    <div
                      key={t.path}
                      className="p-2.5 rounded-lg bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-emerald-300 truncate">{t.path}</span>
                        <ConfidenceBadge confidence={t.relationType} />
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)] font-mono truncate">
                        Covers: {t.coversFile}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          {/* Grounded AI Code Explainer Panel */}
          {report && (
            <Card className="p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Sparkles className="w-4 h-4 text-violet-400" />
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    AI Code Change Explainer
                  </h3>
                  <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-violet-500/15 text-violet-300 border border-violet-500/30">
                    {report.aiMode === 'rule-based'
                      ? 'Rule-Based Mode (No AI Key Configured)'
                      : `${report.aiMode.toUpperCase()} Grounded Mode`}
                  </span>
                </div>
                <button
                  onClick={handleRegenerateAi}
                  disabled={aiRefreshing}
                  className="px-3 py-1.5 rounded-lg border border-[var(--border-strong)] hover:bg-[var(--bg-tertiary)] text-xs font-medium inline-flex items-center gap-1.5"
                >
                  {aiRefreshing && <Loader2 className="w-3 h-3 animate-spin" />}
                  Regenerate Explanation
                </button>
              </div>

              <div className="p-4 rounded-xl bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] whitespace-pre-wrap leading-relaxed font-sans">
                {report.aiExplanation}
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
