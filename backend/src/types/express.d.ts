import type { VerifiedSupabaseIdentity } from './auth.types';

declare global {
  namespace Express {
    interface Request {
      auth?: VerifiedSupabaseIdentity;
      requestId?: string;
      startedAt?: number;
    }
  }
}

export {};


