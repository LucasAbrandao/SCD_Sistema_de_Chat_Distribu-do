// Explicit live validation in an isolated Compose project. Preserves users/volumes.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createPrivateKey, randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';
import { io } from 'socket.io-client';
import { once } from 'node:events';
const project = process.env.COMPOSE_PROJECT_NAME;
const base = process.env.BASE_URL;
if (!project || project === 'scd' || !base || !process.env.PORT)
  throw new Error('Informe projeto Compose isolado, PORT e BASE_URL explicitamente.');
const compose = (enabled, ...args) =>
  execFileSync('docker', ['compose', ...args], {
    env: { ...process.env, REGISTRATION_ENABLED: String(enabled) },
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
  });
async function connect(socket) {
  await new Promise((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
    socket.connect();
  });
}
let token;
try {
  compose(true, 'up', '-d', '--wait', '--wait-timeout', '120', 'auth-1', 'auth-2');
  const credentials = {
    username: 'identity_' + randomUUID().replaceAll('-', '').slice(0, 20),
    password: randomUUID(),
  };
  const response = await fetch(base + '/api/auth/register', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(credentials),
  });
  assert.equal(response.status, 201);
  const user = await response.json();
  const login = await fetch(base + '/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(credentials),
  });
  assert.equal(login.status, 200);
  token = (await login.json()).accessToken;
  const peerInput = {
    username: 'peer_' + randomUUID().replaceAll('-', '').slice(0, 20),
    password: randomUUID(),
  };
  const peerResponse = await fetch(base + '/api/auth/register', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(peerInput),
  });
  assert.equal(peerResponse.status, 201);
  const peer = await peerResponse.json();
  const created = await fetch(base + '/api/chat/conversations', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'private', participantIds: [user.id, peer.id] }),
  });
  assert.equal(created.status, 201);
  const conversation = await created.json();
  const history = await fetch(base + `/api/chat/conversations/${conversation.id}/messages`, {
    headers: { authorization: `Bearer ${token}` },
  });
  assert.equal(history.status, 200);
  assert.deepEqual((await history.json()).items, []);
  for (let i = 0; i < 12; i++) {
    const http = await fetch(base + '/api/chat/conversations', {
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(http.status, 200);
    const socket = io(base, {
      transports: ['websocket'],
      reconnection: false,
      autoConnect: false,
      auth: { token },
    });
    try {
      await connect(socket);
    } finally {
      socket.close();
    }
  }
  // Target each real replica inside the private network, using the token from Auth via Traefik.
  const probe = `import {io} from 'socket.io-client'; import {once} from 'node:events'; let token=''; for await(const chunk of process.stdin) token+=chunk; const socket=io(process.env.TARGET,{transports:['websocket'],reconnection:false,autoConnect:false,auth:{token}}); await new Promise((resolve,reject)=>{socket.once('connect',resolve);socket.once('connect_error',reject);socket.connect();});socket.close();`;
  for (const replica of ['chat-1', 'chat-2'])
    execFileSync(
      'docker',
      [
        'compose',
        'exec',
        '-T',
        '-e',
        `TARGET=http://${replica}:3000`,
        replica,
        'node',
        '--input-type=module',
        '-e',
        probe,
      ],
      { input: token, env: process.env, stdio: ['pipe', 'pipe', 'pipe'] },
    );
  const exp = Math.floor(Date.now() / 1000) + 3;
  const short = await new SignJWT({
    sub: user.id,
    iss: 'scd-auth',
    aud: 'scd-chat',
    iat: exp - 3600,
    exp,
  })
    .setProtectedHeader({ alg: 'RS256' })
    .sign(createPrivateKey(readFileSync('secrets/jwt-private.pem')));
  const socket = io(base, {
    transports: ['websocket'],
    reconnection: false,
    autoConnect: false,
    auth: { token: short },
  });
  try {
    await connect(socket);
    const order = [];
    socket.on('auth:expired', () => order.push('expired'));
    await once(socket, 'disconnect');
    order.push('disconnect');
    assert.deepEqual(order, ['expired', 'disconnect']);
  } finally {
    socket.close();
  }
  console.log(
    'OK: Auth real pelo Traefik → HTTP/Socket Chat, ambas as réplicas e expiração ativa; sem mensagens.',
  );
} finally {
  compose(false, 'up', '-d', '--wait', '--wait-timeout', '120', 'auth-1', 'auth-2');
}
const disabled = await fetch(base + '/api/auth/register', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ username: 'check_disabled', password: 'fictional disabled password' }),
});
assert.equal(disabled.status, 403);
console.log('Cadastro restaurado para false; contas e volumes preservados.');
