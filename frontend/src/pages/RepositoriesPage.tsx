import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ExternalLink,
  FolderGit2,
  GitBranch,
  Loader2,
  Network,
  Play,
  Plus,
  Star,
  Trash2,
  Zap,
} from 'lucide-react';
import { extractErrorMessage, repoApi } from '../api/client';
import { DemoBadge, StatusBadge } from '../components/ui/Badges';
import { Card, EmptyState, LoadingState } from '../components/ui/Common';
import { useAuth } from '../context/AuthContext';
import { Repository } from '../types';

export function RepositoriesPage() {
  const { notify } = useAuth();
  const navigate = useNavigate();
  const [repos, setRepos] = useState<Repository[]>([]);
  const [loading, setLoading] = useState(true);
  const [githubUrl, setGithubUrl] = useState('');
  const [branch, setBranch] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [scanningId, setScanningId] = useState<string | null>(null);
  const [demoLoading, setDemoLoading] = useState(false);

  const loadRepos = async () => {
    try {
      const list = await repoApi.list();
      setRepos(list);
    } catch (err) {
      notify('error', extractErrorMessage(err, 'Failed to fetch repositories'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRepos();
  }, []);

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = githubUrl.trim();
    if (!trimmed) return;

    setConnecting(true);
    try {
      const { repository, alreadyConnected } = await repoApi.connect(
        trimmed,
        branch.trim() || undefined
      );
      notify(
        'success',
        alreadyConnected
          ? `Updated metadata for ${repository.fullName}`
          : `Connected ${repository.fullName}. Click "Scan Repository" to parse its AST.`
      );
      setGithubUrl('');
      setBranch('');
      await loadRepos();
    } catch (err) {
      notify('error', extractErrorMessage(err, 'Could not connect repository'));
    } finally {
      setConnecting(false);
    }
  };

  const handleScan = async (repo: Repository) => {
    setScanningId(repo._id);
    try {
      const updated = await repoApi.analyze(repo._id);
      notify(
        updated.analysisStatus === 'partial' ? 'info' : 'success',
        `Scanned ${updated.scannedFileCount} source files (${updated.edgeCount} dependency edges)`
      );
      await loadRepos();
    } catch (err) {
      notify('error', extractErrorMessage(err, 'Repository scan failed'));
      await loadRepos();
    } finally {
      setScanningId(null);
    }
  };

  const handleDelete = async (repo: Repository) => {
    try {
      await repoApi.delete(repo._id);
      notify('info', `Removed ${repo.fullName}`);
      setRepos((prev) => prev.filter((r) => r._id !== repo._id));
    } catch (err) {
      notify('error', extractErrorMessage(err, 'Failed to remove repository'));
    }
  };

  const handleSeedDemo = async () => {
    setDemoLoading(true);
    try {
      const res = await repoApi.createDemo();
      notify('success', `Demo repository ${res.repository.fullName} ready`);
      await loadRepos();
    } catch (err) {
      notify('error', extractErrorMessage(err, 'Failed to create demo repository'));
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Repository Management
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Connect public GitHub repositories (or private repos with a token in Settings) and parse their dependency graph.
          </p>
        </div>
        <button
          onClick={handleSeedDemo}
          disabled={demoLoading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500/10 hover:bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-medium transition-colors"
        >
          {demoLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
          Add Sample Demo Repo
        </button>
      </div>

      {/* Connect Repository Form */}
      <Card className="p-5">
        <h2 className="text-sm font-semibold text-[var(--text-primary)] mb-3">
          Connect GitHub Repository
        </h2>
        <form onSubmit={handleConnect} className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-7">
            <input
              type="text"
              required
              value={githubUrl}
              onChange={(e) => setGithubUrl(e.target.value)}
              placeholder="https://github.com/expressjs/express or owner/repo"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] focus:border-violet-500 focus:outline-none text-sm text-[var(--text-primary)] font-mono"
            />
          </div>
          <div className="md:col-span-3">
            <input
              type="text"
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
              placeholder="Branch (optional, default)"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] focus:border-violet-500 focus:outline-none text-sm text-[var(--text-primary)] font-mono"
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={connecting}
              className="w-full h-full py-2.5 px-4 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-60 text-white text-sm font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              {connecting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              Connect
            </button>
          </div>
        </form>
        <p className="mt-2.5 text-xs text-[var(--text-muted)]">
          Examples you can test live: <code className="text-zinc-300">expressjs/express</code>,{' '}
          <code className="text-zinc-300">colinhacks/zod</code>, or{' '}
          <code className="text-zinc-300">axios/axios</code>.
        </p>
      </Card>

      {/* Repository List */}
      {loading ? (
        <LoadingState message="Loading connected repositories..." />
      ) : repos.length === 0 ? (
        <EmptyState
          icon={<FolderGit2 className="w-6 h-6" />}
          title="No repositories connected yet"
          description="Enter a GitHub repository URL above to inspect its file tree and dependencies, or load the sample Demo Repository."
          action={
            <button
              onClick={handleSeedDemo}
              disabled={demoLoading}
              className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium"
            >
              Load Sample Demo Repository
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {repos.map((repo) => {
            const isScanning = scanningId === repo._id || repo.analysisStatus === 'scanning';
            return (
              <Card key={repo._id} className="p-5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="text-base font-semibold text-[var(--text-primary)]">
                        {repo.fullName}
                      </h3>
                      <StatusBadge status={repo.analysisStatus} />
                      {repo.isDemo && <DemoBadge />}
                      <a
                        href={repo.githubUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        title="Open on GitHub"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>

                    {repo.description && (
                      <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
                        {repo.description}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-muted)] pt-1">
                      <span className="inline-flex items-center gap-1">
                        <GitBranch className="w-3.5 h-3.5" /> {repo.defaultBranch}
                      </span>
                      <span>Language: {repo.primaryLanguage}</span>
                      <span className="inline-flex items-center gap-1">
                        <Star className="w-3.5 h-3.5" /> {repo.stars.toLocaleString()}
                      </span>
                      <span>
                        Files: <strong className="text-[var(--text-primary)]">{repo.scannedFileCount}</strong>{' '}
                        parsed / {repo.fileCount} total
                      </span>
                      <span>
                        Edges: <strong className="text-cyan-400">{repo.edgeCount}</strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      onClick={() => handleScan(repo)}
                      disabled={isScanning}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-60 text-white text-xs font-medium transition-colors"
                    >
                      {isScanning ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Play className="w-3.5 h-3.5" />
                      )}
                      {isScanning
                        ? 'Scanning AST...'
                        : repo.scannedFileCount > 0
                        ? 'Re-Scan AST'
                        : 'Scan Repository'}
                    </button>

                    <Link
                      to={`/app/repositories/${repo._id}`}
                      className="px-3 py-2 rounded-lg border border-[var(--border-strong)] hover:bg-[var(--bg-tertiary)] text-xs font-medium text-[var(--text-primary)] transition-colors"
                    >
                      File Intelligence
                    </Link>

                    <button
                      onClick={() => navigate(`/app/dependencies?repo=${repo._id}`)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--border-strong)] hover:bg-[var(--bg-tertiary)] text-xs font-medium text-[var(--text-primary)] transition-colors"
                    >
                      <Network className="w-3.5 h-3.5 text-cyan-400" />
                      Graph
                    </button>

                    <button
                      onClick={() => navigate(`/app/impact?repo=${repo._id}`)}
                      className="px-3 py-2 rounded-lg border border-cyan-500/30 bg-cyan-500/10 hover:bg-cyan-500/15 text-xs font-medium text-cyan-300 transition-colors"
                    >
                      Analyze PR
                    </button>

                    <button
                      onClick={() => handleDelete(repo)}
                      title="Remove repository"
                      className="p-2 rounded-lg border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-rose-400 hover:border-rose-500/30 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {repo.analysisWarnings && repo.analysisWarnings.length > 0 && (
                  <div className="mt-3 p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/25 flex items-start gap-2 text-xs text-amber-200">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      {repo.analysisWarnings.map((w, idx) => (
                        <p key={idx}>{w}</p>
                      ))}
                    </div>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
