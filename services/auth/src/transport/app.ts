import type { ApiError } from '@scd/contracts';
import express from 'express';
import type pg from 'pg';
import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { isUtf8 } from 'node:buffer';
import { register, RegistrationError } from '../domain/registration.js';
import { AuthenticationError, type Authentication } from '../domain/authentication.js';
import { parseUserSearch, parseUserIds } from '../domain/users.js';
import { UserRepository } from '../persistence/users.js';
export function createApp(
  pool: pg.Pool,
  registrationEnabled = false,
  authentication: Authentication,
) {
  const app = express();
  app.use((_req, res, next) => {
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
  const protectedRoute: express.RequestHandler = async (req, res, next) => {
    try {
      const headers = req.rawHeaders.filter(
        (_value, index) =>
          index % 2 === 0 && req.rawHeaders[index].toLowerCase() === 'authorization',
      );
      const match = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(
        req.headers.authorization ?? '',
      );
      if (headers.length !== 1 || !match || !authentication) throw new AuthenticationError();
      await authentication.verify(match[1]);
      res.set('Cache-Control', 'no-store');
      next();
    } catch {
      next(new AuthenticationError());
    }
  };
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
  app.use((req, res) =>
    res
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
          requestId: randomUUID(),
        },
      } satisfies ApiError),
  );
  const errors: express.ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof RegistrationError || error instanceof AuthenticationError) {
      res.status(error.status).json({
        error: { code: error.code, message: error.message, requestId: randomUUID() },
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
        requestId: randomUUID(),
      },
    } satisfies ApiError);
  };
  app.use(errors);
  return app;
}
