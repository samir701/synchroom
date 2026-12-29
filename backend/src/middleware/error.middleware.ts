import { Request, Response, NextFunction } from 'express';
import { env } from '../config/env';
import { AppError } from '../utils/appError';
import { ApiErrorResponse } from '../types/api.types';

export function errorHandler(
  err: Error & { status?: number; type?: string },
  req: Request,
  res: Response<ApiErrorResponse>,
  _next: NextFunction,
): void {
  let statusCode = err instanceof AppError ? err.statusCode : 500;
  let isOperational = err instanceof AppError ? err.isOperational : false;
  let message = err.message || 'Internal server error';

  // Handle Express body-parser errors cleanly (malformed JSON / oversized payload)
  if (err.type === 'entity.too.large' || err.status === 413) {
    statusCode = 413;
    isOperational = true;
    message = 'Request payload exceeds the maximum allowed size.';
  } else if (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400)) {
    statusCode = 400;
    isOperational = true;
    message = 'Malformed JSON in request body.';
  }

  if (env.NODE_ENV === 'production' && !isOperational) {
    message = 'Internal server error';
  }

  if (env.NODE_ENV !== 'test') {
    console.error(JSON.stringify({
      type: 'http.error',
      timestamp: new Date().toISOString(),
      requestId: req.requestId,
      method: req.method,
      path: req.path,
      statusCode,
      errorName: err.name,
    }));
  }

  const response: ApiErrorResponse = { success: false, message, statusCode };
  if (env.NODE_ENV === 'development' && err.stack) response.stack = err.stack;
  res.status(statusCode).json(response);
}
