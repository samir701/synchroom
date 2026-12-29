import { PrismaClient } from '@prisma/client';
import { env } from './env';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function warnIfDirectServerlessDatabaseUrl(): void {
  if (!process.env.VERCEL || !env.DATABASE_URL) {
    return;
  }

  try {
    const parsed = new URL(env.DATABASE_URL);
    const hasPgBouncer = parsed.searchParams.get('pgbouncer') === 'true';
    if (parsed.port === '5432' || (!hasPgBouncer && parsed.hostname.includes('pooler.supabase.com'))) {
      console.warn(
        '[database] Serverless environment detected with a non-pooled or missing pgbouncer DATABASE_URL. ' +
          'Prefer Supabase Transaction Pooler (port 6543) with ?pgbouncer=true&connection_limit=1.',
      );
    }
  } catch {
    // Do not log raw connection string on parse error
  }
}

function createPrismaClient(): PrismaClient {
  warnIfDirectServerlessDatabaseUrl();
  return new PrismaClient({
    log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

// Cache on globalThis in all environments so warm serverless isolates
// and dev hot-reloads reuse a single PrismaClient pool.
globalForPrisma.prisma = prisma;

let isConnected = false;

export async function connectDatabase(): Promise<void> {
  if (env.NODE_ENV === 'test') {
    return;
  }

  if (!env.DATABASE_URL) {
    console.warn(
      '[database] DATABASE_URL is not configured. Skipping live PostgreSQL connection.',
    );
    return;
  }

  if (isConnected) {
    return;
  }

  await prisma.$connect();
  isConnected = true;
  console.log('[database] Connected to PostgreSQL via Prisma');
}

export async function disconnectDatabase(): Promise<void> {
  if (!isConnected && !globalForPrisma.prisma) {
    return;
  }

  await prisma.$disconnect();
  isConnected = false;
}
