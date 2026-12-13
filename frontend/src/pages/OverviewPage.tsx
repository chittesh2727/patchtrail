import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  FileCode2,
  FileCheck2,
  FolderGit2,
  Github,
  ShieldAlert,
  Zap,
  ArrowUpRight,
} from 'lucide-react';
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
import { analysisApi, extractErrorMessage, repoApi, reportApi } from '../api/client';
import { DemoBadge, SeverityBadge, StatusBadge } from '../components/ui/Badges';
import { Card, LoadingState, StatCard } from '../components/ui/Common';
import { useAuth } from '../context/AuthContext';
import { Analysis, Report, Repository } from '../types';

export function OverviewPage() {
  const { user, health, notify } = useAuth();
  const navigate = useNavigate();
  const [repos, setRepos] = useState<Repository[]>([]);
  const [analyses, setAnalyses] = useState<Analysis[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [seedingDemo, setSeedingDemo] = useState(false);

  const loadOverview = async () => {
    setLoading(true);
    try {
      const [repoList, analysisList, reportList] = await Promise.all([
        repoApi.list(),
        analysisApi.list(),
        reportApi.list(),
      ]);
      setRepos(repoList);
      setAnalyses(analysisList);
      setReports(reportList);
    } catch (err) {
      notify('error', extractErrorMessage(err, 'Failed to load dashboard overview'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const handleLoadDemo = async () => {
    setSeedingDemo(true);
    try {
      await repoApi.createDemo();
      notify('success', 'Demo repository analyzed and Change Impact Passport generated');
      await loadOverview();
    } catch (err) {
      notify('error', extractErrorMessage(err, 'Failed to seed demo repository'));
    } finally {
      setSeedingDemo(false);
    }
  };

  if (loading) {
    return <LoadingState message="Loading PatchTrail telemetry..." />;
  }

  const totalFilesScanned = repos.reduce((sum, r) => sum + (r.scannedFileCount || 0), 0);
  const highRiskCount = analyses.filter(
    (a) => a.severity === 'High' || a.severity === 'Critical'
  ).length;

  const riskDistData = [
    { name: 'Low', count: analyses.filter((a) => a.severity === 'Low').length, color: '#10B981' },
    { name: 'Medium', count: analyses.filter((a) => a.severity === 'Medium').length, color: '#F59E0B' },
    { name: 'High', count: analyses.filter((a) => a.severity === 'High').length, color: '#F97316' },
    { name: 'Critical', count: analyses.filter((a) => a.severity === 'Critical').length, color: '#F43F5E' },
  ];

  const githubConnected =
    Boolean(user?.hasPersonalGithubToken) || Boolean(health?.githubTokenConfigured);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Engineering Risk Overview
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Monitor repository dependency coverage, pull request blast radii, and Change Impact Passports.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={handleLoadDemo}
            disabled={seedingDemo}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-amber-500/10 hover:bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-medium transition-colors"
          >
            <Zap className="w-3.5 h-3.5" />
            {seedingDemo ? 'Running Demo...' : 'Run Demo Analysis'}
          </button>
          <Link
            to="/app/impact"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium transition-colors"
          >
            Analyze Pull Request
          </Link>
        </div>
      </div>

      {/* KPI Widgets */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Repositories Analyzed"
          value={repos.length}
          subtext={`${repos.filter((r) => r.analysisStatus === 'completed' || r.analysisStatus === 'partial').length} scanned`}
          icon={<FolderGit2 className="w-5 h-5" />}
          accentClass="text-violet-400"
        />
        <StatCard
          label="Total Files Scanned"
          value={totalFilesScanned}
          subtext="Parsed via AST analyzer"
          icon={<FileCode2 className="w-5 h-5" />}
          accentClass="text-blue-400"
        />
        <StatCard
          label="High-Risk Changes"
          value={highRiskCount}
          subtext="Score ≥ 60 (High / Critical)"
          icon={<ShieldAlert className="w-5 h-5" />}
          accentClass="text-orange-400"
        />
        <StatCard
          label="Analyses Completed"
          value={analyses.length}
          subtext={`${reports.length} Passports generated`}
          icon={<Activity className="w-5 h-5" />}
          accentClass="text-cyan-400"
        />
      </div>

      {/* Main Grid: Risk Distribution + GitHub Connection Status */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <Card className="lg:col-span-2 p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Risk Distribution Across Analyses
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-0.5">
                Breakdown by severity tier (0–29 Low, 30–59 Medium, 60–79 High, 80–100 Critical)
              </p>
            </div>
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={riskDistData} margin={{ top: 10, right: 16, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f222e" vertical={false} />
                <XAxis dataKey="name" stroke="#71717a" fontSize={12} tickLine={false} />
                <YAxis stroke="#71717a" fontSize={12} allowDecimals={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#161821',
                    borderColor: '#2d3142',
                    borderRadius: '0.5rem',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={56}>
                  {riskDistData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Integration & Engine Status
              </h2>
              <Github className="w-4 h-4 text-[var(--text-muted)]" />
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <div className="p-3 rounded-lg bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] flex items-center justify-between">
                <span className="text-[var(--text-secondary)]">GitHub REST API</span>
                <span className={githubConnected ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'}>
                  {githubConnected ? 'Authenticated (5k/hr)' : 'Public Mode (60/hr)'}
                </span>
              </div>
              <div className="p-3 rounded-lg bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] flex items-center justify-between">
                <span className="text-[var(--text-secondary)]">AST Code Parser</span>
                <span className="text-cyan-400 font-medium">JS / TS Active</span>
              </div>
              <div className="p-3 rounded-lg bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] flex items-center justify-between">
                <span className="text-[var(--text-secondary)]">AI Explainer</span>
                <span className="text-violet-300 font-medium">
                  {health?.aiKeyConfigured ? health.aiProvider.toUpperCase() : 'Rule-Based Mode'}
                </span>
              </div>
              <div className="p-3 rounded-lg bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] flex items-center justify-between">
                <span className="text-[var(--text-secondary)]">Storage Engine</span>
                <span className="text-zinc-300 font-mono">
                  {health?.databaseMode === 'in-memory' ? 'MongoDB (Dev Memory)' : 'MongoDB'}
                </span>
              </div>
            </div>
          </div>

          <Link
            to="/app/settings"
            className="mt-5 w-full py-2 rounded-lg border border-[var(--border-strong)] hover:bg-[var(--bg-tertiary)] text-center text-xs font-medium text-[var(--text-primary)] transition-colors"
          >
            Configure GitHub & AI Settings
          </Link>
        </Card>
      </div>

      {/* Recent Repository Activity & Recent Change Reports */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card className="p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Recent Repository Activity
            </h2>
            <Link to="/app/repositories" className="text-xs text-violet-400 hover:text-violet-300">
              Manage all →
            </Link>
          </div>
          {repos.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-6 text-center">
              No repositories connected yet. Connect a GitHub repo or run Demo Analysis above.
            </p>
          ) : (
            <div className="space-y-2.5">
              {repos.slice(0, 5).map((repo) => (
                <div
                  key={repo._id}
                  onClick={() => navigate(`/app/repositories/${repo._id}`)}
                  className="p-3 rounded-lg bg-[var(--bg-tertiary)]/60 hover:bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] flex items-center justify-between gap-3 cursor-pointer transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-[var(--text-primary)] truncate">
                        {repo.fullName}
                      </span>
                      {repo.isDemo && <DemoBadge />}
                    </div>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      {repo.primaryLanguage} · {repo.scannedFileCount} parsed files · {repo.edgeCount} edges
                    </p>
                  </div>
                  <StatusBadge status={repo.analysisStatus} />
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Recent Change Impact Passports
            </h2>
            <Link to="/app/reports" className="text-xs text-violet-400 hover:text-violet-300">
              View all →
            </Link>
          </div>
          {reports.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-6 text-center">
              No Change Impact Passports yet. Analyze a Pull Request or branch diff to generate one.
            </p>
          ) : (
            <div className="space-y-2.5">
              {reports.slice(0, 5).map((rep) => {
                const a = typeof rep.analysisId === 'object' ? rep.analysisId : null;
                return (
                  <div
                    key={rep._id}
                    onClick={() => navigate(`/app/reports/${rep._id}`)}
                    className="p-3 rounded-lg bg-[var(--bg-tertiary)]/60 hover:bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] flex items-center justify-between gap-3 cursor-pointer transition-colors"
                  >
                    <div className="min-w-0 flex items-start gap-2.5">
                      <FileCheck2 className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                          {rep.title}
                        </p>
                        <p className="text-xs text-[var(--text-muted)] mt-0.5">
                          {new Date(rep.createdAt).toLocaleString()} · {rep.aiMode}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {a?.severity && <SeverityBadge severity={a.severity} />}
                      <ArrowUpRight className="w-4 h-4 text-[var(--text-muted)]" />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
