import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, createHmac, createSecretKey, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { createServer, request as httpRequest } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { createClient } from 'redis';
import { Server } from 'socket.io';
import { io as client } from 'socket.io-client';
import { createAdapter } from '@socket.io/redis-adapter';
import { SignJWT } from 'jose';
import { createApp } from '../services/auth/dist/transport/app.js';
import { createAuthentication } from '../services/auth/dist/domain/authentication.js';
import { Conversations } from '../services/chat/dist/persistence/conversations.js';
import { createChatApp } from '../services/chat/dist/transport/app.js';
import { createIdentityVerifier, installSocketIdentity } from '../services/chat/dist/transport/identity.js';
import { migrate } from '../scripts/migrate.mjs';
const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
const now = () => Math.floor(Date.now() / 1000);
const claims = () => ({ sub: randomUUID(), iss: 'scd-auth', aud: 'scd-chat', iat: now(), exp: now() + 3600 });
const sign = (payload, key = keys.privateKey, alg = 'RS256') => new SignJWT(payload).setProtectedHeader({ alg }).sign(key);
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
function socketAt(base, token) { return client(base, { transports: ['websocket'], reconnection: false, autoConnect: false, timeout: 3000, auth: token === undefined ? {} : { token } }); }
async function connect(socket) { await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('connect_error', reject); socket.connect(); }); }
async function denied(base, token) {
  const socket = socketAt(base, token);
  try {
    const error = await new Promise((resolve, reject) => { socket.once('connect_error', resolve); socket.once('connect', () => reject(new Error('Invalid identity connected'))); socket.connect(); });
    assert.deepEqual(Object.keys(error.data).sort(), ['code', 'message', 'requestId']);
    assert.equal(error.data.code, 'UNAUTHENTICATED'); assert.equal(error.message, error.data.message);
    assert.match(error.data.requestId, /^[a-f0-9-]{36}$/);
    assert.equal(socket.connected, false);
  } finally { socket.close(); }
}

test('Chat rejects private, symmetric, non-RSA and weak verification keys', () => {
  for (const key of [createSecretKey(Buffer.alloc(32)), keys.privateKey, generateKeyPairSync('rsa', { modulusLength: 1024 }).publicKey, generateKeyPairSync('ec', { namedCurve: 'P-256' }).publicKey]) assert.throws(() => createIdentityVerifier(key));
});

test('R1 I3 real Auth → Chat, PostgreSQL, two Chat replicas and Redis', { timeout: 120000 }, async t => {
  const id = `scd-identity-${process.pid}-${Date.now()}`;
  const containers = []; const servers = []; const ios = []; const clients = []; const sockets = [];
  let pool;
  try {
    for (const [suffix, args] of [['db', ['-e', 'POSTGRES_PASSWORD=isolated-test-only', '-p', '127.0.0.1::5432', 'postgres:17.6-alpine']], ['redis', ['-p', '127.0.0.1::6379', 'redis:7.4.6-alpine']]]) {
      const name = `${id}-${suffix}`; docker('run', '--rm', '-d', '--name', name, ...args); containers.push(name);
    }
    for (let attempt = 0; ; attempt++) { try { docker('exec', `${id}-db`, 'pg_isready', '-U', 'postgres'); break; } catch { if (attempt === 60) throw new Error('DB startup timeout'); await delay(500); } }
    const port = docker('port', `${id}-db`, '5432/tcp').split(':').at(-1);
    const redisPort = docker('port', `${id}-redis`, '6379/tcp').split(':').at(-1);
    pool = new pg.Pool({ connectionString: `postgres://postgres:isolated-test-only@127.0.0.1:${port}/postgres` }); for (let attempt = 0; ; attempt++) { try { await pool.query('SELECT 1'); break; } catch { if (attempt === 60) throw new Error('TCP DB startup timeout'); await delay(500); } } await migrate(pool);
    const auth = createApp(pool, true, createAuthentication(keys.privateKey)).listen(0, '127.0.0.1'); servers.push(auth); await once(auth, 'listening');
    const authBase = `http://127.0.0.1:${auth.address().port}`;
    const input = { username: 'identity_alice', password: 'fictional identity password' };
    const registered = await fetch(authBase + '/api/auth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) });
    assert.equal(registered.status, 201); const user = await registered.json();
    const login = await fetch(authBase + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) });
    assert.equal(login.status, 200); const { accessToken } = await login.json();
    const bases = [];
    for (let replica = 0; replica < 2; replica++) {
      const pub = createClient({ url: `redis://127.0.0.1:${redisPort}`, socket: { connectTimeout: 2000 } }); const sub = pub.duplicate(); clients.push(pub, sub);
      pub.on('error', () => {}); sub.on('error', () => {}); await Promise.all([pub.connect(), sub.connect()]);
      const verify = createIdentityVerifier(keys.publicKey);
      const http = createServer(createChatApp(verify, async () => { await pool.query('SELECT 1'); await pub.ping(); assert.ok(sub.isReady); }, new Conversations(pool), authBase));
      const io = new Server(http, { transports: ['websocket'] }); ios.push(io); io.adapter(createAdapter(pub, sub)); installSocketIdentity(io, verify);
      http.listen(0, '127.0.0.1'); servers.push(http); await once(http, 'listening'); bases.push(`http://127.0.0.1:${http.address().port}`);
    }
    await t.test('real login identity accepted on both replicas, rooms and message scope preserved', async () => {
      for (let i = 0; i < 2; i++) {
        const socket = socketAt(bases[i], accessToken); sockets.push(socket); await connect(socket);
        const serverSocket = ios[i].sockets.sockets.get(socket.id);
        assert.equal(serverSocket.data.identity.sub, user.id);
        assert.deepEqual([...serverSocket.rooms], [socket.id]);
        let delivered = false; let acked = false; socket.on('message:new', () => { delivered = true; });
        socket.emit('message:send', { conversationId: randomUUID(), senderId: randomUUID(), content: 'not implemented' }, () => { acked = true; });
        await delay(100); assert.equal(acked, false); assert.equal(delivered, false);
        assert.equal((await pool.query('SELECT count(*)::int AS count FROM chat.messages')).rows[0].count, 0);
      }
      // Exercise the unchanged Redis adapter itself across the two socket servers.
      const remote = [...ios[1].sockets.sockets.values()][0];
      const received = once(sockets[1], 'adapter:test'); ios[0].to(remote.id).emit('adapter:test', 'redis transport only');
      assert.deepEqual(await received, ['redis transport only']);
    });
    await t.test('strict adversarial tokens are denied before connection on HTTP and socket', async () => {
      const variants = [];
      for (const field of ['sub', 'iss', 'aud', 'iat', 'exp']) { const value = claims(); delete value[field]; variants.push(value); }
      for (const override of [{ sub: 1 }, { sub: 'bad' }, { iss: 1 }, { iss: 'wrong' }, { aud: ['scd-chat'] }, { aud: 'wrong' }, { iat: '1' }, { exp: '1' }, { iat: null }, { exp: null }, { iat: now()+100, exp: now()+3700 }, { iat: now()-3601, exp: now()-1 }, { exp: now()+7200 }, { iat: now()+0.5 }, { nbf: now()+10 }, { nbf: 'bad' }]) variants.push({ ...claims(), ...override });
      const bad = [undefined, '', 12, {}, 'garbage', ...await Promise.all(variants.map(value => sign(value)))];
      const token = await sign(claims()); const [header, body, signature] = token.split('.');
      bad.push(`${header}.${Buffer.from(JSON.stringify({ ...claims(), sub: randomUUID() })).toString('base64url')}.${signature}`);
      bad.push(await sign(claims(), generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey));
      bad.push(await sign(claims(), keys.privateKey, 'RS512'));
      bad.push(`${Buffer.from('{"alg":"none"}').toString('base64url')}.${body}.`);
      const hsInput = `${Buffer.from('{"alg":"HS256"}').toString('base64url')}.${body}`;
      bad.push(`${hsInput}.${createHmac('sha256', keys.publicKey.export({ type: 'spki', format: 'pem' })).update(hsInput).digest('base64url')}`);
      for (const value of bad) {
        const before = ios.map(io => io.sockets.sockets.size);
        await denied(bases[0], value);
        assert.deepEqual(ios.map(io => io.sockets.sockets.size), before);
        const response = await fetch(bases[1]+'/api/chat/conversations', { headers: value === undefined ? {} : { authorization: `Bearer ${typeof value === 'string' ? value : JSON.stringify(value)}` } });
        assert.equal(response.status, 401); const error = (await response.json()).error; assert.equal(error.code, 'UNAUTHENTICATED'); assert.match(error.requestId, /^[a-f0-9-]{36}$/);
      }
      await denied(bases[0]+'?token='+encodeURIComponent(accessToken), undefined);
    });
    await t.test('health public, business HTTP authenticates and ignores query tokens', async () => {
      for (const base of bases) {
        for (const path of ['/health/live', '/health/ready', '/api/chat/health']) assert.equal((await fetch(base+path)).status, 200);
        for (const [path, method] of [['/api/chat/conversations', 'GET'], ['/api/chat/conversations', 'POST'], [`/api/chat/conversations/${randomUUID()}/messages`, 'GET']]) {
          assert.equal((await fetch(base+path, { method })).status, 401);
          const response = await fetch(base+path, { method, headers: { authorization: `Bearer ${accessToken}` } }); assert.equal(response.status, method === 'POST' ? 400 : path.endsWith('/messages') ? 404 : 200);
        }
        assert.equal((await fetch(base+'/api/chat/conversations?token='+encodeURIComponent(accessToken))).status, 401);
      }
    });
    await t.test('expiry emits auth:expired before disconnect and expired token cannot reconnect', async () => {
      for (const base of bases) {
        const exp = now()+2; const token = await sign({ ...claims(), sub: user.id, iat: exp-3600, exp });
        const socket = socketAt(base, token); sockets.push(socket); await connect(socket);
        const order = []; socket.on('auth:expired', () => order.push('expired')); const disconnected = once(socket, 'disconnect');
        await disconnected; order.push('disconnect'); assert.deepEqual(order, ['expired', 'disconnect']); assert.equal(socket.connected, false);
        await denied(base, token);
        assert.equal((await fetch(base+'/api/chat/conversations', { headers: { authorization: `Bearer ${token}` } })).status, 401);
      }
    });
    await t.test('packet guard closes an expired socket even before the timer runs', async () => {
      const exp = now()+30; const socket = socketAt(bases[0], await sign({ ...claims(), iat: exp-3600, exp })); sockets.push(socket); await connect(socket);
      const serverSocket = ios[0].sockets.sockets.get(socket.id); let handled = false;
      // A test-only handler observes whether a future business handler could run.
      serverSocket.on('test:protected', () => { handled = true; });
      const disconnected = once(socket, 'disconnect'); let notified = false; socket.on('auth:expired', () => { notified = true; });
      const original = Date.now; Date.now = () => exp*1000;
      try { socket.emit('test:protected'); await disconnected; assert.equal(handled,false); assert.equal(notified,true); }
      finally { Date.now = original; }
    });
    await t.test('duplicate Authorization headers are refused', async () => {
      await new Promise((resolve,reject) => {
        const req = httpRequest(bases[0]+'/api/chat/conversations', { headers: ['Host', new URL(bases[0]).host, 'Authorization', 'Bearer '+accessToken, 'Authorization', 'Bearer '+accessToken] }, res => { res.resume(); try { assert.equal(res.statusCode,401); resolve(); } catch(error) { reject(error); } }); req.on('error',reject); req.end();
      });
    });
    await t.test('client disconnect clears expiration timer and leaves no socket', async () => {
      const exp = now()+2; const socket = socketAt(bases[0], await sign({ ...claims(), iat: exp-3600, exp })); await connect(socket);
      const serverSocket = ios[0].sockets.sockets.get(socket.id); const ended = once(serverSocket, 'disconnect'); socket.close(); await ended;
      assert.equal(ios[0].sockets.sockets.has(socket.id), false); await delay(2100);
    });
  } finally {
    for (const socket of sockets) socket.close();
    for (const io of ios) await new Promise(resolve => io.close(resolve));
    for (const server of servers) if (server.listening) await new Promise(resolve => server.close(resolve));
    for (const redis of clients) if (redis.isOpen) await redis.quit();
    await pool?.end(); for (const name of containers.reverse()) docker('rm', '-f', name);
  }
});
