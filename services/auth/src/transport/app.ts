import { protectHttp } from './identity.js';
import { newCorrelation, report, type Sink } from '../diagnostics.js';
import type { ApiError } from '@scd/contracts';
import express from 'express';
import type pg from 'pg';
import { hostname } from 'node:os';
import { isUtf8 } from 'node:buffer';
import { register } from '../application/registration.js';
import { RegistrationError, AuthenticationError } from '../application/errors.js';
import { type Authentication } from '../application/authentication.js';
import { parseUserSearch, parseUserIds } from '../application/validation.js';
import { UserRepository } from '../persistence/users.js';
export function createApp(
  pool: pg.Pool,
  registrationEnabled = false,
  authentication: Authentication,
  sink?: Sink,
) {
  const app = express();
  app.use((req, res, next) => {
    res.locals.requestId = newCorrelation();
    res.locals.operation =
      req.method === 'POST' && req.path === '/api/auth/register'
        ? 'register'
        : req.method === 'POST' && req.path === '/api/auth/login'
          ? 'login'
          : req.path === '/api/auth/users'
            ? 'users'
            : req.path === '/internal/users/resolve'
              ? 'resolve'
              : 'http';
    res.set('X-SCD-Instance', hostname());
    next();
  });
  app.get('/health/live', (_req, res) =>
    res.json({ status: 'ok', service: 'auth', instance: hostname() }),
  );
  app.get(['/health/ready', '/api/auth/health'], async (_req, res) => {
    try {
      await pool.query('SELECT 1');
      res.json({ status: 'ok', service: 'auth', instance: hostname() });
    } catch {
      report('health', 'DEPENDENCY_UNAVAILABLE', res.locals.requestId, sink);
      res.status(503).json({ status: 'unavailable', service: 'auth' });
    }
  });
  const json = express.json({
    limit: '16kb',
    strict: true,
    // Check original bytes before body-parser can replace invalid sequences in a password.
    verify: (_req, _res, buffer, encoding) => {
      if (encoding !== 'utf-8' || !isUtf8(buffer)) throw new Error('JSON deve usar UTF-8 válido.');
    },
  });
  const users = new UserRepository(pool);
  app.post('/api/auth/register', json, async (req, res, next) => {
    try {
      res.status(201).json(await register(req.body, registrationEnabled, users));
    } catch (error) {
      next(error);
    }
  });
  app.post('/api/auth/login', json, async (req, res, next) => {
    try {
      res.set('Cache-Control', 'no-store').json(await authentication.login(req.body, users));
    } catch (error) {
      next(error);
    }
  });
  const protectedRoute = protectHttp(authentication);
  app.get('/api/auth/users', protectedRoute, async (req, res, next) => {
    try {
      res.json(await users.search(parseUserSearch(req.originalUrl)));
    } catch (error) {
      next(error);
    }
  });
  app.post('/internal/users/resolve', protectedRoute, json, async (req, res, next) => {
    try {
      res.json(await users.resolve(parseUserIds(req.body)));
    } catch (error) {
      next(error);
    }
  });
  app.use((req, res) => {
    report(
      res.locals.operation,
      req.path.startsWith('/api/auth/') || req.path === '/internal/users/resolve'
        ? 'NOT_IMPLEMENTED'
        : 'NOT_FOUND',
      res.locals.requestId,
      sink,
    );
    return res
      .status(
        req.path.startsWith('/api/auth/') || req.path === '/internal/users/resolve' ? 501 : 404,
      )
      .json({
        error: {
          code:
            req.path.startsWith('/api/auth/') || req.path === '/internal/users/resolve'
              ? 'NOT_IMPLEMENTED'
              : 'NOT_FOUND',
          message: 'Recurso indisponível neste marco.',
          requestId: res.locals.requestId,
        },
      } satisfies ApiError);
  });
  const errors: express.ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof RegistrationError || error instanceof AuthenticationError) {
      report(res.locals.operation, error.code, res.locals.requestId, sink);
      res
        .status(
          error instanceof AuthenticationError
            ? 401
            : error.code === 'FORBIDDEN'
              ? 403
              : error.code === 'CONFLICT'
                ? 409
                : 400,
        )
        .json({
          error: { code: error.code, message: error.message, requestId: res.locals.requestId },
        } satisfies ApiError);
      return;
    }
    const malformed = [
      'entity.parse.failed',
      'entity.verify.failed',
      'entity.too.large',
      'encoding.unsupported',
      'charset.unsupported',
    ].includes(error?.type);
    const dependency =
      /^(08|53|57)/.test(String(error?.code)) ||
      ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN'].includes(error?.code) ||
      /timeout/i.test(String(error?.message));
    report(
      res.locals.operation,
      malformed ? 'VALIDATION_ERROR' : dependency ? 'DEPENDENCY_UNAVAILABLE' : 'INTERNAL_ERROR',
      res.locals.requestId,
      sink,
    );
    res.status(malformed ? 400 : dependency ? 503 : 500).json({
      error: {
        code: malformed
          ? 'VALIDATION_ERROR'
          : dependency
            ? 'DEPENDENCY_UNAVAILABLE'
            : 'INTERNAL_ERROR',
        message: malformed
          ? 'Corpo JSON inválido ou excede 16 KiB.'
          : 'Não foi possível concluir a operação.',
        requestId: res.locals.requestId,
      },
    } satisfies ApiError);
  };
  app.use(errors);
  return app;
}
