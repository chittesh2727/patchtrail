# PatchTrail — AI-Powered Code Change Impact Analysis Platform

> **Know What Your Code Change Can Break.**

PatchTrail analyzes GitHub repositories, builds verified static dependency graphs, traces direct and transitive blast radii for pull requests and branch diffs, computes explainable risk scores, and generates downloadable **Change Impact Passports**.

## Architecture

- **Frontend (`frontend/`)**: React 19, TypeScript, Vite, Tailwind CSS, React Router, `@xyflow/react` (interactive dependency & impact graphs), Recharts, Lucide React, Axios.
- **Backend (`backend/`)**: Node.js, Express, TypeScript, Mongoose / MongoDB, TypeScript Compiler AST Parser (`typescript`), `pdfkit`, `bcryptjs`, `jsonwebtoken`, `helmet`, `express-rate-limit`, `zod`.
- **Code Analysis Pipeline (`backend/src/analyzer/`)**:
  - Modular `LanguageParser` interface (`TypeScriptJavaScriptParser` implemented; extensible to Python/Java).
  - Extracts ES imports, re-exports, CommonJS `require`, dynamic `import()`, exported symbols, cyclomatic complexity estimates, and test file associations.
  - Resolves relative paths, index files, extensions (`.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`), and `tsconfig.json` path aliases.
  - Distinguishes **confirmed** static dependencies from **inferred** relationships.
  - Never executes untrusted repository code.

## Environment Variables

Copy `.env.example` to `backend/.env` (and optionally `frontend/.env`):

### Backend (`backend/.env`)

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `PORT` | No | `5000` | Express server port |
| `NODE_ENV` | No | `development` | Runtime environment (`development` / `production`) |
| `CLIENT_URL` | No | `http://localhost:5173` | Allowed CORS origin for the frontend |
| `MONGODB_URI` | Recommended | *(auto in-memory fallback in dev)* | MongoDB connection URI (e.g. `mongodb://127.0.0.1:27017/patchtrail` or MongoDB Atlas URI). If omitted in development, PatchTrail starts an embedded `mongodb-memory-server` instance so Mongoose runs cleanly without a local `mongod` service. |
| `JWT_SECRET` | Yes (prod) | Dev fallback warning | Secret key used to sign JWT authentication tokens |
| `TOKEN_ENCRYPTION_KEY` | Yes (prod) | Derived dev key | 32-byte hex or passphrase used to AES-256-GCM encrypt optional user GitHub tokens in MongoDB |
| `GITHUB_TOKEN` | Optional | None | Server-level GitHub Personal Access Token (increases GitHub REST API rate limit from 60/hr to 5,000/hr and enables private repo access if scoped) |
| `AI_PROVIDER` | Optional | `rule-based` | `gemini`, `openai`, or `rule-based`. Automatically falls back to clearly labelled Rule-Based Mode if API key is missing. |
| `GEMINI_API_KEY` | Optional | None | Google Gemini API key for grounded AI explanations |
| `OPENAI_API_KEY` | Optional | None | OpenAI API key if using `AI_PROVIDER=openai` |
| `MAX_FILES_PER_REPO` | No | `250` | Maximum source files scanned per repository |
| `MAX_FILE_SIZE_BYTES` | No | `262144` | Maximum file size (256 KB) read during static analysis |

### Frontend (`frontend/.env`)

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `VITE_API_URL` | No | `/api` (proxied to `http://localhost:5000`) | Backend API base URL |

## Quick Start

```bash
# 1. Install all dependencies
npm install
npm --prefix backend install
npm --prefix frontend install

# 2. Configure environment
cp .env.example backend/.env

# 3. Run both backend and frontend in development
npm run dev
```
