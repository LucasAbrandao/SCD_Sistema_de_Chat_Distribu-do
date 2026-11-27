import { newCorrelation, report, type Sink } from '../diagnostics.js';
import { withPublicationContext } from './redis-publication.js';
import type { ChatServer, ChatSocket } from './socket-types.js';
import type { Identity } from '@scd/security';
import { checkExpiry } from '../application/errors.js';
import { classify } from './errors.js';
import { messageInput } from '../application/validation.js';
import type { Conversations } from '../application/conversations.js';

export function installMessages(
  io: ChatServer,
  socket: ChatSocket,
  conversations: Conversations,
  sink?: Sink,
) {
  socket.on(
    'message:send',
    async (payload: unknown, ack: (result: import('@scd/contracts').MessageAck) => void) => {
      if (typeof ack !== 'function') return;
      const requestId = newCorrelation();
      const identity: Identity = socket.data.identity;
      try {
        const input = messageInput(payload);
        checkExpiry(identity.exp);
        const result = await conversations.send(identity.sub, input, identity.exp);
        checkExpiry(identity.exp);
        // Broadcast is best effort after commit; remote adapters do not participate in ack.
        try {
          withPublicationContext(requestId, sink, () =>
            io
              .to(result.participants.map((id) => `user:${id}`))
              .emit('message:new', result.message),
          );
        } catch {
          report('redis:publish', 'PUBLICATION_FAILED', requestId, sink);
        }
        checkExpiry(identity.exp);
        if (socket.connected) ack({ ok: true, message: result.message });
      } catch (error) {
        if (!socket.connected || Date.now() >= identity.exp * 1000) return;
        const e = classify(error);
        report('message:send', e.code, requestId, sink);
        ack({ ok: false, error: { code: e.code, message: e.message, requestId } });
      }
    },
  );
}
