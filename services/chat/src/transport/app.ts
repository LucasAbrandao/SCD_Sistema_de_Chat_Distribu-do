import express from 'express';
import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { protectHttp, type VerifyIdentity } from './identity.js';

export function createChatApp(verify: VerifyIdentity, ready: () => Promise<void>) {
  const app = express();
  app.get('/health/live', (_req, res) => res.json({ status: 'ok', service: 'chat', instance: hostname() }));
  app.get(['/health/ready', '/api/chat/health'], async (_req, res) => {
    try { await ready(); res.json({ status: 'ok', service: 'chat', instance: hostname() }); }
    catch { res.status(503).json({ status: 'unavailable', service: 'chat' }); }
  });
  app.use('/api/chat', protectHttp(verify), (_req, res) => res.status(501).json({ error: { code: 'NOT_IMPLEMENTED', message: 'Recurso indisponível neste marco.', requestId: randomUUID() } }));
  app.use((_req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Recurso indisponível neste marco.', requestId: randomUUID() } }));
  return app;
}
