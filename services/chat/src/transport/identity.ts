import type express from 'express';
import type { ChatServer } from './socket-types.js';
import { randomUUID } from 'node:crypto';
import { createTokenVerifier, type Identity } from '@scd/security';
import type { KeyObject } from 'node:crypto';
import type { Conversations } from '../persistence/conversations.js';
import { installMessages } from './messages.js';

const message = 'Autenticação necessária.';
const unauthenticated = (): import('@scd/contracts').ApiError['error'] => ({
  code: 'UNAUTHENTICATED',
  message,
  requestId: randomUUID(),
});
const expired = (identity: Identity) => Date.now() >= identity.exp * 1000;

export function createIdentityVerifier(publicKey: KeyObject) {
  if (
    publicKey.type !== 'public' ||
    publicKey.asymmetricKeyType !== 'rsa' ||
    (publicKey.asymmetricKeyDetails?.modulusLength ?? 0) < 2048
  )
    throw new Error('Chat exige chave pública RSA de ao menos 2048 bits.');
  return createTokenVerifier(publicKey);
}
export type VerifyIdentity = ReturnType<typeof createIdentityVerifier>;

// Future business handlers obtain identity from res.locals, never the request body.
export function protectHttp(verify: VerifyIdentity): express.RequestHandler {
  return async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    try {
      const count = req.rawHeaders.filter(
        (value, index) => index % 2 === 0 && value.toLowerCase() === 'authorization',
      ).length;
      const match = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(
        req.headers.authorization ?? '',
      );
      if (count !== 1 || !match) throw new Error();
      const identity = await verify(match[1]);
      if (expired(identity)) throw new Error();
      res.locals.identity = identity;
      res.locals.token = match[1];
      next();
    } catch {
      res.status(401).json({ error: unauthenticated() });
    }
  };
}

export function installSocketIdentity(
  io: ChatServer,
  verify: VerifyIdentity,
  conversations: Conversations,
  onAccepted: () => void = () => {},
) {
  io.use(async (socket, next) => {
    try {
      const token: unknown = socket.handshake.auth?.token;
      if (typeof token !== 'string' || !token) throw new Error();
      const identity = await verify(token);
      if (expired(identity)) throw new Error();
      socket.data.identity = identity;
      next();
    } catch {
      next(Object.assign(new Error(message), { data: unauthenticated() }));
    }
  });
  io.on('connection', (socket) => {
    const identity: Identity = socket.data.identity;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const expire = () => {
      socket.emit('auth:expired');
      socket.disconnect(true);
    };
    socket.once('disconnect', () => clearTimeout(timer));
    // Verification is asynchronous: check again before room association or any event.
    if (expired(identity)) {
      expire();
      return;
    }
    onAccepted();
    timer = setTimeout(expire, identity.exp * 1000 - Date.now());
    timer.unref();
    socket.use((_packet, next) => {
      if (expired(identity)) {
        expire();
        return;
      }
      next();
    });
    void socket.join(`user:${identity.sub}`);
    installMessages(io, socket, conversations);
  });
}
