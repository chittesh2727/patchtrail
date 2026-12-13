import axios from 'axios';
import {
  Analysis,
  GithubTokenVerification,
  GraphEdgeData,
  GraphNodeData,
  ParsedFile,
  PullSummary,
  Report,
  Repository,
  SystemHealth,
  User,
} from '../types';

const BASE_URL = import.meta.env.VITE_API_URL || '/api';

export const apiClient = axios.create({
  baseURL: BASE_URL,
  timeout: 30000,
});

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem('patchtrail_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export function extractErrorMessage(err: unknown, fallback = 'Request failed'): string {
  if (axios.isAxiosError(err)) {
    if (err.code === 'ECONNABORTED') {
      return 'Request timed out waiting for the PatchTrail API server. Please try again.';
    }

    if (!err.response || err.code === 'ERR_NETWORK') {
      return `Unable to reach the PatchTrail API server (${BASE_URL}). Please ensure the backend server is running on port 5000.`;
    }

    const status = err.response.status;
    const data = err.response.data as
      | {
          error?: string;
          message?: string;
          code?: string;
          details?: Array<{ path?: string; message: string }>;
        }
      | string
      | undefined;

    if (typeof data === 'object' && data !== null) {
      if (data.code === 'VALIDATION_ERROR' && Array.isArray(data.details) && data.details.length > 0) {
        return data.details.map((d) => d.message).join('. ');
      }
      if (data.error) return data.error;
      if (data.message) return data.message;
    }

    if (status === 502 || status === 503 || status === 504) {
      return 'PatchTrail API server or database is currently unavailable. Please verify the backend and MongoDB are running.';
    }

    if (status === 500 && (!data || typeof data === 'string')) {
      return 'PatchTrail backend server could not be reached via proxy. Ensure the backend is running on port 5000.';
    }

    return err.message || fallback;
  }
  if (err instanceof Error) return err.message;
  return fallback;
}

export const systemApi = {
  health: async (): Promise<SystemHealth> => {
    const { data } = await apiClient.get<SystemHealth>('/health');
    return data;
  },
};

export const authApi = {
  register: async (payload: { name: string; email: string; password: string }) => {
    const { data } = await apiClient.post<{ token: string; user: User }>('/auth/register', payload);
    return data;
  },
  login: async (payload: { email: string; password: string }) => {
    const { data } = await apiClient.post<{ token: string; user: User }>('/auth/login', payload);
    return data;
  },
  demoLogin: async () => {
    const { data } = await apiClient.post<{ token: string; user: User }>('/auth/demo');
    return data;
  },
  me: async () => {
    const { data } = await apiClient.get<{ user: User }>('/auth/me');
    return data.user;
  },
  updateProfile: async (payload: { name?: string; theme?: 'dark' | 'light' }) => {
    const { data } = await apiClient.put<{ user: User }>('/auth/profile', payload);
    return data.user;
  },
  updateGithubToken: async (payload: {
    token: string;
    githubUsername?: string;
    verify?: boolean;
  }) => {
    const { data } = await apiClient.put<{
      message: string;
      user: User;
      verification?: GithubTokenVerification;
    }>('/auth/github-token', payload);
    return data;
  },
  verifyGithubToken: async (repoUrl?: string) => {
    const { data } = await apiClient.get<GithubTokenVerification>('/auth/github-token/verify', {
      params: repoUrl ? { repoUrl } : undefined,
    });
    return data;
  },
};

export const repoApi = {
  list: async () => {
    const { data } = await apiClient.get<{ repositories: Repository[] }>('/repositories');
    return data.repositories;
  },
  connect: async (githubUrl: string, branch?: string) => {
    const { data } = await apiClient.post<{ repository: Repository; alreadyConnected: boolean }>(
      '/repositories/connect',
      { githubUrl, branch }
    );
    return data;
  },
  createDemo: async () => {
    const { data } = await apiClient.post<{
      repository: Repository;
      analysisId: string;
      reportId: string;
    }>('/repositories/demo');
    return data;
  },
  get: async (id: string) => {
    const { data } = await apiClient.get<{ repository: Repository }>(`/repositories/${id}`);
    return data.repository;
  },
  delete: async (id: string) => {
    await apiClient.delete(`/repositories/${id}`);
  },
  analyze: async (id: string) => {
    const { data } = await apiClient.post<{ repository: Repository }>(
      `/repositories/${id}/analyze`
    );
    return data.repository;
  },
  files: async (id: string) => {
    const { data } = await apiClient.get<{
      fileTree: Repository['fileTree'];
      parsedFiles: ParsedFile[];
    }>(`/repositories/${id}/files`);
    return data;
  },
  fileDetail: async (id: string, path: string) => {
    const { data } = await apiClient.get<{ file: ParsedFile }>(`/repositories/${id}/file`, {
      params: { path },
    });
    return data.file;
  },
  graph: async (id: string) => {
    const { data } = await apiClient.get<{
      nodes: GraphNodeData[];
      edges: GraphEdgeData[];
      repository: Repository;
    }>(`/repositories/${id}/graph`);
    return data;
  },
  branches: async (id: string) => {
    const { data } = await apiClient.get<{ branches: string[] }>(`/repositories/${id}/branches`);
    return data.branches;
  },
  pulls: async (id: string) => {
    const { data } = await apiClient.get<{ pulls: PullSummary[] }>(`/repositories/${id}/pulls`);
    return data.pulls;
  },
  analyzePull: async (id: string, prNumber: number) => {
    const { data } = await apiClient.post<{ analysis: Analysis; report: Report }>(
      `/repositories/${id}/pulls/${prNumber}/analyze`
    );
    return data;
  },
  analyzeCompare: async (id: string, base: string, head: string) => {
    const { data } = await apiClient.post<{ analysis: Analysis; report: Report }>(
      `/repositories/${id}/compare/analyze`,
      { base, head }
    );
    return data;
  },
};

export const analysisApi = {
  list: async () => {
    const { data } = await apiClient.get<{ analyses: Analysis[] }>('/analysis');
    return data.analyses;
  },
  get: async (id: string) => {
    const { data } = await apiClient.get<{ analysis: Analysis }>(`/analysis/${id}`);
    return data.analysis;
  },
  report: async (id: string) => {
    const { data } = await apiClient.get<{ report: Report; analysis: Analysis }>(
      `/analysis/${id}/report`
    );
    return data;
  },
};

export const reportApi = {
  list: async () => {
    const { data } = await apiClient.get<{ reports: Report[] }>('/reports');
    return data.reports;
  },
  get: async (id: string) => {
    const { data } = await apiClient.get<{
      report: Report;
      analysis: Analysis;
      repository: Repository;
    }>(`/reports/${id}`);
    return data;
  },
  toggleChecklist: async (id: string, itemId: string, checked: boolean) => {
    const { data } = await apiClient.patch<{ report: Report }>(`/reports/${id}/checklist`, {
      itemId,
      checked,
    });
    return data.report;
  },
  downloadPdf: async (id: string, filename = 'PatchTrail-Change-Impact-Passport.pdf') => {
    const response = await apiClient.get(`/reports/${id}/pdf`, { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([response.data], { type: 'application/pdf' }));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },
};

export const aiApi = {
  explain: async (analysisId: string) => {
    const { data } = await apiClient.post<{
      summary: string;
      aiExplanation: string;
      aiMode: 'gemini' | 'openai' | 'rule-based';
    }>('/ai/explain', { analysisId });
    return data;
  },
  recommendations: async (analysisId: string) => {
    const { data } = await apiClient.post<{
      recommendations: string[];
      testChecklist: Report['testChecklist'];
      aiMode: 'gemini' | 'openai' | 'rule-based';
    }>('/ai/recommendations', { analysisId });
    return data;
  },
};
