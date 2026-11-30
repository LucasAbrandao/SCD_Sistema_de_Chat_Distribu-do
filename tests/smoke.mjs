import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { io } from 'socket.io-client';
const base = process.env.BASE_URL ?? 'http://localhost:8080';
const page = await fetch(base);
assert.equal(page.status, 200);
assert.match(await page.text(), /Chat distribuído/);
for (const service of ['auth', 'chat']) {
  const instances = new Set();
  for (let i = 0; i < 12; i++) {
    const response = await fetch(`${base}/api/${service}/health`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.status, 'ok');
    assert.equal(body.service, service);
    instances.add(body.instance);
  }
  assert.equal(instances.size, 2, `Esperadas duas réplicas de ${service}`);
}
const login = await fetch(base + '/api/auth/login', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    username: 'smoke_unknown_account',
    password: 'fictional invalid password',
  }),
});
assert.equal(login.status, 401);
assert.equal((await login.json()).error.code, 'UNAUTHENTICATED');
const internal = await fetch(base + '/internal/users/resolve', { method: 'POST' });
assert.equal(internal.status, 405); // Nginx static fallback, never Auth's internal API.
for (const path of ['/api/chat/conversations']) {
  const response = await fetch(base + path, { method: 'POST' });
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error.code, 'UNAUTHENTICATED');
}
await new Promise((resolve, reject) => {
  const socket = io(base, { transports: ['websocket'], reconnection: false, timeout: 5000 });
  const timer = setTimeout(() => {
    socket.close();
    reject(new Error('Timeout do socket'));
  }, 7000);
  socket.on('connect', () => {
    clearTimeout(timer);
    socket.close();
    reject(new Error('Socket não deveria aceitar identidade'));
  });
  socket.on('connect_error', (error) => {
    clearTimeout(timer);
    socket.close();
    try {
      assert.equal(error.data?.code, 'UNAUTHENTICATED');
      assert.equal(error.data?.message, error.message);
      assert.match(error.data?.requestId, /^[a-f0-9-]{36}$/);
      resolve();
    } catch (e) {
      reject(e);
    }
  });
});
console.log(
  'OK: interface, healthchecks, duas réplicas por serviço, login 401, endpoint interno não exposto, Chat protegido 401 e rejeição de handshake Socket.IO pelo Traefik.',
);

if (!process.env.SMOKE_USERS_FILE)
  throw new Error('Informe SMOKE_USERS_FILE com contas fictícias provisionadas; veja README.');
const [credentials] = JSON.parse(readFileSync(process.env.SMOKE_USERS_FILE, 'utf8'));
const authenticated = await fetch(base + '/api/auth/login', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(credentials),
});
assert.equal(authenticated.status, 200);
const { accessToken } = await authenticated.json();
assert.equal(
  (
    await fetch(base + '/api/auth/users?limit=1', {
      headers: { authorization: `Bearer ${accessToken}` },
    })
  ).status,
  200,
);
await new Promise((resolve, reject) => {
  const socket = io(base, {
    transports: ['websocket'],
    auth: { token: accessToken },
    reconnection: false,
    timeout: 5000,
  });
  socket.once('connect', () => {
    socket.close();
    resolve();
  });
  socket.once('connect_error', (error) => {
    socket.close();
    reject(new Error('Handshake autenticado falhou: ' + error.message));
  });
});
console.log('OK: login real, busca protegida e socket autenticado pelo Traefik.');
await new Promise((resolve, reject) => {
  const socket = io(base, {
    transports: ['websocket'],
    auth: { token: accessToken.slice(0, -5) + 'xxxxx' },
    reconnection: false,
    timeout: 5000,
  });
  socket.once('connect', () => {
    socket.close();
    reject(new Error('Token adulterado aceito'));
  });
  socket.once('connect_error', (error) => {
    socket.close();
    try {
      assert.equal(error.data?.code, 'UNAUTHENTICATED');
      resolve();
    } catch (e) {
      reject(e);
    }
  });
});
console.log('OK: token adulterado recusado no handshake.');
