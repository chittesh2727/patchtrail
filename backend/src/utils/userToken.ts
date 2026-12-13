import { User } from '../models/User';
import { decryptSecret } from './crypto';
import { env } from '../config/env';

export interface ResolvedTokenInfo {
  token?: string;
  source: 'personal' | 'server' | 'none';
  decryptionFailed?: boolean;
}

export function normalizeGithubToken(rawToken?: string): string {
  if (!rawToken) return '';
  let normalized = rawToken.trim();
  if (
    (normalized.startsWith('"') && normalized.endsWith('"')) ||
    (normalized.startsWith("'") && normalized.endsWith("'"))
  ) {
    normalized = normalized.slice(1, -1).trim();
  }
  normalized = normalized.replace(/^(?:bearer|token)\s+/i, '').trim();
  return normalized;
}

export async function resolveTokenInfo(userId: string): Promise<ResolvedTokenInfo> {
  const user = await User.findById(userId).select('+encryptedGithubToken');
  if (user?.encryptedGithubToken) {
    try {
      const decrypted = normalizeGithubToken(decryptSecret(user.encryptedGithubToken));
      if (decrypted) {
        return { token: decrypted, source: 'personal' };
      }
    } catch {
      console.warn(
        `[GitHubToken] Failed to decrypt stored personal token for user ${userId}; falling back to server config if set.`
      );
      const serverToken = normalizeGithubToken(env.githubToken);
      return {
        token: serverToken || undefined,
        source: serverToken ? 'server' : 'none',
        decryptionFailed: true,
      };
    }
  }

  const serverToken = normalizeGithubToken(env.githubToken);
  return {
    token: serverToken || undefined,
    source: serverToken ? 'server' : 'none',
  };
}

export async function resolveEffectiveGithubToken(userId: string): Promise<string | undefined> {
  const info = await resolveTokenInfo(userId);
  return info.token;
}
