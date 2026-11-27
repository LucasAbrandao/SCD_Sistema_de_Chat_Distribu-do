import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createApp } from '../services/auth/dist/transport/app.js';
import { createChatApp } from '../services/chat/dist/transport/app.js';
import { installMessages } from '../services/chat/dist/transport/messages.js';
import {
  containRedisPublication,
  withPublicationContext,
} from '../services/chat/dist/transport/redis-publication.js';

const canary = 'sensitive-canary';
const user = '00000000-0000-4000-8000-000000000001';
const payload = { conversationId: user, clientMessageId: user, content: canary };
async function serve(app, action) {
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    await action(`http://127.0.0.1:${server.address().port}`);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}
function fakeSocket() {
  let handler;
  return {
    data: { identity: { sub: user, exp: Math.floor(Date.now() / 1000) + 60 } },
    connected: true,
    on(_event, fn) {
      handler = fn;
    },
    send(input) {
      return new Promise((resolve) => handler(input, resolve));
    },
  };
}
test('HTTP Auth and Chat correlate safe error reports', async () => {
  const logs = [];
  const sink = (entry) => logs.push(entry);
  const error = Object.assign(new Error(canary), { code: canary, cause: canary });
  const pool = {
    query: async () => {
      throw error;
    },
  };
  const auth = {
    verify: async () => {
      throw error;
    },
    login: async () => {
      throw error;
    },
  };
  await serve(createApp(pool, true, auth, sink), async (base) => {
    for (const [path, options, expectedStatus, expectedCode] of [
      [
        '/api/auth/login',
        { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' },
        400,
        'VALIDATION_ERROR',
      ],
      [
        '/api/auth/users',
        { headers: { authorization: `Bearer ${canary}` } },
        401,
        'UNAUTHENTICATED',
      ],
      [
        '/api/auth/login',
        { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' },
        500,
        'INTERNAL_ERROR',
      ],
    ]) {
      const response = await fetch(base + path, options);
      const body = await response.json();
      assert.equal(response.status, expectedStatus);
      assert.equal(body.error.code, expectedCode);
      assert.equal(logs.at(-1).requestId, body.error.requestId);
    }
  });
  await serve(
    createChatApp(
      async () => {
        throw error;
      },
      async () => {},
      undefined,
      '',
      undefined,
      sink,
    ),
    async (base) => {
      const response = await fetch(`${base}/api/chat/conversations?${canary}`, {
        headers: { authorization: `Bearer ${canary}` },
      });
      const body = await response.json();
      assert.equal(body.error.requestId, logs.at(-1).requestId);
    },
  );
  assert.ok(!JSON.stringify(logs).includes(canary));
});
test('socket failures and publication rejection retain correlation without affecting ack', async () => {
  const logs = [];
  const sink = (entry) => logs.push(entry);
  const socket = fakeSocket();
  let reject;
  const pub = containRedisPublication({
    publish: () =>
      new Promise((_resolve, fail) => {
        reject = fail;
      }),
  });
  let failSync = false;
  const io = {
    to: () => ({
      emit: () => {
        if (failSync) throw new Error(canary);
        void pub.publish(canary);
      },
    }),
  };
  const conversations = { send: async () => ({ message: payload, participants: [user] }) };
  installMessages(io, socket, conversations, sink);
  assert.equal((await socket.send(payload)).ok, true);
  reject(Object.assign(new Error(canary), { code: canary }));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(logs.at(-1).code, 'PUBLICATION_FAILED');
  failSync = true;
  assert.equal((await socket.send(payload)).ok, true);
  assert.equal(logs.at(-1).code, 'PUBLICATION_FAILED');
  const failed = fakeSocket();
  installMessages(
    io,
    failed,
    {
      send: async () => {
        throw Object.assign(new Error(canary), { code: 'ECONNRESET', cause: canary });
      },
    },
    sink,
  );
  const ack = await failed.send(payload);
  assert.equal(ack.error.requestId, logs.at(-1).requestId);
  assert.equal(ack.error.code, 'DEPENDENCY_UNAVAILABLE');
  assert.ok(!JSON.stringify(logs).includes(canary));
  const throwing = fakeSocket();
  installMessages(io, throwing, conversations, () => {
    throw new Error(canary);
  });
  assert.equal((await throwing.send(payload)).ok, true);
  const rejecting = fakeSocket();
  installMessages(io, rejecting, conversations, async () => {
    throw new Error(canary);
  });
  assert.equal((await rejecting.send(payload)).ok, true);
  await new Promise((resolve) => setImmediate(resolve));
});

test('handshake errors use the same correlation as diagnostics', async () => {
  const { installSocketIdentity } = await import('../services/chat/dist/transport/identity.js');
  const logs = [];
  let middleware;
  const io = {
    use(fn) {
      middleware = fn;
    },
    on() {},
  };
  installSocketIdentity(
    io,
    async () => {
      throw new Error(canary);
    },
    {},
    () => {},
    (entry) => logs.push(entry),
  );
  const error = await new Promise((resolve) =>
    middleware({ handshake: { auth: { token: canary } } }, resolve),
  );
  assert.equal(error.data.requestId, logs[0].requestId);
  assert.equal(logs[0].operation, 'handshake');
  assert.ok(!JSON.stringify(logs).includes(canary));
});

test('concurrent publication rejections retain separate captured correlations', async () => {
  const logs = [];
  const failures = [];
  const pub = containRedisPublication({
    publish: () => new Promise((_resolve, reject) => failures.push(reject)),
  });
  const sink = (entry) => logs.push(entry);
  withPublicationContext('first-correlation', sink, () => {
    void pub.publish(canary);
  });
  withPublicationContext('second-correlation', sink, () => {
    void pub.publish(canary);
  });
  failures[1](new Error(canary));
  failures[0](new Error(canary));
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(
    logs.map((entry) => entry.requestId),
    ['second-correlation', 'first-correlation'],
  );
  assert.ok(!JSON.stringify(logs).includes(canary));
});
