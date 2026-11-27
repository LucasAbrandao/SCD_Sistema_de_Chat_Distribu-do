import { randomUUID } from 'node:crypto';
import type { ChatServer, ChatSocket } from './socket-types.js';
import type { Identity } from '@scd/security';
import { checkExpiry, HttpError } from '../domain/conversations.js';
import { messageInput } from '../domain/messages.js';
import type { Conversations } from '../persistence/conversations.js';

export function installMessages(io: ChatServer, socket: ChatSocket, conversations: Conversations) {
  socket.on(
    'message:send',
    async (payload: unknown, ack: (result: import('@scd/contracts').MessageAck) => void) => {
      if (typeof ack !== 'function') return;
      const identity: Identity = socket.data.identity;
      try {
        const input = messageInput(payload);
        checkExpiry(identity.exp);
        const result = await conversations.send(identity.sub, input, identity.exp);
        checkExpiry(identity.exp);
        // Broadcast is best effort after commit; remote adapters do not participate in ack.
        try {
          io.to(result.participants.map((id) => `user:${id}`)).emit('message:new', result.message);
        } catch {
          /* history and retry recover publication failure */
        }
        checkExpiry(identity.exp);
        if (socket.connected) ack({ ok: true, message: result.message });
      } catch (error) {
        if (!socket.connected || Date.now() >= identity.exp * 1000) return;
        const details = error as { code?: string; message?: string } | null;
        const dependency =
          /^(08|53|57)/.test(String(details?.code)) ||
          ['55P03', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN'].includes(
            details?.code ?? '',
          ) ||
          /timeout|connection terminated/i.test(String(details?.message));
        const e =
          error instanceof HttpError
            ? error
            : new HttpError(
                dependency ? 503 : 500,
                dependency ? 'DEPENDENCY_UNAVAILABLE' : 'INTERNAL_ERROR',
              );
        ack({ ok: false, error: { code: e.code, message: e.message, requestId: randomUUID() } });
      }
    },
  );
}
