import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User } from '../models/User';
import { AppError } from '../middleware/errorHandler';
import { AuthRequest, requireAuth, signAuthToken } from '../middleware/auth';
import { encryptSecret } from '../utils/crypto';
import { env } from '../config/env';
import { verifyGitHubToken } from '../services/githubService';
import { normalizeGithubToken, resolveTokenInfo } from '../utils/userToken';

const router = Router();

const registerSchema = z.object({
  name: z
    .string({ required_error: 'Full name is required' })
    .trim()
    .min(2, 'Full name must be at least 2 characters')
    .max(100, 'Full name must be under 100 characters'),
  email: z
    .string({ required_error: 'Email address is required' })
    .trim()
    .email('Please enter a valid email address'),
  password: z
    .string({ required_error: 'Password is required' })
    .min(6, 'Password must be at least 6 characters')
    .max(128, 'Password must be under 128 characters'),
});

const loginSchema = z.object({
  email: z
    .string({ required_error: 'Email address is required' })
    .trim()
    .email('Please enter a valid email address'),
  password: z
    .string({ required_error: 'Password is required' })
    .min(1, 'Password is required'),
});

const profileSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  theme: z.enum(['dark', 'light']).optional(),
});

const githubTokenSchema = z.object({
  token: z.string().trim(),
  githubUsername: z.string().trim().max(80).optional(),
  verify: z.boolean().optional(),
});

function formatUserResponse(user: {
  _id: unknown;
  name: string;
  email: string;
  githubUsername?: string;
  encryptedGithubToken?: string;
  preferences?: { theme?: string };
  createdAt: Date;
}) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    githubUsername: user.githubUsername || null,
    hasPersonalGithubToken: Boolean(user.encryptedGithubToken),
    hasServerGithubToken: Boolean(env.githubToken),
    preferences: {
      theme: user.preferences?.theme || 'dark',
    },
    createdAt: user.createdAt,
  };
}

router.post('/register', async (req, res, next) => {
  try {
    const parsed = registerSchema.parse(req.body);
    const existing = await User.findOne({ email: parsed.email.toLowerCase() });
    if (existing) {
      throw new AppError(
        'An account with this email already exists. Please sign in instead.',
        409,
        'EMAIL_EXISTS'
      );
    }

    const passwordHash = await bcrypt.hash(parsed.password, 10);
    const user = await User.create({
      name: parsed.name.trim(),
      email: parsed.email.toLowerCase(),
      passwordHash,
      preferences: { theme: 'dark' },
    });

    const token = signAuthToken(String(user._id), user.email);
    res.status(201).json({
      token,
      user: formatUserResponse(user),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const parsed = loginSchema.parse(req.body);
    const user = await User.findOne({ email: parsed.email.toLowerCase() }).select(
      '+passwordHash +encryptedGithubToken'
    );
    if (!user) {
      throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
    }

    const valid = await bcrypt.compare(parsed.password, user.passwordHash);
    if (!valid) {
      throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
    }

    const token = signAuthToken(String(user._id), user.email);
    res.json({
      token,
      user: formatUserResponse(user),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/demo', async (_req, res, next) => {
  try {
    const demoEmail = 'demo@patchtrail.dev';
    let user = await User.findOne({ email: demoEmail }).select('+encryptedGithubToken');
    if (!user) {
      const passwordHash = await bcrypt.hash('DemoSession!2026', 10);
      user = await User.create({
        name: 'Demo Developer',
        email: demoEmail,
        passwordHash,
        preferences: { theme: 'dark' },
      });
    }
    const token = signAuthToken(String(user._id), user.email);
    res.json({
      token,
      user: formatUserResponse(user),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, async (req: AuthRequest, res, next) => {
  try {
    const user = await User.findById(req.userId).select('+encryptedGithubToken');
    if (!user) {
      throw new AppError('User account not found', 404, 'USER_NOT_FOUND');
    }
    res.json({ user: formatUserResponse(user) });
  } catch (err) {
    next(err);
  }
});

router.put('/profile', requireAuth, async (req: AuthRequest, res, next) => {
  try {
    const parsed = profileSchema.parse(req.body);
    const user = await User.findById(req.userId).select('+encryptedGithubToken');
    if (!user) {
      throw new AppError('User not found', 404, 'USER_NOT_FOUND');
    }

    if (parsed.name) user.name = parsed.name.trim();
    if (parsed.theme) user.preferences = { theme: parsed.theme };
    await user.save();

    res.json({ user: formatUserResponse(user) });
  } catch (err) {
    next(err);
  }
});

router.put('/github-token', requireAuth, async (req: AuthRequest, res, next) => {
  try {
    const parsed = githubTokenSchema.parse(req.body);
    const user = await User.findById(req.userId).select('+encryptedGithubToken');
    if (!user) {
      throw new AppError('User not found', 404, 'USER_NOT_FOUND');
    }

    const normalizedToken = normalizeGithubToken(parsed.token);
    let verification;

    if (!normalizedToken) {
      user.encryptedGithubToken = undefined;
      user.githubUsername = undefined;
    } else {
      if (parsed.verify) {
        verification = await verifyGitHubToken(normalizedToken);
        if (!verification.valid) {
          throw new AppError(
            verification.message,
            verification.status === 401 ? 401 : 400,
            'GITHUB_TOKEN_INVALID'
          );
        }
      }

      user.encryptedGithubToken = encryptSecret(normalizedToken);
      if (parsed.githubUsername) {
        user.githubUsername = parsed.githubUsername;
      } else if (verification?.login) {
        user.githubUsername = verification.login;
      }
    }
    await user.save();

    res.json({
      message: normalizedToken
        ? verification?.login
          ? `GitHub token verified (@${verification.login}) and encrypted securely`
          : 'GitHub token encrypted and saved securely'
        : 'Personal GitHub token removed',
      user: formatUserResponse(user),
      ...(verification ? { verification: { configured: true, source: 'personal', ...verification } } : {}),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/github-token/verify', requireAuth, async (req: AuthRequest, res, next) => {
  try {
    const repoUrl = typeof req.query.repoUrl === 'string' ? req.query.repoUrl.trim() : undefined;
    const tokenInfo = await resolveTokenInfo(req.userId!);

    if (tokenInfo.decryptionFailed && !tokenInfo.token) {
      res.json({
        configured: true,
        source: 'personal',
        valid: false,
        status: 500,
        message:
          'Stored personal GitHub token could not be decrypted. Please re-enter and save your token.',
      });
      return;
    }

    if (!tokenInfo.token) {
      res.json({
        configured: false,
        source: 'none',
        valid: false,
        status: null,
        message: 'No GitHub token configured (using unauthenticated 60 req/hr public API).',
      });
      return;
    }

    const verification = await verifyGitHubToken(tokenInfo.token, repoUrl);
    res.json({
      configured: true,
      source: tokenInfo.source,
      ...verification,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
