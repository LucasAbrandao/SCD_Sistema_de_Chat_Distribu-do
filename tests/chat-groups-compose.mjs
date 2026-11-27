import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { io } from 'socket.io-client';
const base = process.env.BASE_URL;
let ports = process.env.CHAT_PORTS.split(',');
const users = [];
const headers = (u) => ({ authorization: `Bearer ${u.accessToken}` });
for (let i = 0; i < 4; i++) {
  const credentials = {
    username: `g_${randomBytes(8).toString('hex')}`,
    password: randomBytes(24).toString('base64url'),
  };
  const post = (path) =>
    fetch(base + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(credentials),
    });
  assert.equal((await post('/api/auth/register')).status, 201);
  const login = await post('/api/auth/login');
  assert.equal(login.status, 200);
  users.push({ ...(await login.json()), credentials });
}
const create = async (body) =>
  fetch(base + '/api/chat/conversations', {
    method: 'POST',
    headers: { ...headers(users[0]), 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
const r = await create({
  type: 'group',
  name: '  Teste 🌎  ',
  participantIds: users.slice(0, 3).map((u) => u.user.id),
});
assert.equal(r.status, 201);
const group = await r.json();
const privateResponse = await create({
  type: 'private',
  participantIds: users.slice(0, 2).map((u) => u.user.id),
});
assert.equal(privateResponse.status, 201);
const sockets = users.map((u, i) =>
  io(`http://127.0.0.1:${ports[i % 2]}`, {
    transports: ['websocket'],
    auth: { token: u.accessToken },
    reconnection: false,
  }),
);
const event = (s, name) => once(s, name, { signal: AbortSignal.timeout(6000) });
const connect = (s) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(Error('socket connection timeout'));
    }, 6000);
    const cleanup = () => {
      clearTimeout(timer);
      s.off('connect', ok);
      s.off('connect_error', fail);
    };
    const ok = () => {
      cleanup();
      resolve();
    };
    const fail = (e) => {
      cleanup();
      reject(e);
    };
    s.once('connect', ok);
    s.once('connect_error', fail);
  });
const send = (s, input) =>
  new Promise((resolve, reject) =>
    s.timeout(4000).emit('message:send', input, (e, v) => (e ? reject(e) : resolve(v))),
  );
try {
  await Promise.all(sockets.map(connect));
  for (let i = 0; i < users.length; i++) {
    const list = await (
      await fetch(base + '/api/chat/conversations', { headers: headers(users[i]) })
    ).json();
    assert.equal(
      list.items.some((c) => c.id === group.id),
      i < 3,
    );
  }
  let leaked = false;
  sockets[3].on('message:new', (m) => {
    if (m.conversationId === group.id) leaked = true;
  });
  const messages = [];
  for (let i = 0; i < 3; i++) {
    const events = sockets.slice(0, 3).map((s) => event(s, 'message:new'));
    const ack = await send(sockets[i], {
      conversationId: group.id,
      clientMessageId: randomUUID(),
      content: `Mensagem ${i} 🌎`,
    });
    assert.equal(ack.ok, true);
    messages.push(ack.message);
    for (const event of await Promise.all(events)) assert.deepEqual(event[0], ack.message);
  }
  assert.equal(leaked, false);
  assert.equal(
    (
      await send(sockets[3], {
        conversationId: group.id,
        clientMessageId: randomUUID(),
        content: 'externo',
      })
    ).error.code,
    'FORBIDDEN',
  );
  assert.equal(
    (
      await fetch(base + `/api/chat/conversations/${group.id}/messages`, {
        headers: headers(users[3]),
      })
    ).status,
    403,
  );
  for (const u of users.slice(0, 3))
    assert.deepEqual(
      (
        await (
          await fetch(base + `/api/chat/conversations/${group.id}/messages`, {
            headers: headers(u),
          })
        ).json()
      ).items,
      messages,
    );
  const priv = await send(sockets[0], {
    conversationId: (await privateResponse.json()).id,
    clientMessageId: randomUUID(),
    content: 'privada',
  });
  assert.equal(priv.ok, true);
  sockets.forEach((s) => s.close());
  execFileSync(
    'docker',
    [
      'compose',
      '--env-file',
      '/dev/null',
      '-p',
      process.env.COMPOSE_PROJECT_NAME,
      '-f',
      'compose.yaml',
      '-f',
      process.env.COMPOSE_OVERRIDE,
      'restart',
      'postgres',
      'chat-1',
      'chat-2',
    ],
    { stdio: 'ignore', env: process.env },
  );
  ports = ['chat-1', 'chat-2'].map((service) =>
    execFileSync(
      'docker',
      [
        'compose',
        '--env-file',
        '/dev/null',
        '-p',
        process.env.COMPOSE_PROJECT_NAME,
        '-f',
        'compose.yaml',
        '-f',
        process.env.COMPOSE_OVERRIDE,
        'port',
        service,
        '3000',
      ],
      { encoding: 'utf8', env: process.env },
    )
      .trim()
      .split(':')
      .at(-1),
  );
  for (let i = 0; i < 90; i++) {
    try {
      const checks = await Promise.all(
        [base + '/api/chat/health', ...ports.map((p) => `http://127.0.0.1:${p}/health/ready`)].map(
          (url) => fetch(url, { signal: AbortSignal.timeout(1000) }),
        ),
      );
      if (checks.every((r) => r.ok)) break;
    } catch {
      /* Failure is handled by the surrounding retry or cleanup. */
    }
    if (i === 89) throw Error('restart timeout');
    await new Promise((r) => setTimeout(r, 1000));
  }
  const login = await fetch(base + '/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(users[0].credentials),
  });
  assert.equal(login.status, 200);
  const renewed = await login.json();
  const list = await (
    await fetch(base + '/api/chat/conversations', { headers: headers(renewed) })
  ).json();
  assert.deepEqual(
    list.items.find((c) => c.id === group.id),
    group,
  );
  assert.deepEqual(
    (
      await (
        await fetch(base + `/api/chat/conversations/${group.id}/messages`, {
          headers: headers(renewed),
        })
      ).json()
    ).items,
    messages,
  );
  const resumed = io(`http://127.0.0.1:${ports[0]}`, {
    transports: ['websocket'],
    auth: { token: renewed.accessToken },
    reconnection: false,
  });
  try {
    await connect(resumed);
    const next = await send(resumed, {
      conversationId: group.id,
      clientMessageId: randomUUID(),
      content: 'Após reinício',
    });
    assert.equal(next.ok, true);
    assert.equal(next.message.position, '4');
  } finally {
    resumed.close();
  }
  console.log(
    'Compose: grupo, três remetentes, duas instâncias, autorização, privado e persistência após restart aprovados',
  );
} finally {
  sockets.forEach((s) => s.close());
}
