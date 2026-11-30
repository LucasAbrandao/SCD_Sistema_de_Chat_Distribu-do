import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { execFileSync, fork, spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { io } from 'socket.io-client';
const args = [
  'compose',
  '--env-file',
  '/dev/null',
  '-p',
  process.env.COMPOSE_PROJECT_NAME,
  '-f',
  'compose.yaml',
  '-f',
  process.env.COMPOSE_OVERRIDE,
];
const dc = (...a) =>
  execFileSync('docker', [...args, ...a], { encoding: 'utf8', env: process.env, timeout: 30000 });
const services = ['auth-1', 'auth-2', 'chat-1', 'chat-2'];
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const inspect = (s) =>
  JSON.parse(
    execFileSync('docker', ['inspect', dc('ps', '-aq', s).trim()], {
      encoding: 'utf8',
      timeout: 10000,
    }),
  )[0];
const states = () =>
  services.map((s) => {
    const x = inspect(s);
    return { service: s, running: x.State.Running, restarts: x.RestartCount };
  });
const ready = async (s) => {
  try {
    const port = dc('port', s, '3000').trim().split(':').at(-1);
    return (
      await fetch(`http://127.0.0.1:${port}/health/ready`, { signal: AbortSignal.timeout(4000) })
    ).status;
  } catch {
    return 0;
  }
};
const diagnostics = async () =>
  Promise.all(
    ['chat-1', 'chat-2'].map(async (s) => {
      const port = dc('port', s, '3000').trim().split(':').at(-1);
      return (
        await fetch(`http://127.0.0.1:${port}/diagnostics/sockets`, {
          signal: AbortSignal.timeout(4000),
        })
      ).json();
    }),
  );
const until = async (expected) => {
  for (let i = 0; i < 45; i++) {
    const statuses = await Promise.all(services.map(ready));
    if (statuses.every((v, j) => v === expected[j])) return statuses;
    await pause(1000);
  }
  throw Error('readiness timeout');
};
const request = (path, opts = {}) =>
  fetch(process.env.BASE_URL + path, { ...opts, signal: AbortSignal.timeout(5000) });
const credentials = Array.from({ length: 2 }, () => ({
  username: `dep_${randomBytes(8).toString('hex')}`,
  password: randomBytes(24).toString('base64url'),
}));
const post = (url, body, token) =>
  request(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
const sockets = [];
const send = (socket, payload) =>
  new Promise((resolve, reject) =>
    socket.timeout(5000).emit('message:send', payload, (e, v) => (e ? reject(e) : resolve(v))),
  );
try {
  await until([200, 200, 200, 200]);
  const users = [];
  for (const c of credentials) {
    assert.equal((await post('/api/auth/register', c)).status, 201);
    const r = await post('/api/auth/login', c);
    assert.equal(r.status, 200);
    users.push(await r.json());
  }
  const auth = { authorization: `Bearer ${users[0].accessToken}` };
  const cr = await post(
    '/api/chat/conversations',
    { type: 'private', participantIds: users.map((u) => u.user.id) },
    users[0].accessToken,
  );
  assert.equal(cr.status, 201);
  const conversation = (await cr.json()).id;
  const instances = [];
  for (const u of users) {
    for (let attempt = 0; attempt < 12; attempt++) {
      const before = await diagnostics();
      const s = io(process.env.BASE_URL, {
        transports: ['websocket'],
        auth: { token: u.accessToken },
        reconnection: true,
      });
      await new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(Error('socket timeout')), 8000);
        s.once('connect', () => {
          clearTimeout(t);
          resolve();
        });
        s.once('connect_error', reject);
      });
      const after = await diagnostics();
      const n = after.findIndex(
        (v, i) => v.accepted === before[i].accepted + 1 && v.current === before[i].current + 1,
      );
      assert.notEqual(n, -1);
      if (instances.includes(n)) {
        s.close();
        await pause(100);
        continue;
      }
      instances.push(n);
      sockets.push(s);
      break;
    }
  }
  assert.equal(sockets.length, 2);
  const payload = {
    conversationId: conversation,
    clientMessageId: randomUUID(),
    content: 'fixture',
  };
  const first = await send(sockets[0], payload);
  assert.equal(first.ok, true);
  // The child uses the real handler and persistence, but blocks after commit.
  const pgPort = dc('port', 'postgres', '5432').trim().split(':').at(-1);
  const db = `postgres://${process.env.POSTGRES_USER}:${process.env.POSTGRES_PASSWORD}@127.0.0.1:${pgPort}/${process.env.POSTGRES_DB}`;
  const child = fork('tests/r4-i2-commit-child.mjs', [], {
    env: {
      ...process.env,
      R4_DATABASE_URL: db,
      R4_PUBLIC_KEY: join(dirname(process.env.COMPOSE_OVERRIDE), 'public.pem'),
    },
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
  });
  let controlled;
  try {
    const message = () =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error('controlled process timeout')), 10000);
        child.once('message', (m) => {
          clearTimeout(timer);
          resolve(m);
        });
        child.once('exit', () => reject(Error('controlled process exited early')));
      });
    const { port } = await message();
    controlled = io(`http://127.0.0.1:${port}`, {
      transports: ['websocket'],
      auth: { token: users[0].accessToken },
      reconnection: false,
    });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('controlled socket timeout')), 5000);
      controlled.once('connect', () => {
        clearTimeout(timer);
        resolve();
      });
      controlled.once('connect_error', reject);
    });
    const crashPayload = { ...payload, clientMessageId: randomUUID() };
    let acknowledged = false,
      emitted = false;
    controlled.on('message:new', () => {
      emitted = true;
    });
    const barrier = message();
    controlled.emit('message:send', crashPayload, () => {
      acknowledged = true;
    });
    assert.equal((await barrier).committed, true);
    const exited = new Promise((resolve) =>
      child.once('exit', (code, signal) => resolve({ code, signal })),
    );
    child.kill('SIGKILL');
    assert.equal((await exited).signal, 'SIGKILL');
    await pause(100);
    assert.equal(acknowledged, false);
    assert.equal(emitted, false);
    const recovered = await send(sockets[0], crashPayload);
    assert.equal(recovered.ok, true);
    const same = await send(sockets[0], crashPayload);
    assert.equal(same.message.id, recovered.message.id);
    assert.equal(
      (await send(sockets[0], { ...crashPayload, content: 'conflict' })).error.code,
      'CONFLICT',
    );
    const h = await request(`/api/chat/conversations/${conversation}/messages?after=0&limit=100`, {
      headers: auth,
    });
    assert.equal(h.status, 200);
    const rows = (await h.json()).items.filter(
      (m) => m.clientMessageId === crashPayload.clientMessageId,
    );
    assert.equal(rows.length, 1);
    assert.equal(rows[0].id, recovered.message.id);
    console.log(
      'Controlled process killed after externally observed commit: no ack/event, retry and history recover one record',
    );
  } finally {
    controlled?.close();
    if (child.exitCode === null && child.signalCode === null) {
      const exited = new Promise((resolve) => child.once('exit', resolve));
      child.kill('SIGKILL');
      await exited;
    }
  }
  await Promise.all(services.map(ready));
  await pause(1000);
  const before = states();
  dc('stop', 'postgres');
  await pause(4000);
  const after = states();
  const statuses = await Promise.all(services.map(ready));
  console.log(
    JSON.stringify({ scenario: 'postgres stopped after pools warmed', before, after, statuses }),
  );
  assert.deepEqual(after, before);
  assert.deepEqual(statuses, [503, 503, 503, 503]);
  for (const service of services) {
    const port = dc('port', service, '3000').trim().split(':').at(-1);
    const isAuth = service.startsWith('auth');
    const response = await fetch(
      `http://127.0.0.1:${port}${isAuth ? '/api/auth/login' : '/api/chat/conversations'}`,
      {
        method: isAuth ? 'POST' : 'GET',
        headers: isAuth ? { 'content-type': 'application/json' } : auth,
        ...(isAuth ? { body: JSON.stringify(credentials[0]) } : {}),
        signal: AbortSignal.timeout(5000),
      },
    );
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.error.code, 'DEPENDENCY_UNAVAILABLE');
    const text = JSON.stringify(body);
    assert.ok(
      !text.includes(credentials[0].username) &&
        !text.includes(credentials[0].password) &&
        !text.includes(users[0].accessToken) &&
        !text.includes('stack'),
    );
  }
  const failed = await send(sockets[0], { ...payload, clientMessageId: randomUUID() });
  assert.equal(failed.ok, false);
  assert.equal(failed.error.code, 'DEPENDENCY_UNAVAILABLE');
  dc('start', 'postgres');
  await until([200, 200, 200, 200]);
  assert.deepEqual(states(), before);
  let login;
  for (let i = 0; i < 20; i++) {
    login = await post('/api/auth/login', credentials[0]);
    if (login.status === 200) break;
    await pause(1000);
  }
  assert.equal(login.status, 200);
  const hist = await request(`/api/chat/conversations/${conversation}/messages`, { headers: auth });
  assert.equal(hist.status, 200);
  assert.equal((await hist.json()).items[0].id, first.message.id);
  const retry = await send(sockets[0], payload);
  assert.equal(retry.message.id, first.message.id);
  assert.equal((await send(sockets[1], { ...payload, clientMessageId: randomUUID() })).ok, true);
  console.log('PostgreSQL restored: sessions, login, history, retry and new send passed');
  await Promise.all(services.map(ready));
  const rb = states();
  dc('stop', 'redis');
  await pause(4000);
  const rs = await Promise.all(services.map(ready));
  const ra = states();
  console.log(JSON.stringify({ scenario: 'redis stopped', before: rb, after: ra, statuses: rs }));
  assert.deepEqual(ra, rb);
  assert.deepEqual(rs, [200, 200, 503, 503]);
  let remoteOffline = false;
  sockets[1].on('message:new', (m) => {
    if (m.clientMessageId === offlineId) remoteOffline = true;
  });
  const offlineId = randomUUID();
  const durable = await send(sockets[0], { ...payload, clientMessageId: offlineId });
  assert.equal(durable.ok, true);
  await pause(1000);
  console.log(
    JSON.stringify({
      scenario: 'redis offline send',
      ack: true,
      remoteEventWithinOneSecond: remoteOffline,
    }),
  );
  const start = Date.now();
  dc('stop', '--timeout', '5', 'chat-1');
  const stopped = inspect('chat-1');
  const logs = spawnSync('docker', ['logs', dc('ps', '-aq', 'chat-1').trim()], {
    encoding: 'utf8',
    timeout: 10000,
  });
  const log = (logs.stdout || '') + '\n' + (logs.stderr || '');
  console.log(
    log
      .split('\n')
      .filter((line) => line.startsWith('shutdown '))
      .join('\n'),
  );
  console.log(
    JSON.stringify({
      scenario: 'chat shutdown with redis stopped',
      milliseconds: Date.now() - start,
      exitCode: stopped.State.ExitCode,
    }),
  );
  assert.equal(stopped.State.ExitCode, 0);
  dc('start', 'redis');
  dc('start', 'chat-1');
  await until([200, 200, 200, 200]);
  await pause(12000);
  const recoveredHistory = await request(
    `/api/chat/conversations/${conversation}/messages?after=0&limit=100`,
    { headers: auth },
  );
  assert.equal(recoveredHistory.status, 200);
  assert.equal(
    (await recoveredHistory.json()).items.filter((m) => m.id === durable.message.id).length,
    1,
  );
  sockets.forEach((s) => s.close());
  sockets.length = 0;
  await pause(300);
  const recoveredInstances = [];
  for (const user of users) {
    for (let i = 0; i < 16; i++) {
      const before = await diagnostics();
      const socket = io(process.env.BASE_URL, {
        transports: ['websocket'],
        auth: { token: user.accessToken },
        reconnection: false,
      });
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error('recovery socket timeout')), 8000);
        socket.once('connect', () => {
          clearTimeout(timer);
          resolve();
        });
        socket.once('connect_error', reject);
      });
      const after = await diagnostics();
      const n = after.findIndex(
        (v, j) => v.accepted === before[j].accepted + 1 && v.current === before[j].current + 1,
      );
      assert.notEqual(n, -1);
      if (recoveredInstances.includes(n)) {
        socket.close();
        await pause(100);
        continue;
      }
      recoveredInstances.push(n);
      sockets.push(socket);
      break;
    }
  }
  assert.equal(sockets.length, 2);
  const nextId = randomUUID();
  const received = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('cross-instance event timeout')), 8000);
    const handler = (m) => {
      if (m.clientMessageId === nextId) {
        clearTimeout(timer);
        sockets[1].off('message:new', handler);
        resolve(m);
      }
    };
    sockets[1].on('message:new', handler);
  });
  const next = await send(sockets[0], { ...payload, clientMessageId: nextId });
  assert.equal(next.ok, true);
  assert.equal((await received).id, next.message.id);
  console.log('Redis restored: offline record in history and new cross-instance delivery passed');
} finally {
  sockets.forEach((s) => s.close());
  dc('start', 'postgres', 'redis');
  dc('start', 'chat-1');
  await until([200, 200, 200, 200]);
  console.log('Dependencies restored; all replicas ready');
}
