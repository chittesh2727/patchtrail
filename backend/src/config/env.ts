import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export interface AppConfig {
  port: number;
  nodeEnv: string;
  clientUrl: string;
  mongodbUri: string;
  jwtSecret: string;
  tokenEncryptionKey: string;
  githubToken: string;
  aiProvider: 'gemini' | 'openai' | 'rule-based';
  geminiApiKey: string;
  openaiApiKey: string;
  maxFilesPerRepo: number;
  maxFileSizeBytes: number;
  requestTimeoutMs: number;
}

function resolveAiProvider(): 'gemini' | 'openai' | 'rule-based' {
  const configured = (process.env.AI_PROVIDER || '').toLowerCase();
  if (configured === 'gemini' && process.env.GEMINI_API_KEY) return 'gemini';
  if (configured === 'openai' && process.env.OPENAI_API_KEY) return 'openai';
  if (process.env.GEMINI_API_KEY && configured !== 'rule-based') return 'gemini';
  if (process.env.OPENAI_API_KEY && configured !== 'rule-based') return 'openai';
  return 'rule-based';
}

export const env: AppConfig = {
  port: Number(process.env.PORT || 5000),
  nodeEnv: process.env.NODE_ENV || 'development',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  mongodbUri: (process.env.MONGODB_URI || '').trim(),
  jwtSecret:
    process.env.JWT_SECRET ||
    'patchtrail_dev_only_secret_please_set_JWT_SECRET_in_production',
  tokenEncryptionKey:
    process.env.TOKEN_ENCRYPTION_KEY ||
    'patchtrail_dev_only_aes_key_set_TOKEN_ENCRYPTION_KEY_in_prod',
  githubToken: (process.env.GITHUB_TOKEN || '').trim(),
  aiProvider: resolveAiProvider(),
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  openaiApiKey: (process.env.OPENAI_API_KEY || '').trim(),
  maxFilesPerRepo: Math.min(Math.max(Number(process.env.MAX_FILES_PER_REPO || 250), 10), 1000),
  maxFileSizeBytes: Math.min(Math.max(Number(process.env.MAX_FILE_SIZE_BYTES || 262144), 10240), 1048576),
  requestTimeoutMs: Math.min(Math.max(Number(process.env.REQUEST_TIMEOUT_MS || 15000), 3000), 60000),
};
