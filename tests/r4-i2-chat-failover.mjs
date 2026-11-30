import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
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
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const req = (path, opts = {}) =>
  fetch(process.env.BASE_URL + path, { ...opts, signal: AbortSignal.timeout(5000) });
const post = (path, body, token) =>
  req(path, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
const diag = async () =>
  Promise.all(
    ['chat-1', 'chat-2'].map(async (s) => {
      const p = dc('port', s, '3000').trim().split(':').at(-1);
      return (
        await fetch(`http://127.0.0.1:${p}/diagnostics/sockets`, {
          signal: AbortSignal.timeout(3000),
        })
      ).json();
    }),
  );
const natural = process.env.R4_DEFAULT_RECONNECT === 'true';
const all = [];
try {
  const users = [];
  for (let i = 0; i < 2; i++) {
    const c = {
      username: `fall_${randomBytes(8).toString('hex')}`,
      password: randomBytes(24).toString('base64url'),
    };
    assert.equal((await post('/api/auth/register', c)).status, 201);
    const r = await post('/api/auth/login', c);
    assert.equal(r.status, 200);
    users.push(await r.json());
  }
  const created = await post(
    '/api/chat/conversations',
    { type: 'private', participantIds: users.map((x) => x.user.id) },
    users[0].accessToken,
  );
  assert.equal(created.status, 201);
  const id = (await created.json()).id;
  const confirmed = [];
  const send = (socket, clientMessageId = randomUUID()) =>
    new Promise((resolve, reject) =>
      socket
        .timeout(5000)
        .emit(
          'message:send',
          { conversationId: id, clientMessageId, content: 'fixture' },
          (e, v) => (e ? reject(e) : resolve(v)),
        ),
    );
  const open = async (user, wanted) => {
    for (let i = 0; i < 20; i++) {
      const before = await diag();
      const s = io(process.env.BASE_URL, {
        transports: ['websocket'],
        auth: { token: user.accessToken },
        reconnection: true,
        ...(natural
          ? {}
          : { reconnectionDelay: 4000, reconnectionDelayMax: 4000, randomizationFactor: 0 }),
      });
      all.push(s);
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error('connect timeout')), 8000);
        s.once('connect', () => {
          clearTimeout(timer);
          resolve();
        });
        s.once('connect_error', reject);
      });
      const after = await diag();
      const n = after.findIndex(
        (v, j) => v.accepted === before[j].accepted + 1 && v.current === before[j].current + 1,
      );
      assert.notEqual(n, -1);
      if (n === wanted) return s;
      s.close();
      await pause(200);
    }
    throw Error('unable to place socket');
  };
  for (let failed = 0; failed < 2; failed++) {
    const a = await open(users[0], failed);
    const b = await open(users[1], 1 - failed);
    let r = await send(a);
    assert.equal(r.ok, true);
    confirmed.push(r.message);
    const before = (await diag()).map(({ current, accepted }) => ({ current, accepted }));
    let connectionErrors = 0;
    a.on('connect_error', () => {
      connectionErrors++;
    });
    let disconnected,
      connected,
      functional,
      httpNetworkErrors = 0;
    const statusCounts = {};
    const start = Date.now();
    const down = new Promise((resolve) =>
      a.once('disconnect', (reason) => {
        assert.notEqual(reason, 'io server disconnect');
        assert.equal(a.active, true);
        disconnected = Date.now() - start;
        resolve();
      }),
    );
    const up = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('reconnect timeout')), 30000);
      a.once('connect', () => {
        connected = Date.now() - start;
        clearTimeout(timer);
        resolve();
      });
    });
    try {
      dc('stop', `chat-${failed + 1}`);
      await down;
      if (natural) {
        await up;
      } else {
        assert.equal(a.connected, false);
        r = await send(b);
        assert.equal(r.ok, true);
        confirmed.push(r.message);
        assert.equal(a.connected, false);
        await up;
      }
      const expected = randomUUID();
      const received = new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error('event timeout')), 5000);
        const handler = (m) => {
          if (m.clientMessageId === expected) {
            clearTimeout(timer);
            b.off('message:new', handler);
            resolve(m);
          }
        };
        b.on('message:new', handler);
      });
      r = await send(a, expected);
      assert.equal(r.ok, true);
      confirmed.push(r.message);
      assert.equal((await received).id, r.message.id);
      functional = Date.now() - start;
      let h;
      for (let i = 0; i < 20; i++) {
        try {
          h = await req(`/api/chat/conversations/${id}/messages?after=0&limit=100`, {
            headers: { authorization: `Bearer ${users[0].accessToken}` },
          });
          statusCounts[h.status] = (statusCounts[h.status] || 0) + 1;
          if (h.status === 200) break;
        } catch {
          httpNetworkErrors++;
        }
        await pause(1000);
      }
      assert.equal(h.status, 200);
      const items = (await h.json()).items;
      assert.deepEqual(
        items.map((x) => x.id),
        confirmed.map((x) => x.id),
      );
      assert.equal(new Set(items.map((x) => x.id)).size, confirmed.length);
      console.log(
        JSON.stringify({
          scenario: `chat-${failed + 1} stop`,
          reconnectionMode: natural ? 'default' : 'controlled',
          disconnectedMs: disconnected,
          reconnectedMs: connected,
          functionalMs: functional,
          completeMs: Date.now() - start,
          connectionErrors,
          httpNetworkErrors,
          httpStatuses: statusCounts,
          httpRetryIntervalMs: 1000,
          diagnosticsBefore: before,
          confirmed: confirmed.length,
          history: items.length,
        }),
      );
    } finally {
      a.close();
      b.close();
      dc('start', `chat-${failed + 1}`);
      for (let i = 0; i < 30; i++) {
        try {
          const d = await diag();
          if (d.length === 2) {
            console.log(
              JSON.stringify({
                scenario: `chat-${failed + 1} restored`,
                diagnostics: d.map(({ current, accepted }) => ({ current, accepted })),
              }),
            );
            break;
          }
        } catch {
          /* Failure is handled by the surrounding retry or cleanup. */
        }
        await pause(1000);
      }
      await pause(12000);
    }
  }
} finally {
  all.forEach((s) => s.close());
}
