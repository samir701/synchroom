import { Request, Response } from 'express';
import { env } from '../config/env';
import { HealthCheckResponse } from '../types/api.types';

export function getHealth(_req: Request, res: Response<HealthCheckResponse>): void {
  res.status(200).json({
    success: true,
    message: 'SyncRoom API is running',
    environment: env.NODE_ENV,
  });
}
