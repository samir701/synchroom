import { describe, it, expect } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createApp } from '../src/app';
import { notFoundHandler } from '../src/middleware/notFound.middleware';
import { errorHandler } from '../src/middleware/error.middleware';
import { AppError } from '../src/utils/appError';

describe('SyncRoom Backend — Phase 01', () => {
  const app = createApp();

  it('GET /api/health returns HTTP 200 with expected payload', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      message: 'SyncRoom API is running',
      environment: expect.any(String),
    });
  });

  it('returns HTTP 404 JSON response for invalid routes', async () => {
    const res = await request(app).get('/api/non-existent-route');

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({
      success: false,
      statusCode: 404,
      message: expect.stringContaining('Route not found'),
    });
  });

  it('handles operational AppError centrally', async () => {
    const testApp = express();
    testApp.get('/boom', () => {
      throw new AppError('Centralized error test', 418);
    });
    testApp.use(notFoundHandler);
    testApp.use(errorHandler);

    const res = await request(testApp).get('/boom');

    expect(res.status).toBe(418);
    expect(res.body).toEqual({
      success: false,
      message: 'Centralized error test',
      statusCode: 418,
    });
  });

  it('handles unexpected errors centrally with HTTP 500', async () => {
    const testApp = express();
    testApp.get('/unexpected', () => {
      throw new Error('Unexpected failure');
    });
    testApp.use(notFoundHandler);
    testApp.use(errorHandler);

    const res = await request(testApp).get('/unexpected');

    expect(res.status).toBe(500);
    expect(res.body).toMatchObject({
      success: false,
      statusCode: 500,
    });
  });
});
