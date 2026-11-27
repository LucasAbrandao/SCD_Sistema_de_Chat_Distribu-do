import type { CreateConversation, Message, MessageAck } from '@scd/contracts';
import type { Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@scd/contracts';
import type { ChatServer, ChatSocket } from '../services/chat/src/transport/socket-types.js';

const validPrivate: CreateConversation = { type: 'private', participantIds: [] };
const validGroup: CreateConversation = { type: 'group', participantIds: [], name: 'grupo' };
// @ts-expect-error Groups require a name.
const missingName: CreateConversation = { type: 'group', participantIds: [] };
// @ts-expect-error Private conversations cannot include a name.
const privateName: CreateConversation = { type: 'private', participantIds: [], name: 'x' };
const badMessage: Message = {
  id: 'x',
  conversationId: 'x',
  senderId: 'x',
  clientMessageId: 'x',
  content: 'x',
  // @ts-expect-error Position is serialized as a string.
  position: 1,
  createdAt: 'x',
};
declare const io: ChatServer;
declare const socket: ChatSocket;
declare const client: Socket<ServerToClientEvents, ClientToServerEvents>;
client.emit('message:send', { conversationId: 'x', clientMessageId: 'x', content: 'x' }, () => {});
// @ts-expect-error Message input requires content.
client.emit('message:send', { conversationId: 'x', clientMessageId: 'x' }, () => {});
client.emit(
  'message:send',
  { conversationId: 'x', clientMessageId: 'x', content: 'x' },
  // @ts-expect-error Ack result is not a string.
  (value: string) => {
    void value;
  },
);
io.emit('auth:expired');
// @ts-expect-error Unknown event.
io.emit('unknown');
// @ts-expect-error Event payload must be a Message.
io.emit('message:new', { id: 'x' });
socket.on('message:send', (_input, ack) => {
  const ok: MessageAck = { ok: false, error: { code: 'CONFLICT', message: 'x', requestId: 'x' } };
  ack(ok);
  // @ts-expect-error Ack requires the message on success.
  ack({ ok: true });
});
// @ts-expect-error Identity must contain the token claims.
socket.data.identity = { sub: 'x' };
void [validPrivate, validGroup, missingName, privateName, badMessage];
