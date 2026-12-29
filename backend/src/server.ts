import http from 'http';
import { monitorEventLoopDelay } from 'perf_hooks';
import { app } from './app';
import { env } from './config/env';
import { connectDatabase, disconnectDatabase } from './config/database';

const httpServer = http.createServer(app);
httpServer.requestTimeout = 30_000;
httpServer.headersTimeout = 35_000;
httpServer.keepAliveTimeout = 65_000;

let isShuttingDown = false;
const eventLoopDelay = monitorEventLoopDelay({ resolution: 20 });
eventLoopDelay.enable();
const metricsTimer = setInterval(() => {
  if (env.NODE_ENV !== 'test') {
    console.info(
      JSON.stringify({
        type: 'runtime.event_loop',
        timestamp: new Date().toISOString(),
        meanDelayMs: Number((eventLoopDelay.mean / 1e6).toFixed(2)),
        maxDelayMs: Number((eventLoopDelay.max / 1e6).toFixed(2)),
      }),
    );
  }
  eventLoopDelay.reset();
}, 60_000);
metricsTimer.unref();

async function shutdown(signal: string, exitCode = 0): Promise<void> {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  console.log(`[server] Received ${signal}. Starting graceful shutdown...`);

  await new Promise<void>((resolve) => {
    httpServer.close(() => {
      resolve();
    });
  });

  clearInterval(metricsTimer);
  eventLoopDelay.disable();
  await disconnectDatabase();
  console.log('[server] Graceful shutdown complete.');
  process.exit(exitCode);
}

async function start(): Promise<void> {
  try {
    await connectDatabase();
  } catch (error) {
    console.warn(
      '[database] Could not connect to PostgreSQL on startup:',
      error instanceof Error ? error.message : error,
    );
  }

  httpServer.listen(env.PORT, env.HOST, () => {
    console.log(
      `[server] SyncRoom API listening on http://${env.HOST}:${env.PORT} (${env.NODE_ENV})`,
    );
  });
}

process.on('SIGINT', () => {
  void shutdown('SIGINT', 0);
});

process.on('SIGTERM', () => {
  void shutdown('SIGTERM', 0);
});

process.on('unhandledRejection', (reason) => {
  console.error(
    JSON.stringify({
      type: 'runtime.unhandled_rejection',
      timestamp: new Date().toISOString(),
      error: reason instanceof Error ? reason.name : 'UnknownRejection',
    }),
  );
});

process.on('uncaughtException', (error) => {
  console.error(
    JSON.stringify({
      type: 'runtime.uncaught_exception',
      timestamp: new Date().toISOString(),
      errorName: error.name,
    }),
  );
  void shutdown('uncaughtException', 1);
});

void start();
