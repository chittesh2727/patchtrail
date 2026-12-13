import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Github,
  KeyRound,
  Loader2,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Sun,
  User,
} from 'lucide-react';
import { authApi, extractErrorMessage } from '../api/client';
import { Card } from '../components/ui/Common';
import { useAuth } from '../context/AuthContext';
import { GithubTokenVerification } from '../types';

export function SettingsPage() {
  const { user, health, theme, setTheme, refreshUser, logout, notify } = useAuth();
  const [name, setName] = useState(user?.name || '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [githubToken, setGithubToken] = useState('');
  const [githubUsername, setGithubUsername] = useState(user?.githubUsername || '');
  const [savingToken, setSavingToken] = useState(false);
  const [verifyingToken, setVerifyingToken] = useState(false);
  const [verification, setVerification] = useState<GithubTokenVerification | null>(null);

  const runTokenVerification = useCallback(async (showToast = false) => {
    setVerifyingToken(true);
    try {
      const result = await authApi.verifyGithubToken();
      setVerification(result);
      if (showToast) {
        notify(result.valid ? 'success' : 'error', result.message);
      }
    } catch (err) {
      if (showToast) {
        notify('error', extractErrorMessage(err, 'Failed to verify GitHub token'));
      }
    } finally {
      setVerifyingToken(false);
    }
  }, [notify]);

  useEffect(() => {
    if (user?.githubUsername) {
      setGithubUsername(user.githubUsername);
    }
  }, [user?.githubUsername]);

  useEffect(() => {
    if (user?.hasPersonalGithubToken || health?.githubTokenConfigured) {
      runTokenVerification(false);
    } else {
      setVerification(null);
    }
  }, [user?.hasPersonalGithubToken, health?.githubTokenConfigured, runTokenVerification]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await authApi.updateProfile({ name, theme });
      await refreshUser();
      notify('success', 'Profile preferences updated');
    } catch (err) {
      notify('error', extractErrorMessage(err, 'Failed to update profile'));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveGithubToken = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingToken(true);
    try {
      const res = await authApi.updateGithubToken({
        token: githubToken,
        githubUsername,
        verify: true,
      });
      setGithubToken('');
      if (res.verification) {
        setVerification(res.verification);
      }
      await refreshUser();
      notify('success', res.message);
    } catch (err) {
      notify('error', extractErrorMessage(err, 'Failed to verify and save GitHub token'));
    } finally {
      setSavingToken(false);
    }
  };

  const handleClearGithubToken = async () => {
    setSavingToken(true);
    try {
      const res = await authApi.updateGithubToken({ token: '' });
      setGithubUsername('');
      setVerification(null);
      await refreshUser();
      notify('info', res.message);
    } catch (err) {
      notify('error', extractErrorMessage(err, 'Failed to remove GitHub token'));
    } finally {
      setSavingToken(false);
    }
  };

  const hasConfiguredToken = Boolean(user?.hasPersonalGithubToken || health?.githubTokenConfigured);
  const tokenBadge = (() => {
    if (verifyingToken && hasConfiguredToken && !verification) {
      return {
        label: 'Verifying GitHub Token...',
        cls: 'bg-zinc-500/10 text-zinc-300 border-zinc-500/30',
      };
    }
    if (hasConfiguredToken && verification && !verification.valid) {
      return {
        label: `Saved Token Rejected (${verification.status || 'Error'})`,
        cls: 'bg-rose-500/10 text-rose-300 border-rose-500/30',
      };
    }
    if (user?.hasPersonalGithubToken) {
      return {
        label: verification?.login
          ? `Personal Token Verified (@${verification.login})`
          : 'Personal Encrypted Token Active',
        cls: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
      };
    }
    if (health?.githubTokenConfigured) {
      return {
        label: verification?.login
          ? `Server Token Verified (@${verification.login})`
          : 'Server GITHUB_TOKEN Active',
        cls: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
      };
    }
    return {
      label: 'Unauthenticated Public API (60 req/hr)',
      cls: 'bg-amber-500/10 text-amber-300 border-amber-500/30',
    };
  })();

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">Settings</h1>
        <p className="text-sm text-[var(--text-secondary)] mt-1">
          Manage your developer profile, GitHub integration credentials, theme, and AI engine configuration.
        </p>
      </div>

      {/* User Profile */}
      <Card className="p-6 space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
          <User className="w-4 h-4 text-violet-400" />
          User Profile
        </div>
        <form onSubmit={handleSaveProfile} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1.5">Display Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-sm focus:border-violet-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1.5">Email Address</label>
            <input
              type="email"
              disabled
              value={user?.email || ''}
              className="w-full px-3.5 py-2 rounded-lg bg-[var(--bg-tertiary)] border border-[var(--border-subtle)] text-sm text-[var(--text-muted)] cursor-not-allowed"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={savingProfile}
              className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-60 text-white text-xs font-medium inline-flex items-center gap-2"
            >
              {savingProfile && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Save Profile
            </button>
          </div>
        </form>
      </Card>

      {/* GitHub Connection */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
            <Github className="w-4 h-4 text-cyan-400" />
            GitHub Connection Settings
          </div>
          <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium border ${tokenBadge.cls}`}>
            {tokenBadge.label}
          </span>
        </div>

        {hasConfiguredToken && verification && (
          <div
            className={`p-3 rounded-lg border text-xs flex items-start gap-2.5 ${
              verification.valid
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-200'
            }`}
          >
            {verification.valid ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            )}
            <div className="space-y-0.5">
              <div className="font-medium">{verification.message}</div>
              {verification.valid && verification.rateLimitRemaining !== null && verification.rateLimitRemaining !== undefined && (
                <div className="text-[11px] opacity-80">
                  Rate limit remaining: {verification.rateLimitRemaining} / {verification.rateLimitLimit ?? '—'}
                  {verification.scopes ? ` · Scopes: ${verification.scopes}` : ''}
                </div>
              )}
              {!verification.valid && (
                <div className="text-[11px] opacity-80">
                  Generate a new Personal Access Token on GitHub (for fine-grained PATs, grant Repository access with Contents &amp; Metadata read permissions) and save it below.
                </div>
              )}
            </div>
          </div>
        )}

        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
          Public GitHub repositories work without a token (up to 60 requests/hour). To increase the limit to 5,000 requests/hour or access private repositories, configure{' '}
          <code className="text-violet-300">GITHUB_TOKEN</code> in <code className="text-violet-300">backend/.env</code> or save a Personal Access Token below. Tokens are verified against GitHub, encrypted with AES-256-GCM before database storage, and never returned in plaintext.
        </p>

        <form onSubmit={handleSaveGithubToken} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1.5">
              GitHub Username (optional)
            </label>
            <input
              type="text"
              value={githubUsername}
              onChange={(e) => setGithubUsername(e.target.value)}
              placeholder="octocat"
              className="w-full px-3.5 py-2 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-sm font-mono focus:border-violet-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--text-muted)] mb-1.5">
              Personal Access Token (AES-256-GCM encrypted)
            </label>
            <input
              type="password"
              value={githubToken}
              onChange={(e) => setGithubToken(e.target.value)}
              placeholder={user?.hasPersonalGithubToken ? '•••••••• (saved — enter to replace)' : 'ghp_... or github_pat_...'}
              className="w-full px-3.5 py-2 rounded-lg bg-[var(--bg-primary)] border border-[var(--border-subtle)] text-sm font-mono focus:border-violet-500 focus:outline-none"
            />
          </div>
          <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={savingToken || !githubToken.trim()}
              className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-1.5"
            >
              {savingToken ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <KeyRound className="w-3.5 h-3.5" />}
              Verify &amp; Save Encrypted Token
            </button>
            {hasConfiguredToken && (
              <button
                type="button"
                onClick={() => runTokenVerification(true)}
                disabled={verifyingToken || savingToken}
                className="px-4 py-2 rounded-lg border border-[var(--border-strong)] hover:bg-[var(--bg-tertiary)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5"
              >
                {verifyingToken ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                Test Saved Token
              </button>
            )}
            {user?.hasPersonalGithubToken && (
              <button
                type="button"
                onClick={handleClearGithubToken}
                disabled={savingToken}
                className="px-4 py-2 rounded-lg border border-rose-500/30 text-rose-300 hover:bg-rose-500/10 text-xs font-medium"
              >
                Remove Saved Token
              </button>
            )}
          </div>
        </form>
      </Card>

      {/* Theme Preferences */}
      <Card className="p-6 space-y-4">
        <div className="text-sm font-semibold text-[var(--text-primary)]">Theme Preferences</div>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => setTheme('dark')}
            className={`px-4 py-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-2 ${
              theme === 'dark'
                ? 'bg-violet-600/20 border-violet-500 text-violet-300'
                : 'border-[var(--border-subtle)] text-[var(--text-secondary)]'
            }`}
          >
            <Moon className="w-4 h-4" /> Dark Developer Theme (Default)
          </button>
          <button
            type="button"
            onClick={() => setTheme('light')}
            className={`px-4 py-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-2 ${
              theme === 'light'
                ? 'bg-violet-600/20 border-violet-500 text-violet-600'
                : 'border-[var(--border-subtle)] text-[var(--text-secondary)]'
            }`}
          >
            <Sun className="w-4 h-4" /> Light Theme
          </button>
        </div>
      </Card>

      {/* AI Configuration Status */}
      <Card className="p-6 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
            <Sparkles className="w-4 h-4 text-violet-400" />
            AI Code Explainer Configuration Status
          </div>
          <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-violet-500/15 text-violet-300 border border-violet-500/30">
            {health?.aiKeyConfigured
              ? `${health.aiProvider.toUpperCase()} API Active`
              : 'Rule-Based Mode (No AI Key Configured)'}
          </span>
        </div>
        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
          {health?.aiKeyConfigured
            ? `PatchTrail is connected to ${health.aiProvider.toUpperCase()} using server-side environment variables. All prompts are strictly grounded on verified AST findings.`
            : 'No GEMINI_API_KEY or OPENAI_API_KEY is configured in backend/.env. PatchTrail automatically runs in deterministic Rule-Based Explanation Mode, producing accurate summaries and checklists strictly from verified static analysis.'}
        </p>
      </Card>

      {/* Account Actions */}
      <Card className="p-6 flex items-center justify-between">
        <div className="flex items-center gap-2.5 text-xs text-[var(--text-secondary)]">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          <span>Signed in as {user?.email}</span>
        </div>
        <button
          onClick={logout}
          className="px-4 py-2 rounded-lg border border-rose-500/30 text-rose-300 hover:bg-rose-500/10 text-xs font-medium"
        >
          Sign Out
        </button>
      </Card>
    </div>
  );
}
