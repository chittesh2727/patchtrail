import http from 'http';
import axios from 'axios';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { connectDatabase, disconnectDatabase } from '../config/database';

let server: http.Server;
let baseUrl = '';

describe('PatchTrail End-to-End REST API', () => {
  beforeAll(async () => {
    await connectDatabase({ forceInMemory: true });
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}/api`;
        }
        resolve();
      });
    });
  }, 120000);

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    await disconnectDatabase();
  });

  it('supports health check, auth register/login, encrypted GitHub PAT, demo repo AST analysis, PR impact, AI explain, checklist, and PDF export', async () => {
    // 1. Health check
    const healthRes = await axios.get(`${baseUrl}/health`);
    expect(healthRes.status).toBe(200);
    expect(healthRes.data.status).toBe('ok');
    expect(healthRes.data.databaseConnected).toBe(true);
    expect(healthRes.data.aiProvider).toBe('rule-based');

    // 1b. CORS preflight / headers check for local dev origins
    const corsRes = await axios.options(`${baseUrl}/auth/register`, {
      headers: {
        Origin: 'http://127.0.0.1:5173',
        'Access-Control-Request-Method': 'POST',
      },
    });
    expect(corsRes.headers['access-control-allow-origin']).toBe('http://127.0.0.1:5173');

    // 1c. Invalid input returns descriptive 400 validation error
    try {
      await axios.post(`${baseUrl}/auth/register`, {
        name: 'A',
        email: 'not-an-email',
        password: '123',
      });
      throw new Error('Expected 400 validation error');
    } catch (err) {
      if (!axios.isAxiosError(err) || err.response?.status !== 400) throw err;
      expect(err.response.data.code).toBe('VALIDATION_ERROR');
      expect(err.response.data.error).toContain('Full name must be at least 2 characters');
    }

    // 2. Register, duplicate email check, & Login
    const uniqueEmail = `tester-${Date.now()}@patchtrail.dev`;
    const regRes = await axios.post(`${baseUrl}/auth/register`, {
      name: 'Senior Reviewer',
      email: uniqueEmail,
      password: 'Password123!',
    });
    expect(regRes.status).toBe(201);
    expect(regRes.data.token).toBeTruthy();

    try {
      await axios.post(`${baseUrl}/auth/register`, {
        name: 'Duplicate User',
        email: uniqueEmail,
        password: 'Password123!',
      });
      throw new Error('Expected 409 duplicate email error');
    } catch (err) {
      if (!axios.isAxiosError(err) || err.response?.status !== 409) throw err;
      expect(err.response.data.code).toBe('EMAIL_EXISTS');
      expect(err.response.data.error).toContain('already exists');
    }

    const loginRes = await axios.post(`${baseUrl}/auth/login`, {
      email: uniqueEmail,
      password: 'Password123!',
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.data.token).toBeTruthy();

    const token = loginRes.data.token as string;
    const authHeaders = { Authorization: `Bearer ${token}` };

    const meRes = await axios.get(`${baseUrl}/auth/me`, { headers: authHeaders });
    expect(meRes.status).toBe(200);
    expect(meRes.data.user.email).toBe(regRes.data.user.email);

    // 3. Save & remove encrypted GitHub PAT (never returns plaintext, normalizes Bearer prefix)
    const unverifiedEmpty = await axios.get(`${baseUrl}/auth/github-token/verify`, {
      headers: authHeaders,
    });
    expect(unverifiedEmpty.status).toBe(200);
    expect(unverifiedEmpty.data.configured).toBe(false);
    expect(unverifiedEmpty.data.valid).toBe(false);

    const patRes = await axios.put(
      `${baseUrl}/auth/github-token`,
      { token: 'Bearer ghp_test_secret_token_value', githubUsername: 'octocat' },
      { headers: authHeaders }
    );
    expect(patRes.status).toBe(200);
    expect(patRes.data.user.hasPersonalGithubToken).toBe(true);
    expect(JSON.stringify(patRes.data)).not.toContain('ghp_test_secret_token_value');

    await axios.put(`${baseUrl}/auth/github-token`, { token: '' }, { headers: authHeaders });

    // 4. Demo repository AST analysis & PR #42 passport
    const demoRes = await axios.post(`${baseUrl}/repositories/demo`, {}, { headers: authHeaders });
    expect(demoRes.status).toBe(201);
    const { repository, analysisId, reportId } = demoRes.data;
    expect(repository.isDemo).toBe(true);
    expect(repository.scannedFileCount).toBeGreaterThanOrEqual(10);
    expect(repository.edgeCount).toBeGreaterThanOrEqual(10);

    // 5. File explorer & dependency graph
    const filesRes = await axios.get(`${baseUrl}/repositories/${repository._id}/files`, {
      headers: authHeaders,
    });
    expect(filesRes.data.parsedFiles.length).toBe(repository.scannedFileCount);

    const fileDetailRes = await axios.get(`${baseUrl}/repositories/${repository._id}/file`, {
      headers: authHeaders,
      params: { path: 'src/services/authService.ts' },
    });
    expect(fileDetailRes.data.file.exports).toContain('verifySessionToken');

    const graphRes = await axios.get(`${baseUrl}/repositories/${repository._id}/graph`, {
      headers: authHeaders,
    });
    expect(graphRes.data.nodes.length).toBe(repository.scannedFileCount);
    expect(graphRes.data.edges.length).toBeGreaterThan(0);

    // 6. Analysis impact & dependencies
    const impactRes = await axios.get(`${baseUrl}/analysis/${analysisId}/impact`, {
      headers: authHeaders,
    });
    expect(impactRes.data.affectedFiles.length).toBeGreaterThanOrEqual(3);
    expect(impactRes.data.riskFactors.find((f: { name: string }) => f.name === 'Test Coverage')?.status).toBe(
      'unknown'
    );

    // 7. Analyze PR #39 on demo repo
    const pr39Res = await axios.post(
      `${baseUrl}/repositories/${repository._id}/pulls/39/analyze`,
      {},
      { headers: authHeaders }
    );
    expect(pr39Res.status).toBe(201);
    expect(pr39Res.data.analysis.pullRequestNumber).toBe(39);

    // 8. AI explain & recommendations (rule-based mode)
    const aiRes = await axios.post(
      `${baseUrl}/ai/explain`,
      { analysisId },
      { headers: authHeaders }
    );
    expect(aiRes.data.aiMode).toBe('rule-based');
    expect(aiRes.data.aiExplanation).toContain('Rule-Based Explanation Mode');

    // 9. Report detail, checklist toggle, & PDF export
    const repRes = await axios.get(`${baseUrl}/reports/${reportId}`, { headers: authHeaders });
    expect(repRes.data.report._id).toBe(reportId);
    const firstItem = repRes.data.report.testChecklist[0];
    const patchRes = await axios.patch(
      `${baseUrl}/reports/${reportId}/checklist`,
      { itemId: firstItem.id, checked: true },
      { headers: authHeaders }
    );
    expect(patchRes.data.report.testChecklist[0].checked).toBe(true);

    const pdfRes = await axios.get(`${baseUrl}/reports/${reportId}/pdf`, {
      headers: authHeaders,
      responseType: 'arraybuffer',
    });
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    const pdfPrefix = Buffer.from(pdfRes.data).subarray(0, 5).toString('ascii');
    expect(pdfPrefix).toBe('%PDF-');
  }, 120000);
});
