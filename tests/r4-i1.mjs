import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { io } from 'socket.io-client';
const base = process.env.BASE_URL,
  project = process.env.COMPOSE_PROJECT_NAME,
  override = process.env.COMPOSE_OVERRIDE;
const args = [
  'compose',
  '--env-file',
  '/dev/null',
  '-p',
  project,
  '-f',
  'compose.yaml',
  '-f',
  override,
];
const dc = (...a) =>
  execFileSync('docker', [...args, ...a], { encoding: 'utf8', env: process.env });
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const ports = () => ['chat-1', 'chat-2'].map((s) => dc('port', s, '3000').trim().split(':').at(-1));
const diag = async () =>
  Promise.all(
    ports().map((p) => fetch(`http://127.0.0.1:${p}/diagnostics/sockets`).then((r) => r.json())),
  );
const req = (path, opts = {}) => fetch(base + path, { ...opts, signal: AbortSignal.timeout(4000) });
const users = [];
for (let i = 0; i < 4; i++) {
  const credentials = {
    username: `r4_${randomBytes(8).toString('hex')}`,
    password: randomBytes(24).toString('base64url'),
  };
  const post = (path) =>
    req(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(credentials),
    });
  assert.equal((await post('/api/auth/register')).status, 201);
  const r = await post('/api/auth/login');
  assert.equal(r.status, 200);
  users.push({ ...(await r.json()), credentials });
}
const auth = (u) => ({ authorization: `Bearer ${u.accessToken}` });
const create = (body) =>
  req('/api/chat/conversations', {
    method: 'POST',
    headers: { ...auth(users[0]), 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
const ids = users.map((u) => u.user.id);
const internal = () =>
  JSON.parse(
    execFileSync(
      'docker',
      [
        ...args,
        'exec',
        '-T',
        'chat-1',
        'node',
        '-e',
        `let raw='';process.stdin.on('data',x=>raw+=x).on('end',async()=>{const v=JSON.parse(raw);const r=await fetch('http://traefik:8081/internal/users/resolve',{method:'POST',headers:{'content-type':'application/json',...(v.token?{authorization:'Bearer '+v.token}:{})},body:JSON.stringify({ids:v.ids}),signal:AbortSignal.timeout(3000)});console.log(JSON.stringify({status:r.status,instance:r.headers.get('x-scd-instance'),body:await r.json()}))})`,
      ],
      {
        input: JSON.stringify({ token: users[0].accessToken, ids }),
        encoding: 'utf8',
        env: process.env,
      },
    ),
  );
const checkPools = async () => {
  const a = new Set(),
    c = new Set(),
    inner = new Set();
  for (let i = 0; i < 12; i++) {
    const login = await req('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(users[0].credentials),
    });
    assert.equal(login.status, 200);
    a.add(login.headers.get('x-scd-instance'));
    const chat = await req('/api/chat/conversations', { headers: auth(users[0]) });
    assert.equal(chat.status, 200);
    c.add(chat.headers.get('x-scd-instance'));
  }
  for (let i = 0; i < 12; i++) {
    const ir = internal();
    assert.equal(ir.status, 200);
    assert.deepEqual(ir.body.missingIds, []);
    assert.deepEqual(ir.body.users.map((u) => u.id).sort(), [...ids].sort());
    inner.add(ir.instance);
  }
  console.log('Pool sizes:', a.size, c.size, inner.size);
  assert.equal(a.size, 2);
  assert.equal(c.size, 2);
  assert.equal(inner.size, 2);
  console.log('Pools público Auth/Chat e interno Auth:', a.size, c.size, inner.size);
};
await pause(10000);
await checkPools();
const unauth = JSON.parse(
  execFileSync(
    'docker',
    [
      ...args,
      'exec',
      '-T',
      'chat-1',
      'node',
      '-e',
      `fetch('http://traefik:8081/internal/users/resolve',{method:'POST',headers:{'content-type':'application/json'},body:'{}'}).then(r=>console.log(JSON.stringify({status:r.status})))`,
    ],
    { encoding: 'utf8', env: process.env },
  ),
);
assert.equal(unauth.status, 401);

const group = await create({ type: 'group', name: 'R4', participantIds: ids.slice(0, 3) });
assert.equal(group.status, 201);
const gid = (await group.json()).id;
const priv = await create({ type: 'private', participantIds: ids.slice(0, 2) });
assert.equal(priv.status, 201);
const pid = (await priv.json()).id;
assert.notEqual(
  (
    await req('/internal/users/resolve', {
      method: 'POST',
      headers: { ...auth(users[0]), 'content-type': 'application/json' },
      body: JSON.stringify({ ids }),
    })
  ).status,
  200,
);
const publicDiag = await req('/diagnostics/sockets');
assert.equal(publicDiag.headers.get('x-scd-instance'), null);
assert.ok(!(await publicDiag.text()).includes('"accepted"'));
const internalDiag = JSON.parse(
  execFileSync(
    'docker',
    [
      ...args,
      'exec',
      '-T',
      'chat-1',
      'node',
      '-e',
      `fetch('http://traefik:8081/diagnostics/sockets').then(async r=>console.log(JSON.stringify({status:r.status,instance:r.headers.get('x-scd-instance')})))`,
    ],
    { encoding: 'utf8', env: process.env },
  ),
);
assert.equal(internalDiag.status, 404);
assert.equal(internalDiag.instance, null);
const traefik = dc('ps', '-q', 'traefik').trim();
const bindings = JSON.parse(execFileSync('docker', ['inspect', traefik], { encoding: 'utf8' }))[0]
  .HostConfig.PortBindings;
assert.ok(!bindings['8081/tcp']);
const sockets = [];
const allSockets = [];
const byInstance = new Map();
const connect = (s) =>
  new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(Error('connect timeout')), 6000);
    s.once('connect', () => {
      clearTimeout(t);
      resolve();
    });
    s.once('connect_error', (e) => {
      clearTimeout(t);
      reject(e);
    });
  });
try {
  for (let i = 0; i < 16 && (byInstance.size < 2 || sockets.length < 4); i++) {
    const before = await diag();
    const u = users[sockets.length % 4];
    const s = io(base, {
      transports: ['websocket'],
      auth: { token: u.accessToken },
      reconnection: false,
    });
    allSockets.push(s);
    await connect(s);
    sockets.push(s);
    const after = await diag();
    const changed = after.findIndex(
      (d, j) => d.accepted === before[j].accepted + 1 && d.current === before[j].current + 1,
    );
    assert.notEqual(changed, -1);
    if (!byInstance.has(changed)) byInstance.set(changed, sockets.length - 1);
  }
  assert.equal(byInstance.size, 2);
  console.log('Sockets públicos correlacionados:', JSON.stringify(await diag()));
  // Ensure member sockets on different instances, creating additional connections if necessary.
  for (let i = 0; i < sockets.length; i++) sockets[i].close();
  sockets.length = 0;
  await pause(300);
  const memberSockets = [];
  const instances = [];
  for (let u = 0; u < 4; u++) {
    for (let tries = 0; tries < 12; tries++) {
      const before = await diag();
      const s = io(base, {
        transports: ['websocket'],
        auth: { token: users[u].accessToken },
        reconnection: false,
      });
      allSockets.push(s);
      await connect(s);
      const after = await diag();
      const n = after.findIndex((d, j) => d.accepted === before[j].accepted + 1);
      assert.notEqual(n, -1);
      if (u === 1 && n === instances[0]) {
        s.close();
        await pause(100);
        continue;
      }
      memberSockets.push(s);
      instances.push(n);
      break;
    }
  }
  assert.equal(memberSockets.length, 4);
  assert.notEqual(instances[0], instances[1]);
  const send = (s, input) =>
    new Promise((resolve, reject) =>
      s.timeout(4000).emit('message:send', input, (e, v) => (e ? reject(e) : resolve(v))),
    );
  let leaked = false;
  memberSockets[3].on('message:new', (m) => {
    if (m.conversationId === gid) leaked = true;
  });
  for (const [id, count] of [
    [pid, 2],
    [gid, 3],
  ]) {
    const events = memberSockets
      .slice(0, count)
      .map((s) => once(s, 'message:new', { signal: AbortSignal.timeout(6000) }));
    const ack = await send(memberSockets[0], {
      conversationId: id,
      clientMessageId: randomUUID(),
      content: 'R4 🌎',
    });
    assert.equal(ack.ok, true);
    for (const [m] of await Promise.all(events)) assert.deepEqual(m, ack.message);
    const hist = await req(`/api/chat/conversations/${id}/messages`, { headers: auth(users[1]) });
    assert.equal((await hist.json()).items[0].id, ack.message.id);
  }
  assert.equal(
    (
      await send(memberSockets[3], {
        conversationId: gid,
        clientMessageId: randomUUID(),
        content: 'externo',
      })
    ).error.code,
    'FORBIDDEN',
  );
  assert.equal(
    (await req(`/api/chat/conversations/${gid}/messages`, { headers: auth(users[3]) })).status,
    403,
  );
  await pause(300);
  assert.equal(leaked, false);
  memberSockets.forEach((s) => s.close());
  await pause(300);
  assert.ok((await diag()).every((d) => d.current === 0));
  const opts = `--env-file /dev/null -p ${project} -f compose.yaml -f ${override}`;
  const vary = (c, a) =>
    execFileSync('bash', ['scripts/replicas.sh', String(c), String(a)], {
      env: { ...process.env, SCD_COMPOSE_OPTIONS: opts },
      stdio: 'ignore',
    });
  const authIds = () => ['auth-1', 'auth-2'].map((s) => dc('ps', '-q', s).trim());
  const original = authIds();
  vary(1, 2);
  assert.deepEqual(authIds(), original);
  assert.equal(dc('ps', '-q', 'chat-2').trim(), '');
  await pause(10000);
  for (let i = 0; i < 6; i++) {
    const r = await req('/api/chat/conversations', { headers: auth(users[0]) });
    assert.equal(r.status, 200);
    assert.equal(
      r.headers.get('x-scd-instance'),
      JSON.parse(
        execFileSync('docker', ['inspect', dc('ps', '-q', 'chat-1').trim()], { encoding: 'utf8' }),
      )[0].Config.Hostname,
    );
  }
  assert.equal(
    (await create({ type: 'group', name: 'Chat 1', participantIds: ids.slice(0, 2) })).status,
    201,
  );
  const authPool = new Set();
  for (let i = 0; i < 6; i++) {
    const r = await req('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(users[0].credentials),
    });
    assert.equal(r.status, 200);
    authPool.add(r.headers.get('x-scd-instance'));
  }
  assert.equal(authPool.size, 2);
  vary(2, 2);
  assert.deepEqual(authIds(), original);
  await pause(10000);
  vary(2, 1);
  assert.equal(dc('ps', '-q', 'auth-2').trim(), '');
  await pause(10000);
  for (let i = 0; i < 6; i++) {
    const r = await req('/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(users[0].credentials),
    });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('x-scd-instance'), original[0].slice(0, 12));
  }
  assert.equal(
    (await create({ type: 'group', name: 'Auth 1', participantIds: ids.slice(0, 2) })).status,
    201,
  );
  const chatPool = new Set();
  for (let i = 0; i < 6; i++) {
    const r = await req('/api/chat/conversations', { headers: auth(users[0]) });
    assert.equal(r.status, 200);
    chatPool.add(r.headers.get('x-scd-instance'));
  }
  assert.equal(chatPool.size, 2);
  vary(2, 2);
  const waitReady = async () => {
    for (let i = 0; i < 60; i++) {
      try {
        if (
          (
            await Promise.all(ports().map((p) => fetch(`http://127.0.0.1:${p}/health/ready`)))
          ).every((r) => r.ok)
        )
          return;
      } catch {
        /* Failure is handled by the surrounding retry or cleanup. */
      }
      await pause(1000);
    }
    throw Error('readiness timeout');
  };
  await waitReady();
  await pause(7000);
  for (const stopped of ['auth-1', 'auth-2']) {
    const survivor = stopped === 'auth-1' ? 'auth-2' : 'auth-1';
    const survivorId = dc('ps', '-q', survivor).trim().slice(0, 12);
    const start = Date.now();
    dc('stop', stopped);
    let errors = 0,
      streak = 0,
      firstStable = 0;
    while (Date.now() - start < 45000 && streak < 5) {
      try {
        const login = await req('/api/auth/login', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(users[0].credentials),
        });
        const cr = await create({ type: 'group', name: 'Falha', participantIds: ids.slice(0, 2) });
        const pr = await create({ type: 'private', participantIds: ids.slice(0, 2) });
        const ir = internal();
        if (
          login.ok &&
          login.headers.get('x-scd-instance') === survivorId &&
          cr.status === 201 &&
          pr.status === 200 &&
          ir.status === 200 &&
          ir.instance === survivorId
        ) {
          if (!streak) firstStable = Date.now() - start;
          streak++;
        } else {
          errors++;
          streak = 0;
        }
      } catch {
        errors++;
        streak = 0;
      }
      await pause(1000);
    }
    assert.equal(streak, 5);
    console.log(
      `Queda ${stopped}: primeiro sucesso da série ${firstStable} ms; cinco sucessos em ${Date.now() - start} ms; erros transitórios ${errors}`,
    );
    dc('up', '-d', '--no-deps', stopped);
    await pause(12000);
    await checkPools();
  }
  await checkPools();
  console.log('R4 I1: mensagens, isolamento, alternância e falhas aprovados');
} finally {
  allSockets.forEach((s) => s.close());
}
