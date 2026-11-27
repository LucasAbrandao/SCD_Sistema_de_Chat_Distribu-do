import express from 'express';
import type pg from 'pg';
import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { isUtf8 } from 'node:buffer';
import { register, RegistrationError } from '../domain/registration.js';
import { UserRepository } from '../persistence/users.js';
export function createApp(pool: pg.Pool, registrationEnabled = false) {
  const app = express();
  app.get('/health/live', (_req, res) => res.json({ status: 'ok', service: 'auth', instance: hostname() }));
  app.get(['/health/ready', '/api/auth/health'], async (_req, res) => {
    try { await pool.query('SELECT 1'); res.json({ status: 'ok', service: 'auth', instance: hostname() }); }
    catch { res.status(503).json({ status: 'unavailable', service: 'auth' }); }
  });
  app.post('/api/auth/register', express.json({
    limit: '16kb', strict: true,
    // Check original bytes before body-parser can replace invalid sequences in a password.
    verify: (_req, _res, buffer, encoding) => {
      if (encoding !== 'utf-8' || !isUtf8(buffer)) throw new Error('JSON deve usar UTF-8 válido.');
    }
  }), async (req, res, next) => {
    try { res.status(201).json(await register(req.body, registrationEnabled, new UserRepository(pool))); }
    catch (error) { next(error); }
  });
  app.use((req, res) => res.status(req.path.startsWith('/api/auth/') || req.path === '/internal/users/resolve' ? 501 : 404).json({ error: { code: req.path.startsWith('/api/auth/') || req.path === '/internal/users/resolve' ? 'NOT_IMPLEMENTED' : 'NOT_FOUND', message: 'Recurso indisponível neste marco.', requestId: randomUUID() } }));
  const errors: express.ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof RegistrationError) { res.status(error.status).json({ error: { code: error.code, message: error.message, requestId: randomUUID() } }); return; }
    const malformed = ['entity.parse.failed', 'entity.verify.failed', 'entity.too.large', 'encoding.unsupported', 'charset.unsupported'].includes(error?.type);
    const dependency = /^(08|53|57)/.test(String(error?.code)) || ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN'].includes(error?.code) || /timeout/i.test(String(error?.message));
    res.status(malformed ? 400 : dependency ? 503 : 500).json({ error: { code: malformed ? 'VALIDATION_ERROR' : dependency ? 'DEPENDENCY_UNAVAILABLE' : 'INTERNAL_ERROR', message: malformed ? 'Corpo JSON inválido ou excede 16 KiB.' : 'Não foi possível concluir a operação.', requestId: randomUUID() } });
  };
  app.use(errors);
  return app;
}
