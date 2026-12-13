import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { History, Search } from 'lucide-react';
import { analysisApi, extractErrorMessage } from '../api/client';
import { DemoBadge, SeverityBadge } from '../components/ui/Badges';
import { Card, EmptyState, LoadingState } from '../components/ui/Common';
import { useAuth } from '../context/AuthContext';
import { Analysis } from '../types';

export function AnalysisHistoryPage() {
  const { notify } = useAuth();
  const [analyses, setAnalyses] = useState<Analysis[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [severityFilter, setSeverityFilter] = useState<string>('ALL');

  useEffect(() => {
    analysisApi
      .list()
      .then(setAnalyses)
      .catch((err) => notify('error', extractErrorMessage(err, 'Failed to load analysis history')))
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return analyses.filter((a) => {
      if (severityFilter !== 'ALL' && a.severity !== severityFilter) return false;
      if (!q) return true;
      const repoName =
        typeof a.repositoryId === 'object' ? a.repositoryId.fullName.toLowerCase() : '';
      const prText = a.pullRequestNumber ? `pr #${a.pullRequestNumber}` : '';
      return (
        repoName.includes(q) ||
        prText.includes(q) ||
        (a.pullRequestTitle || '').toLowerCase().includes(q) ||
        a.commitSha.toLowerCase().includes(q) ||
        (a.headBranch || '').toLowerCase().includes(q)
      );
    });
  }, [analyses, search, severityFilter]);

  if (loading) return <LoadingState message="Loading Analysis History..." />;

  if (analyses.length === 0) {
    return (
      <EmptyState
        icon={<History className="w-6 h-6" />}
        title="No analyses recorded yet"
        description="Run an analysis on any GitHub Pull Request or branch diff to populate your audit trail."
        action={
          <Link
            to="/app/impact"
            className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium"
          >
            Analyze a Change
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          Analysis History
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-1">
          Audit log of all completed Pull Request and branch comparison impact analyses.
        </p>
      </div>

      {/* Filters */}
      <Card className="p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by repository, PR #, branch, or commit SHA..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-xs focus:border-violet-500 focus:outline-none"
          />
        </div>
        <select
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value)}
          className="px-3 py-2 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-xs"
        >
          <option value="ALL">All Severities</option>
          <option value="Low">Low (0–29)</option>
          <option value="Medium">Medium (30–59)</option>
          <option value="High">High (60–79)</option>
          <option value="Critical">Critical (80–100)</option>
        </select>
      </Card>

      {/* Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--bg-tertiary)] text-[var(--text-muted)] uppercase tracking-wider border-b border-[var(--border-subtle)]">
              <tr>
                <th className="py-3 px-4 font-medium">Repository</th>
                <th className="py-3 px-4 font-medium">PR / Commit</th>
                <th className="py-3 px-4 font-medium">Date</th>
                <th className="py-3 px-4 font-medium">Risk Score</th>
                <th className="py-3 px-4 font-medium">Severity</th>
                <th className="py-3 px-4 font-medium">Modified</th>
                <th className="py-3 px-4 font-medium">Affected</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {filtered.map((a) => {
                const repoName =
                  typeof a.repositoryId === 'object' ? a.repositoryId.fullName : 'Repository';
                return (
                  <tr key={a._id} className="hover:bg-[var(--bg-tertiary)]/40 transition-colors">
                    <td className="py-3.5 px-4 font-medium text-[var(--text-primary)]">
                      <div className="flex items-center gap-2">
                        <span>{repoName}</span>
                        {a.isDemo && <DemoBadge />}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[var(--text-secondary)]">
                      {a.pullRequestNumber
                        ? `PR #${a.pullRequestNumber}`
                        : a.baseBranch && a.headBranch
                        ? `${a.baseBranch}...${a.headBranch}`
                        : a.commitSha.slice(0, 7)}
                    </td>
                    <td className="py-3.5 px-4 text-[var(--text-muted)]">
                      {new Date(a.createdAt).toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 font-mono font-semibold text-[var(--text-primary)]">
                      {a.riskScore}/100
                    </td>
                    <td className="py-3.5 px-4">
                      <SeverityBadge severity={a.severity} />
                    </td>
                    <td className="py-3.5 px-4 font-mono">{a.modifiedFiles.length}</td>
                    <td className="py-3.5 px-4 font-mono">{a.affectedFiles.length}</td>
                    <td className="py-3.5 px-4 text-right space-x-2">
                      <Link
                        to={`/app/impact?analysis=${a._id}`}
                        className="text-violet-400 hover:text-violet-300 font-medium"
                      >
                        Impact
                      </Link>
                      <Link
                        to={`/app/risk?analysis=${a._id}`}
                        className="text-cyan-400 hover:text-cyan-300 font-medium"
                      >
                        Risk
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
