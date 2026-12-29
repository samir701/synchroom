import http from 'http';
import { createApp } from '../src/app';

async function runBenchmark() {
  const app = createApp();
  const server = http.createServer(app);

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Could not bind benchmark server');
  }

  const url = `http://127.0.0.1:${address.port}/api/health`;
  const total = 200;
  const concurrency = 20;
  const latencies: number[] = [];
  let errors = 0;
  let nextIndex = 0;

  const startAll = performance.now();

  async function worker() {
    while (true) {
      const idx = nextIndex;
      nextIndex += 1;
      if (idx >= total) break;

      const t0 = performance.now();
      try {
        const res = await fetch(url);
        if (res.status !== 200) errors += 1;
        await res.text();
      } catch {
        errors += 1;
      }
      latencies.push(performance.now() - t0);
    }
  }

  await Promise.all(Array.from({ length: concurrency }, worker));
  const elapsedMs = performance.now() - startAll;

  latencies.sort((a, b) => a - b);
  const percentile = (q: number) =>
    latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * q))] ?? 0;

  const report = {
    endpoint: 'GET /api/health',
    totalRequests: total,
    concurrency,
    errors,
    errorRatePercent: Number(((errors / total) * 100).toFixed(2)),
    rps: Number((total / (elapsedMs / 1000)).toFixed(1)),
    avgMs: Number((latencies.reduce((a, b) => a + b, 0) / latencies.length).toFixed(2)),
    p50Ms: Number(percentile(0.5).toFixed(2)),
    p95Ms: Number(percentile(0.95).toFixed(2)),
    p99Ms: Number(percentile(0.99).toFixed(2)),
    rssMb: Number((process.memoryUsage().rss / 1024 / 1024).toFixed(1)),
  };

  console.log(JSON.stringify(report, null, 2));
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

void runBenchmark();
