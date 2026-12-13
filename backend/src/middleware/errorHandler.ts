import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { env } from '../config/env';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode = 400, code = 'BAD_REQUEST') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({
    error: 'Route not found',
    code: 'NOT_FOUND',
  });
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: err.message,
      code: err.code,
    });
    return;
  }

  if (err instanceof ZodError) {
    const details = err.errors.map((e) => ({
      path: e.path.join('.'),
      message: e.message,
    }));
    const summary = details.map((d) => d.message).join('. ');
    res.status(400).json({
      error: summary || 'Invalid input provided',
      code: 'VALIDATION_ERROR',
      details,
    });
    return;
  }

  if (err && typeof err === 'object') {
    const mongoErr = err as { code?: number; name?: string; message?: string };
    if (mongoErr.code === 11000) {
      res.status(409).json({
        error: 'An account with this email already exists. Please sign in instead.',
        code: 'EMAIL_EXISTS',
      });
      return;
    }
    if (
      mongoErr.name === 'MongoNetworkError' ||
      mongoErr.name === 'MongoServerSelectionError' ||
      mongoErr.name === 'MongooseServerSelectionError'
    ) {
      res.status(503).json({
        error: 'Database connection failed. Verify MongoDB is running or check MONGODB_URI.',
        code: 'DB_UNAVAILABLE',
      });
      return;
    }
    if (mongoErr.name === 'ValidationError') {
      res.status(400).json({
        error: mongoErr.message || 'Invalid input data',
        code: 'VALIDATION_ERROR',
      });
      return;
    }
  }

  const message = err instanceof Error ? err.message : 'Internal server error';
  if (env.nodeEnv !== 'production') {
    console.error('[ErrorHandler]', err);
  }

  res.status(500).json({
    error: env.nodeEnv === 'production' ? 'Internal server error' : message,
    code: 'INTERNAL_ERROR',
  });
}
