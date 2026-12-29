import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../api/index';

describe('Vercel Serverless Backend Entry (api/index.ts)', () => {
  it('exports a callable Express app', () => {
    expect(typeof app).toBe('function');
  });

  it('serves GET /api/health cleanly through the serverless entry', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual(
      expect.objectContaining({
        success: true,
        message: 'SyncRoom API is running',
      }),
    );
  });

  it('returns structured JSON 404 for unknown routes', async () => {
    const res = await request(app).get('/api/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body).toEqual(
      expect.objectContaining({
        success: false,
      }),
    );
  });
});
