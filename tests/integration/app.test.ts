import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createApp } from '../../src/app.js';
import { errorHandler } from '../../src/middlewares/error-handler.js';
import { validateRequest } from '../../src/middlewares/validate-request.js';
import { serve } from '../helpers.js';

describe('app', () => {
  const server = serve(createApp());

  it('reports health in the standard envelope', async () => {
    const res = await request(await server).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, data: { status: 'ok' } });
  });

  it('is not healthy without the database', async () => {
    vi.stubEnv('DATABASE_URL', 'postgresql://lawfirmos_app:secret@127.0.0.1:1/nothing');
    vi.resetModules();
    const { createApp: createBrokenApp } = await import('../../src/app.js');
    vi.unstubAllEnvs();
    const res = await request(createBrokenApp()).get('/api/v1/health');
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('DATABASE_UNAVAILABLE');
    expect(res.text).not.toContain('127.0.0.1');
  });

  it('returns a structured 404 whose request id matches the header', async () => {
    const res = await request(await server).get('/api/v1/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('ROUTE_NOT_FOUND');
    expect(res.body.error.requestId).toBe(res.headers['x-request-id']);
  });

  it('rejects malformed JSON with 400', async () => {
    const res = await request(await server)
      .post('/api/v1/health')
      .set('Content-Type', 'application/json')
      .send('{bad');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });

  it('rejects oversized JSON with 413', async () => {
    const res = await request(await server).post('/api/v1/health').send({ text: 'x'.repeat(200_000) });
    expect(res.status).toBe(413);
  });

  it('allows only configured CORS origins', async () => {
    const allowed = await request(await server).get('/api/v1/health').set('Origin', 'http://localhost:3000');
    const denied = await request(await server).get('/api/v1/health').set('Origin', 'https://evil.test');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('sets security headers and hides the framework', async () => {
    const res = await request(await server).get('/api/v1/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('limits each signed-in browser on its own, because many people share one address', async () => {
    const limited = await serve(createApp());
    const send = (cookie: string) => request(limited).get('/api/v1/health').set('Cookie', `lfos_session=${cookie}`);
    const codes = await Promise.all(Array.from({ length: 601 }, () => send('first')));
    expect(codes.filter((res) => res.status === 429)).toHaveLength(1);
    expect((await send('second')).status).toBe(200);
  });

  it('stops one address that invents a new cookie for every request', async () => {
    const limited = await serve(createApp());
    const send = (i: number) => request(limited).get('/api/v1/health').set('Cookie', `lfos_session=${i}`);
    for (let batch = 0; batch < 50; batch += 1) {
      await Promise.all(Array.from({ length: 100 }, (_, i) => send(batch * 100 + i)));
    }
    expect((await send(5001)).body.error.code).toBe('RATE_LIMITED');
  });
});

describe('middlewares', () => {
  const app = express();
  app.use(express.json());
  app.post(
    '/clients/:id',
    validateRequest({
      params: z.object({ id: z.coerce.number().int() }),
      body: z.strictObject({ name: z.string().trim().min(1) }),
    }),
    (_req, res) => {
      res.json(res.locals.validated);
    },
  );
  app.get('/boom', () => {
    throw new Error('secret database detail');
  });
  app.use(errorHandler);

  it('passes parsed values to the controller', async () => {
    const res = await request(app).post('/clients/7').send({ name: '  Rahman ' });
    expect(res.body).toEqual({ params: { id: 7 }, body: { name: 'Rahman' } });
  });

  it('reports every invalid field at once', async () => {
    const res = await request(app).post('/clients/abc').send({ name: '' });
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d: { path: string }) => d.path)).toEqual([
      'body.name',
      'params.id',
    ]);
  });

  it('rejects unknown fields, blocking mass assignment', async () => {
    const res = await request(app).post('/clients/7').send({ name: 'A', role: 'SUPER_ADMIN' });
    expect(res.status).toBe(400);
  });

  it('never leaks internal error details', async () => {
    const res = await request(app).get('/boom');
    expect(res.status).toBe(500);
    expect(res.text).not.toContain('secret database detail');
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
  });
});
