import axios, { AxiosError, AxiosInstance } from 'axios';
import { env } from '../config/env';
import { AppError } from '../middleware/errorHandler';
import { IModifiedFile } from '../models/Analysis';
import { normalizeGithubToken } from '../utils/userToken';

export interface ParsedGitHubRepoRef {
  owner: string;
  name: string;
  fullName: string;
  githubUrl: string;
}

export interface GitHubRepoMetadata {
  owner: string;
  name: string;
  fullName: string;
  githubUrl: string;
  defaultBranch: string;
  primaryLanguage: string;
  description: string;
  stars: number;
  isPrivate: boolean;
}

export interface GitHubTreeEntry {
  path: string;
  mode: string;
  type: 'blob' | 'tree';
  sha: string;
  size?: number;
}

export interface GitHubPullSummary {
  number: number;
  title: string;
  state: string;
  author: string;
  headRef: string;
  baseRef: string;
  headSha: string;
  updatedAt: string;
  htmlUrl: string;
}

export interface GitHubPullDetail {
  number: number;
  title: string;
  headRef: string;
  baseRef: string;
  headSha: string;
  files: IModifiedFile[];
}

const VALID_SEGMENT = /^[A-Za-z0-9_.-]+$/;

export function parseGitHubUrl(input: string): ParsedGitHubRepoRef {
  const trimmed = input.trim();
  let owner = '';
  let name = '';

  if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(trimmed)) {
    [owner, name] = trimmed.split('/');
  } else {
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      throw new AppError(
        'Invalid GitHub repository URL. Use format https://github.com/owner/repo',
        400,
        'INVALID_GITHUB_URL'
      );
    }

    if (parsed.hostname !== 'github.com' && parsed.hostname !== 'www.github.com') {
      throw new AppError(
        'Only github.com repository URLs are supported',
        400,
        'UNSUPPORTED_HOST'
      );
    }

    const segments = parsed.pathname.replace(/^\/+|\/+$/g, '').split('/');
    if (segments.length < 2) {
      throw new AppError(
        'GitHub URL must include both owner and repository name',
        400,
        'INVALID_GITHUB_URL'
      );
    }
    owner = segments[0];
    name = segments[1].replace(/\.git$/i, '');
  }

  if (!VALID_SEGMENT.test(owner) || !VALID_SEGMENT.test(name) || owner === '..' || name === '..') {
    throw new AppError('Invalid repository owner or name', 400, 'INVALID_GITHUB_URL');
  }

  return {
    owner,
    name,
    fullName: `${owner}/${name}`,
    githubUrl: `https://github.com/${owner}/${name}`,
  };
}

function createGitHubClient(token?: string): AxiosInstance {
  const authToken = normalizeGithubToken(token) || normalizeGithubToken(env.githubToken);
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'PatchTrail-Analyzer/1.0',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  return axios.create({
    baseURL: 'https://api.github.com',
    timeout: env.requestTimeoutMs,
    headers,
  });
}

function logSafeGitHubError(
  context: string,
  status: number | undefined,
  msg: string,
  headers?: Record<string, unknown>
): void {
  const requestId = headers?.['x-github-request-id'];
  const rateRemaining = headers?.['x-ratelimit-remaining'];
  console.error(
    `[GitHubAPI] Failed (${context}): status=${status ?? 'network'} message="${msg}" requestId=${String(
      requestId || 'none'
    )} rateRemaining=${String(rateRemaining ?? 'n/a')}`
  );
}

function mapGitHubError(err: unknown, context: string): never {
  if (axios.isAxiosError(err)) {
    const axiosErr = err as AxiosError<{ message?: string }>;
    const status = axiosErr.response?.status;
    const msg = axiosErr.response?.data?.message || axiosErr.message;
    const headers = axiosErr.response?.headers as Record<string, unknown> | undefined;

    logSafeGitHubError(context, status, msg, headers);

    if (status === 404) {
      throw new AppError(
        `GitHub resource not found (${context}). Ensure the repository is public or a valid token with repository access is configured.`,
        404,
        'GITHUB_NOT_FOUND'
      );
    }
    if (status === 401) {
      throw new AppError(
        `GitHub authentication failed (${msg}). Your token may be expired, revoked, or invalid — update and verify it in Settings.`,
        401,
        'GITHUB_UNAUTHORIZED'
      );
    }
    if (status === 403 || status === 429) {
      const rateRemaining = headers?.['x-ratelimit-remaining'];
      const isRateLimit =
        status === 429 || rateRemaining === '0' || /rate limit/i.test(msg);
      if (isRateLimit) {
        const resetHeader = headers?.['x-ratelimit-reset'];
        const resetNote = resetHeader
          ? ` Rate limit resets at ${new Date(Number(resetHeader) * 1000).toLocaleTimeString()}.`
          : '';
        throw new AppError(
          `GitHub API rate limit exceeded (${msg}).${resetNote} Configure a valid GitHub token for 5,000 req/hr.`,
          429,
          'GITHUB_RATE_LIMIT'
        );
      }
      throw new AppError(
        `GitHub token lacks permission for ${context} (${msg}). Ensure the token has repository access (Contents & Metadata read permissions).`,
        403,
        'GITHUB_FORBIDDEN'
      );
    }
    if (axiosErr.code === 'ECONNABORTED') {
      throw new AppError(`GitHub request timed out (${context})`, 504, 'GITHUB_TIMEOUT');
    }
    throw new AppError(`GitHub API error (${context}): ${msg}`, status || 502, 'GITHUB_API_ERROR');
  }
  throw err;
}

export interface GitHubTokenVerificationResult {
  valid: boolean;
  status: number | null;
  login?: string;
  name?: string;
  scopes?: string | null;
  rateLimitRemaining?: number | null;
  rateLimitLimit?: number | null;
  message: string;
  repoAccess?: {
    fullName: string;
    accessible: boolean;
    status: number | null;
    private?: boolean;
    message: string;
  };
}

export async function verifyGitHubToken(
  token: string,
  repoUrl?: string
): Promise<GitHubTokenVerificationResult> {
  const normalized = normalizeGithubToken(token);
  if (!normalized) {
    return {
      valid: false,
      status: null,
      message: 'No GitHub token provided.',
    };
  }

  let parsedRepo: ParsedGitHubRepoRef | undefined;
  if (repoUrl && repoUrl.trim()) {
    parsedRepo = parseGitHubUrl(repoUrl);
  }

  const client = createGitHubClient(normalized);
  let userResult: GitHubTokenVerificationResult;

  try {
    const userRes = await client.get<{ login?: string; name?: string; message?: string }>('/user', {
      validateStatus: () => true,
    });
    const rateRemaining = userRes.headers['x-ratelimit-remaining'];
    const rateLimit = userRes.headers['x-ratelimit-limit'];
    const scopes = userRes.headers['x-oauth-scopes'];

    if (userRes.status === 200) {
      userResult = {
        valid: true,
        status: 200,
        login: userRes.data?.login,
        name: userRes.data?.name,
        scopes: typeof scopes === 'string' ? scopes : null,
        rateLimitRemaining: rateRemaining !== undefined ? Number(rateRemaining) : null,
        rateLimitLimit: rateLimit !== undefined ? Number(rateLimit) : null,
        message: `Authenticated as @${userRes.data?.login || 'github-user'}`,
      };
    } else {
      const msg = userRes.data?.message || `HTTP ${userRes.status}`;
      logSafeGitHubError('GET /user', userRes.status, msg, userRes.headers as Record<string, unknown>);
      userResult = {
        valid: false,
        status: userRes.status,
        rateLimitRemaining: rateRemaining !== undefined ? Number(rateRemaining) : null,
        rateLimitLimit: rateLimit !== undefined ? Number(rateLimit) : null,
        message:
          userRes.status === 401
            ? `GitHub rejected the token (HTTP 401: ${msg}). It may be expired, revoked, or invalid.`
            : `GitHub token verification failed (HTTP ${userRes.status}: ${msg}).`,
      };
      return userResult;
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network error';
    logSafeGitHubError('GET /user', undefined, msg);
    return {
      valid: false,
      status: null,
      message: `Unable to reach GitHub API: ${msg}`,
    };
  }

  if (parsedRepo) {
    try {
      const repoRes = await client.get<{
        full_name?: string;
        private?: boolean;
        message?: string;
      }>(`/repos/${parsedRepo.owner}/${parsedRepo.name}`, {
        validateStatus: () => true,
      });

      if (repoRes.status === 200) {
        userResult.repoAccess = {
          fullName: repoRes.data?.full_name || parsedRepo.fullName,
          accessible: true,
          status: 200,
          private: Boolean(repoRes.data?.private),
          message: `Repository ${repoRes.data?.full_name || parsedRepo.fullName} is accessible.`,
        };
      } else {
        const msg = repoRes.data?.message || `HTTP ${repoRes.status}`;
        logSafeGitHubError(
          `GET /repos/${parsedRepo.fullName}`,
          repoRes.status,
          msg,
          repoRes.headers as Record<string, unknown>
        );
        userResult.repoAccess = {
          fullName: parsedRepo.fullName,
          accessible: false,
          status: repoRes.status,
          message:
            repoRes.status === 404
              ? `Repository not found or token lacks access to ${parsedRepo.fullName} (HTTP 404).`
              : repoRes.status === 403
              ? `Token lacks permission for ${parsedRepo.fullName} (HTTP 403: ${msg}).`
              : `Repository check failed (HTTP ${repoRes.status}: ${msg}).`,
        };
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network error';
      logSafeGitHubError(`GET /repos/${parsedRepo.fullName}`, undefined, msg);
      userResult.repoAccess = {
        fullName: parsedRepo.fullName,
        accessible: false,
        status: null,
        message: `Repository check failed: ${msg}`,
      };
    }
  }

  return userResult;
}

export async function fetchRepoMetadata(
  owner: string,
  name: string,
  token?: string
): Promise<GitHubRepoMetadata> {
  const client = createGitHubClient(token);
  try {
    const { data } = await client.get(`/repos/${owner}/${name}`);
    return {
      owner: data.owner?.login || owner,
      name: data.name || name,
      fullName: data.full_name || `${owner}/${name}`,
      githubUrl: data.html_url || `https://github.com/${owner}/${name}`,
      defaultBranch: data.default_branch || 'main',
      primaryLanguage: data.language || 'Unknown',
      description: data.description || '',
      stars: Number(data.stargazers_count || 0),
      isPrivate: Boolean(data.private),
    };
  } catch (err) {
    mapGitHubError(err, `${owner}/${name}`);
  }
}

export async function fetchRepoBranches(
  owner: string,
  name: string,
  token?: string
): Promise<string[]> {
  const client = createGitHubClient(token);
  try {
    const { data } = await client.get(`/repos/${owner}/${name}/branches`, {
      params: { per_page: 50 },
    });
    return Array.isArray(data) ? data.map((b: { name: string }) => b.name) : [];
  } catch (err) {
    mapGitHubError(err, `branches for ${owner}/${name}`);
  }
}

export async function fetchRepoTree(
  owner: string,
  name: string,
  branch: string,
  token?: string
): Promise<{ entries: GitHubTreeEntry[]; truncated: boolean }> {
  const client = createGitHubClient(token);
  try {
    const { data } = await client.get(
      `/repos/${owner}/${name}/git/trees/${encodeURIComponent(branch)}`,
      { params: { recursive: '1' } }
    );
    return {
      entries: Array.isArray(data.tree) ? data.tree : [],
      truncated: Boolean(data.truncated),
    };
  } catch (err) {
    mapGitHubError(err, `tree for ${owner}/${name}@${branch}`);
  }
}

export async function fetchBlobContent(
  owner: string,
  name: string,
  sha: string,
  token?: string
): Promise<string> {
  const client = createGitHubClient(token);
  try {
    const { data } = await client.get(`/repos/${owner}/${name}/git/blobs/${sha}`);
    if (data.encoding === 'base64' && typeof data.content === 'string') {
      return Buffer.from(data.content.replace(/\n/g, ''), 'base64').toString('utf8');
    }
    return typeof data.content === 'string' ? data.content : '';
  } catch (err) {
    mapGitHubError(err, `blob ${sha}`);
  }
}

export async function fetchRepoPulls(
  owner: string,
  name: string,
  token?: string
): Promise<GitHubPullSummary[]> {
  const client = createGitHubClient(token);
  try {
    const { data } = await client.get(`/repos/${owner}/${name}/pulls`, {
      params: { state: 'all', sort: 'updated', direction: 'desc', per_page: 25 },
    });
    if (!Array.isArray(data)) return [];
    return data.map((pr: Record<string, unknown>) => {
      const user = (pr.user || {}) as Record<string, unknown>;
      const head = (pr.head || {}) as Record<string, unknown>;
      const base = (pr.base || {}) as Record<string, unknown>;
      return {
        number: Number(pr.number),
        title: String(pr.title || ''),
        state: String(pr.state || 'open'),
        author: String(user.login || 'unknown'),
        headRef: String(head.ref || ''),
        baseRef: String(base.ref || ''),
        headSha: String(head.sha || ''),
        updatedAt: String(pr.updated_at || ''),
        htmlUrl: String(pr.html_url || ''),
      };
    });
  } catch (err) {
    mapGitHubError(err, `pulls for ${owner}/${name}`);
  }
}

function normalizeModifiedStatus(status: string): IModifiedFile['status'] {
  if (status === 'added' || status === 'deleted' || status === 'renamed') return status;
  return 'modified';
}

export async function fetchPullRequestDetail(
  owner: string,
  name: string,
  prNumber: number,
  token?: string
): Promise<GitHubPullDetail> {
  const client = createGitHubClient(token);
  try {
    const [prRes, filesRes] = await Promise.all([
      client.get(`/repos/${owner}/${name}/pulls/${prNumber}`),
      client.get(`/repos/${owner}/${name}/pulls/${prNumber}/files`, {
        params: { per_page: 100 },
      }),
    ]);

    const prData = prRes.data;
    const files: IModifiedFile[] = Array.isArray(filesRes.data)
      ? filesRes.data.map((f: Record<string, unknown>) => ({
          path: String(f.filename || ''),
          status: normalizeModifiedStatus(String(f.status || 'modified')),
          additions: Number(f.additions || 0),
          deletions: Number(f.deletions || 0),
          changes: Number(f.changes || 0),
          previousPath: f.previous_filename ? String(f.previous_filename) : undefined,
        }))
      : [];

    return {
      number: Number(prData.number),
      title: String(prData.title || `PR #${prNumber}`),
      headRef: String(prData.head?.ref || ''),
      baseRef: String(prData.base?.ref || ''),
      headSha: String(prData.head?.sha || 'HEAD'),
      files,
    };
  } catch (err) {
    mapGitHubError(err, `PR #${prNumber} in ${owner}/${name}`);
  }
}

export async function fetchBranchComparison(
  owner: string,
  name: string,
  base: string,
  head: string,
  token?: string
): Promise<{ commitSha: string; files: IModifiedFile[] }> {
  const client = createGitHubClient(token);
  try {
    const { data } = await client.get(
      `/repos/${owner}/${name}/compare/${encodeURIComponent(base)}...${encodeURIComponent(head)}`
    );
    const commits = Array.isArray(data.commits) ? data.commits : [];
    const latestSha =
      commits.length > 0
        ? String(commits[commits.length - 1].sha || head)
        : String(data.base_commit?.sha || head);

    const files: IModifiedFile[] = Array.isArray(data.files)
      ? data.files.map((f: Record<string, unknown>) => ({
          path: String(f.filename || ''),
          status: normalizeModifiedStatus(String(f.status || 'modified')),
          additions: Number(f.additions || 0),
          deletions: Number(f.deletions || 0),
          changes: Number(f.changes || 0),
          previousPath: f.previous_filename ? String(f.previous_filename) : undefined,
        }))
      : [];

    return { commitSha: latestSha, files };
  } catch (err) {
    mapGitHubError(err, `compare ${base}...${head} in ${owner}/${name}`);
  }
}
