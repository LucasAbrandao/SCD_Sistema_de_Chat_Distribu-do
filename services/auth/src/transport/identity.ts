import type express from 'express';
import type { Authentication } from '../application/authentication.js';
import { AuthenticationError } from '../application/errors.js';
export function protectHttp(authentication: Authentication): express.RequestHandler {
  return async (req, res, next) => {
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
}
