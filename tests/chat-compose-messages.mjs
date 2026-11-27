import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { io } from 'socket.io-client';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:18086';
const users = [];
for (let i = 0; i < 2; i++) {
  const credentials = {
    username: `i2_${randomBytes(8).toString('hex')}`,
    password: randomBytes(24).toString('base64url'),
  };
  const request = async (path) =>
    fetch(base + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(credentials),
    });
  const registration = await request('/api/auth/register');
  assert.equal(registration.status, 201);
  const login = await request('/api/auth/login');
  assert.equal(login.status, 200);
  users.push(await login.json());
}
const response = await fetch(base + '/api/chat/conversations', {
  method: 'POST',
  headers: { 'content-type': 'application/json', authorization: `Bearer ${users[0].accessToken}` },
  body: JSON.stringify({ type: 'private', participantIds: users.map((u) => u.user.id) }),
});
assert.equal(response.status, 201);
const conversation = await response.json();
const sockets = users.map((u) =>
  io(base, { transports: ['websocket'], auth: { token: u.accessToken }, reconnection: false }),
);
try {
  await Promise.all(sockets.map((socket) => once(socket, 'connect')));
  const event = once(sockets[1], 'message:new');
  const ack = await new Promise((resolve, reject) =>
    sockets[0].timeout(4000).emit(
      'message:send',
      {
        conversationId: conversation.id,
        clientMessageId: randomUUID(),
        content: 'Teste privado',
      },
      (error, result) => (error ? reject(error) : resolve(result)),
    ),
  );
  assert.equal(ack.ok, true);
  assert.deepEqual((await event)[0], ack.message);
  const history = await fetch(base + `/api/chat/conversations/${conversation.id}/messages`, {
    headers: { authorization: `Bearer ${users[1].accessToken}` },
  });
  assert.deepEqual((await history.json()).items, [ack.message]);
  console.log('Compose: envio, evento e histórico aprovados');
} finally {
  sockets.forEach((socket) => socket.close());
}
