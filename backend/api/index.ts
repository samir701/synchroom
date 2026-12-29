import { app } from '../src/app';
import { disconnectDatabase } from '../src/config/database';

// Gracefully release Prisma connections when Vercel scales down a warm isolate.
process.once('SIGTERM', () => {
  void disconnectDatabase().catch(() => {
    // Non-fatal during isolate teardown
  });
});

// Export the Express app directly as a Vercel Function (Node.js runtime).
// Intentionally avoids importing src/server.ts so no httpServer.listen()
// or background event-loop interval is started.
export default app;
