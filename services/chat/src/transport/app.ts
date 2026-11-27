import type { ApiError } from '@scd/contracts';
import express from 'express';
import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { isUtf8 } from 'node:buffer';
import { protectHttp, type VerifyIdentity } from './identity.js';
import {
  checkExpiry,
  creation,
  HttpError,
  invalid,
  pagination,
  uuid,
} from '../domain/conversations.js';
import { resolveUsers } from '../integration/auth-users.js';
import type { Conversations } from '../persistence/conversations.js';

export function createChatApp(
  verify: VerifyIdentity,
  ready: () => Promise<void>,
  conversations?: Conversations,
  authUrl = '',
  diagnostics?: () => { instance: string; current: number; accepted: number },
) {
  const app = express();
  app.use((_req, res, next) => {
    res.set('X-SCD-Instance', hostname());
    next();
  });
  app.get('/diagnostics/sockets', (_req, res) =>
    diagnostics ? res.json(diagnostics()) : res.sendStatus(404),
  );
  app.get('/health/live', (_req, res) =>
    res.json({ status: 'ok', service: 'chat', instance: hostname() }),
  );
  app.get(['/health/ready', '/api/chat/health'], async (_req, res) => {
    try {
      await ready();
      res.json({ status: 'ok', service: 'chat', instance: hostname() });
    } catch {
      res.status(503).json({ status: 'unavailable', service: 'chat' });
    }
  });
  const json = express.json({
    limit: '16kb',
    strict: true,
    verify: (_req, _res, buffer, encoding) => {
      if (encoding !== 'utf-8' || !isUtf8(buffer)) throw invalid();
    },
  });
  app.use('/api/chat', protectHttp(verify));
  app.post('/api/chat/conversations', json, async (req, res, next) => {
    try {
      const exp = res.locals.identity.exp as number;
      pagination(req.originalUrl, 'conversations');
      if (req.originalUrl.includes('?')) throw invalid();
      const input = creation(req.body, res.locals.identity.sub);
      if (!conversations) throw new HttpError(501, 'NOT_IMPLEMENTED');
      let found: boolean;
      try {
        found = await resolveUsers(authUrl, res.locals.token, input.ids);
      } finally {
        checkExpiry(exp);
      }
      if (!found) throw invalid();
      const result = await conversations.create(input, exp);
      res.status(result.created ? 201 : 200).json(result.conversation);
    } catch (error) {
      next(error);
    }
  });
  app.get('/api/chat/conversations', async (req, res, next) => {
    try {
      if (!conversations) throw new HttpError(501, 'NOT_IMPLEMENTED');
      const page = pagination(req.originalUrl, 'conversations');
      const result = await conversations.list(
        res.locals.identity.sub,
        page.limit,
        page.after,
        res.locals.identity.exp,
      );
      checkExpiry(res.locals.identity.exp);
      res.json(result);
    } catch (error) {
      next(error);
    }
  });
  app.get('/api/chat/conversations/:id/messages', async (req, res, next) => {
    try {
      if (!conversations) throw new HttpError(501, 'NOT_IMPLEMENTED');
      const id = uuid(req.params.id);
      const page = pagination(req.originalUrl, 'messages');
      const result = await conversations.messages(
        res.locals.identity.sub,
        id,
        page.limit,
        page.after!,
        res.locals.identity.exp,
      );
      checkExpiry(res.locals.identity.exp);
      res.json(result);
    } catch (error) {
      next(error);
    }
  });
  app.use('/api/chat', (_req, res) =>
    res.status(501).json({
      error: {
        code: 'NOT_IMPLEMENTED',
        message: 'Recurso indisponível neste marco.',
        requestId: randomUUID(),
      },
    } satisfies ApiError),
  );
  app.use((_req, res) =>
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'Recurso indisponível neste marco.',
        requestId: randomUUID(),
      },
    } satisfies ApiError),
  );
  const errors: express.ErrorRequestHandler = (error, _req, res, _next) => {
    if (res.locals.identity && Date.now() >= res.locals.identity.exp * 1000)
      error = new HttpError(401, 'UNAUTHENTICATED', 'Autenticação necessária.');
    const malformed =
      error instanceof URIError ||
      [
        'entity.parse.failed',
        'entity.verify.failed',
        'entity.too.large',
        'encoding.unsupported',
        'charset.unsupported',
      ].includes(error?.type);
    const dependency =
      /^(08|53|57)/.test(String(error?.code)) ||
      error?.code === '55P03' ||
      ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN'].includes(error?.code) ||
      /timeout|connection terminated/i.test(String(error?.message));
    const status =
      error instanceof HttpError ? error.status : malformed ? 400 : dependency ? 503 : 500;
    const code =
      error instanceof HttpError
        ? error.code
        : malformed
          ? 'VALIDATION_ERROR'
          : dependency
            ? 'DEPENDENCY_UNAVAILABLE'
            : 'INTERNAL_ERROR';
    res.status(status).json({
      error: {
        code,
        message:
          error instanceof HttpError ? error.message : 'Não foi possível concluir a operação.',
        requestId: randomUUID(),
      },
    } satisfies ApiError);
  };
  app.use(errors);
  return app;
}
