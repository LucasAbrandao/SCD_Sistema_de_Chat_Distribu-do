import { newCorrelation, report, type Sink } from '../diagnostics.js';
import type { ApiError } from '@scd/contracts';
import express from 'express';
import { hostname } from 'node:os';
import { isUtf8 } from 'node:buffer';
import { classify, status } from './errors.js';
import { protectHttp, type VerifyIdentity } from './identity.js';
import { checkExpiry, ApplicationError, invalid } from '../application/errors.js';
import { creation, pagination, uuid } from '../application/validation.js';
import type { Conversations } from '../application/conversations.js';

export function createChatApp(
  verify: VerifyIdentity,
  ready: () => Promise<void>,
  conversations?: Conversations,
  authUrl = '',
  diagnostics?: () => { instance: string; current: number; accepted: number },
  sink?: Sink,
) {
  const app = express();
  app.use((req, res, next) => {
    res.locals.requestId = newCorrelation();
    res.locals.operation =
      req.path === '/api/chat/conversations'
        ? req.method === 'POST'
          ? 'create-conversation'
          : 'list-conversations'
        : /^\/api\/chat\/conversations\/[^/]+\/messages$/.test(req.path)
          ? 'history'
          : 'http';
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
      report('health', 'DEPENDENCY_UNAVAILABLE', res.locals.requestId, sink);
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
  app.use('/api/chat', protectHttp(verify, sink));
  app.post('/api/chat/conversations', json, async (req, res, next) => {
    try {
      const exp = res.locals.identity.exp as number;
      pagination(req.originalUrl, 'conversations');
      if (req.originalUrl.includes('?')) throw invalid();
      const input = creation(req.body, res.locals.identity.sub);
      if (!conversations) throw new ApplicationError('NOT_IMPLEMENTED');
      const result = await conversations.createResolved(input, exp, res.locals.token, authUrl);
      res.status(result.created ? 201 : 200).json(result.conversation);
    } catch (error) {
      next(error);
    }
  });
  app.get('/api/chat/conversations', async (req, res, next) => {
    try {
      if (!conversations) throw new ApplicationError('NOT_IMPLEMENTED');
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
      if (!conversations) throw new ApplicationError('NOT_IMPLEMENTED');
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
  app.use('/api/chat', (_req, res) => {
    report(res.locals.operation, 'NOT_IMPLEMENTED', res.locals.requestId, sink);
    return res.status(501).json({
      error: {
        code: 'NOT_IMPLEMENTED',
        message: 'Recurso indisponível neste marco.',
        requestId: res.locals.requestId,
      },
    } satisfies ApiError);
  });
  app.use((_req, res) => {
    report(res.locals.operation, 'NOT_FOUND', res.locals.requestId, sink);
    return res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'Recurso indisponível neste marco.',
        requestId: res.locals.requestId,
      },
    } satisfies ApiError);
  });
  const errors: express.ErrorRequestHandler = (error, _req, res, _next) => {
    if (res.locals.identity && Date.now() >= res.locals.identity.exp * 1000)
      error = new ApplicationError('UNAUTHENTICATED', 'Autenticação necessária.');
    const malformed =
      error instanceof URIError ||
      [
        'entity.parse.failed',
        'entity.verify.failed',
        'entity.too.large',
        'encoding.unsupported',
        'charset.unsupported',
      ].includes(error?.type);
    const projected =
      malformed && !(error instanceof ApplicationError)
        ? new ApplicationError('VALIDATION_ERROR')
        : classify(error);
    report(res.locals.operation, projected.code, res.locals.requestId, sink);
    res.status(status(projected.code)).json({
      error: {
        code: projected.code,
        message:
          error instanceof ApplicationError
            ? error.message
            : 'Não foi possível concluir a operação.',
        requestId: res.locals.requestId,
      },
    } satisfies ApiError);
  };
  app.use(errors);
  return app;
}
