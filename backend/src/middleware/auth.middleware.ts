import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { getSupabaseAuthClient } from '../config/supabase';
import { env } from '../config/env';
import { AppError } from '../utils/appError';
import type { VerifiedSupabaseIdentity } from '../types/auth.types';

const BEARER_PREFIX = 'Bearer ';
const TOKEN_CACHE_TTL_MS = 30_000;
const MAX_TOKEN_CACHE_ENTRIES = 10_000;
const tokenCache = new Map<string, { identity: VerifiedSupabaseIdentity; expiresAt: number }>();
const pendingVerifications = new Map<string, Promise<VerifiedSupabaseIdentity>>();
let cacheLookups = 0;

function getTokenCacheKey(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function decodeJwt(token: string): { header: Record<string, unknown>; claims: Record<string, unknown>; signingInput: string; signature: Buffer } {
  const segments = token.split('.');
  if (segments.length !== 3 || segments.some((segment) => segment.length === 0)) {
    throw new AppError('Invalid authentication token format.', 401);
  }
  try {
    return {
      header: JSON.parse(Buffer.from(segments[0]!, 'base64url').toString('utf8')) as Record<string, unknown>,
      claims: JSON.parse(Buffer.from(segments[1]!, 'base64url').toString('utf8')) as Record<string, unknown>,
      signingInput: `${segments[0]}.${segments[1]}`,
      signature: Buffer.from(segments[2]!, 'base64url'),
    };
  } catch {
    throw new AppError('Invalid authentication token format.', 401);
  }
}

export function validateJwtFormat(token: string): void {
  decodeJwt(token);
}

function getJwtExpMs(token: string): number | null {
  const claims = decodeJwt(token).claims;
  return typeof claims.exp === 'number' ? claims.exp * 1000 : null;
}

function extractBearerToken(authorizationHeader: string | undefined): string | null {
  if (!authorizationHeader) return null;
  if (!authorizationHeader.startsWith(BEARER_PREFIX)) {
    throw new AppError('Malformed authorization header. Expected Bearer token.', 401);
  }
  const token = authorizationHeader.slice(BEARER_PREFIX.length).trim();
  if (!token) throw new AppError('Malformed authorization header. Bearer token is empty.', 401);
  validateJwtFormat(token);
  return token;
}

function identityFromClaims(claims: Record<string, unknown>): VerifiedSupabaseIdentity {
  const expectedIssuer = `${env.SUPABASE_URL?.replace(/\/$/, '')}/auth/v1`;
  const audience = claims.aud;
  const hasAuthenticatedAudience = audience === 'authenticated' || (Array.isArray(audience) && audience.includes('authenticated'));
  if (typeof claims.sub !== 'string' || !claims.sub || typeof claims.email !== 'string' || !claims.email || !hasAuthenticatedAudience) {
    throw new AppError('Invalid or unauthorized authentication token.', 401);
  }
  if (typeof claims.iss === 'string' && env.SUPABASE_URL && claims.iss.replace(/\/$/, '') !== expectedIssuer) {
    throw new AppError('Invalid or unauthorized authentication token.', 401);
  }
  return {
    supabaseId: claims.sub,
    email: claims.email,
    emailVerified: claims.email_verified === true || typeof claims.email_confirmed_at === 'string',
    userMetadata: claims.user_metadata && typeof claims.user_metadata === 'object'
      ? claims.user_metadata as Record<string, unknown>
      : {},
  };
}

function identityFromSupabaseUser(user: { id: string; email?: string; email_confirmed_at?: string | null; user_metadata?: Record<string, unknown> }): VerifiedSupabaseIdentity {
  if (!user.email) throw new AppError('Authenticated account is missing an email address.', 401);
  return {
    supabaseId: user.id,
    email: user.email,
    emailVerified: Boolean(user.email_confirmed_at),
    userMetadata: user.user_metadata ?? {},
  };
}
function verifyLegacyHs256(token: string): VerifiedSupabaseIdentity | null {
  if (!env.SUPABASE_JWT_SECRET) return null;
  const decoded = decodeJwt(token);
  if (decoded.header.alg !== 'HS256') return null;
  const expected = crypto.createHmac('sha256', env.SUPABASE_JWT_SECRET).update(decoded.signingInput).digest();
  if (expected.length !== decoded.signature.length || !crypto.timingSafeEqual(expected, decoded.signature)) {
    throw new AppError('Invalid or unauthorized authentication token.', 401);
  }
  if (typeof decoded.claims.exp !== 'number' || decoded.claims.exp <= Math.floor(Date.now() / 1000)) {
    throw new AppError('Authentication token has expired.', 401);
  }
  return identityFromClaims(decoded.claims);
}

function classifySupabaseAuthError(error: unknown): never {
  const authError = error as { message?: string; status?: number; code?: string; name?: string };
  const message = authError?.message?.toLowerCase() ?? '';
  const name = authError?.name?.toLowerCase() ?? '';
  if (message.includes('expired') || message.includes('exp claim')) {
    throw new AppError('Authentication token has expired.', 401);
  }
  if (
    authError?.status === 401 ||
    name.includes('invalidjwt') ||
    name.includes('invalid jwt') ||
    message.includes('invalid') ||
    message.includes('unauthorized') ||
    message.includes('missing sub claim')
  ) {
    throw new AppError('Invalid or unauthorized authentication token.', 401);
  }
  throw new AppError('Authentication service is temporarily unavailable.', 503);
}

async function verifyTokenUncached(token: string): Promise<VerifiedSupabaseIdentity> {
  const localIdentity = verifyLegacyHs256(token);
  if (localIdentity) return localIdentity;

  const supabase = getSupabaseAuthClient();
  const startedAt = performance.now();
  try {
    if (decodeJwt(token).header.alg === 'HS256' && !env.SUPABASE_JWT_SECRET) {
      const { data, error } = await supabase.auth.getUser(token);
      if (error || !data.user) classifySupabaseAuthError(error);
      const identity = identityFromSupabaseUser(data.user);
      if (env.NODE_ENV !== 'test') console.info(JSON.stringify({ type: 'auth.verify', mode: 'supabase-user', durationMs: Math.round(performance.now() - startedAt), result: 'accepted' }));
      return identity;
    }
    const { data, error } = await supabase.auth.getClaims(token);
    if (error || !data?.claims) classifySupabaseAuthError(error);
    const identity = identityFromClaims(data.claims as unknown as Record<string, unknown>);
    if (env.NODE_ENV !== 'test') {
      console.info(JSON.stringify({ type: 'auth.verify', mode: 'supabase-claims', durationMs: Math.round(performance.now() - startedAt), result: 'accepted' }));
    }
    return identity;
  } catch (error) {
    if (error instanceof AppError) throw error;
    classifySupabaseAuthError(error);
  }
}

export async function verifyTokenWithSupabase(token: string): Promise<VerifiedSupabaseIdentity> {
  const now = Date.now();
  const decodedExpMs = getJwtExpMs(token);
  if (decodedExpMs !== null && decodedExpMs <= now) {
    throw new AppError('Authentication token has expired.', 401);
  }
  const cacheEnabled = env.NODE_ENV !== 'test';
  const cacheKey = getTokenCacheKey(token);
  const cached = cacheEnabled ? tokenCache.get(cacheKey) : undefined;
  if (cached && cached.expiresAt > now) return cached.identity;
  if (cached) tokenCache.delete(cacheKey);

  const pending = pendingVerifications.get(cacheKey);
  if (pending) return pending;

  const verification = verifyTokenUncached(token).then((identity) => {
    const jwtExpMs = getJwtExpMs(token);
    const expiresAt = Math.min(Date.now() + TOKEN_CACHE_TTL_MS, jwtExpMs ?? Date.now() + TOKEN_CACHE_TTL_MS);
    if (cacheEnabled && expiresAt > Date.now()) {
      if (tokenCache.size >= MAX_TOKEN_CACHE_ENTRIES) {
        for (const [key, value] of tokenCache) {
          if (value.expiresAt <= Date.now() || tokenCache.size >= MAX_TOKEN_CACHE_ENTRIES * 0.9) tokenCache.delete(key);
          if (tokenCache.size < MAX_TOKEN_CACHE_ENTRIES * 0.8) break;
        }
      }
      tokenCache.set(cacheKey, { identity, expiresAt });
    }
    return identity;
  }).finally(() => {
    pendingVerifications.delete(cacheKey);
  });

  pendingVerifications.set(cacheKey, verification);
  cacheLookups += 1;
  if (cacheLookups % 100 === 0) {
    for (const [key, value] of tokenCache) if (value.expiresAt <= now) tokenCache.delete(key);
  }
  return verification;
}

export async function authenticateUser(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) throw new AppError('Authentication token is required.', 401);
    req.auth = await verifyTokenWithSupabase(token);
    next();
  } catch (error) {
    next(error);
  }
}

export async function optionalAuthenticateUser(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) { next(); return; }
    req.auth = await verifyTokenWithSupabase(token);
    next();
  } catch (error) {
    next(error);
  }
}




