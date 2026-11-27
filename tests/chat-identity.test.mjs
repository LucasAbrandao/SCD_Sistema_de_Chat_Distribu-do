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
import { createAuthentication } from '../services/auth/dist/application/authentication.js';
import { Conversations } from '../services/chat/dist/application/conversations.js';
import { createChatApp } from '../services/chat/dist/transport/app.js';
import {
  createIdentityVerifier,
  installSocketIdentity,
} from '../services/chat/dist/transport/identity.js';
import { containRedisPublication } from '../services/chat/dist/transport/redis-publication.js';
import { migrate } from '../scripts/migrate.mjs';
const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
const now = () => Math.floor(Date.now() / 1000);
const shortExpiry = async () => {
  await delay(1000 - (Date.now() % 1000) + 20);
  return now() + 1;
};
const claims = () => ({
  sub: randomUUID(),
  iss: 'scd-auth',
  aud: 'scd-chat',
  iat: now(),
  exp: now() + 3600,
});
const sign = (payload, key = keys.privateKey, alg = 'RS256') =>
  new SignJWT(payload).setProtectedHeader({ alg }).sign(key);
const docker = (...args) =>
  execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
function socketAt(base, token) {
  return client(base, {
    transports: ['websocket'],
    reconnection: false,
    autoConnect: false,
    timeout: 3000,
    auth: token === undefined ? {} : { token },
  });
}
async function connect(socket) {
  await new Promise((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
    socket.connect();
  });
}
async function denied(base, token) {
  const socket = socketAt(base, token);
  try {
    const error = await new Promise((resolve, reject) => {
      socket.once('connect_error', resolve);
      socket.once('connect', () => reject(new Error('Invalid identity connected')));
      socket.connect();
    });
    assert.deepEqual(Object.keys(error.data).sort(), ['code', 'message', 'requestId']);
    assert.equal(error.data.code, 'UNAUTHENTICATED');
    assert.equal(error.message, error.data.message);
    assert.match(error.data.requestId, /^[a-f0-9-]{36}$/);
    assert.equal(socket.connected, false);
  } finally {
    socket.close();
  }
}

test('Chat rejects private, symmetric, non-RSA and weak verification keys', () => {
  for (const key of [
    createSecretKey(Buffer.alloc(32)),
    keys.privateKey,
    generateKeyPairSync('rsa', { modulusLength: 1024 }).publicKey,
    generateKeyPairSync('ec', { namedCurve: 'P-256' }).publicKey,
  ])
    assert.throws(() => createIdentityVerifier(key));
});

test('socket classifies database connection failures as unavailable', async () => {
  const unavailable = new Conversations({
    connect: async () => {
      throw Object.assign(new Error('offline'), { code: 'ECONNREFUSED' });
    },
  });
  const http = createServer();
  const io = new Server(http, { transports: ['websocket'] });
  installSocketIdentity(io, createIdentityVerifier(keys.publicKey), unavailable);
  http.listen(0, '127.0.0.1');
  await once(http, 'listening');
  const socket = socketAt(`http://127.0.0.1:${http.address().port}`, await sign(claims()));
  try {
    await connect(socket);
    const result = await new Promise((resolve, reject) =>
      socket
        .timeout(3000)
        .emit(
          'message:send',
          { conversationId: randomUUID(), clientMessageId: randomUUID(), content: 'x' },
          (err, value) => (err ? reject(err) : resolve(value)),
        ),
    );
    assert.equal(result.error.code, 'DEPENDENCY_UNAVAILABLE');
  } finally {
    socket.close();
    await new Promise((resolve) => io.close(resolve));
  }
});

test(
  'R1 I3 real Auth → Chat, PostgreSQL, two Chat replicas and Redis',
  { timeout: 120000 },
  async (t) => {
    const id = `scd-identity-${process.pid}-${Date.now()}`;
    const containers = [];
    const servers = [];
    const ios = [];
    const clients = [];
    const sockets = [];
    let pool;
    try {
      for (const [suffix, args] of [
        [
          'db',
          [
            '-e',
            'POSTGRES_PASSWORD=isolated-test-only',
            '-p',
            '127.0.0.1::5432',
            'postgres:17.6-alpine',
          ],
        ],
        ['redis', ['-p', '127.0.0.1::6379', 'redis:7.4.6-alpine']],
      ]) {
        const name = `${id}-${suffix}`;
        docker('run', '--rm', '-d', '--name', name, ...args);
        containers.push(name);
      }
      for (let attempt = 0; ; attempt++) {
        try {
          docker('exec', `${id}-db`, 'pg_isready', '-U', 'postgres');
          break;
        } catch {
          if (attempt === 60) throw new Error('DB startup timeout');
          await delay(500);
        }
      }
      const port = docker('port', `${id}-db`, '5432/tcp').split(':').at(-1);
      const redisPort = docker('port', `${id}-redis`, '6379/tcp').split(':').at(-1);
      pool = new pg.Pool({
        connectionString: `postgres://postgres:isolated-test-only@127.0.0.1:${port}/postgres`,
      });
      for (let attempt = 0; ; attempt++) {
        try {
          await pool.query('SELECT 1');
          break;
        } catch {
          if (attempt === 60) throw new Error('TCP DB startup timeout');
          await delay(500);
        }
      }
      await migrate(pool);
      const auth = createApp(pool, true, createAuthentication(keys.privateKey)).listen(
        0,
        '127.0.0.1',
      );
      servers.push(auth);
      await once(auth, 'listening');
      const authBase = `http://127.0.0.1:${auth.address().port}`;
      const input = { username: 'identity_alice', password: 'fictional identity password' };
      const registered = await fetch(authBase + '/api/auth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      });
      assert.equal(registered.status, 201);
      const user = await registered.json();
      const login = await fetch(authBase + '/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      });
      assert.equal(login.status, 200);
      const { accessToken } = await login.json();
      const bases = [];
      let rejectPublish = false;
      for (let replica = 0; replica < 2; replica++) {
        const pub = createClient({
          url: `redis://127.0.0.1:${redisPort}`,
          socket: { connectTimeout: 2000 },
        });
        const sub = pub.duplicate();
        clients.push(pub, sub);
        pub.on('error', () => {});
        sub.on('error', () => {});
        await Promise.all([pub.connect(), sub.connect()]);
        const verify = createIdentityVerifier(keys.publicKey);
        const http = createServer(
          createChatApp(
            verify,
            async () => {
              await pool.query('SELECT 1');
              await pub.ping();
              assert.ok(sub.isReady);
            },
            new Conversations(pool),
            authBase,
          ),
        );
        const io = new Server(http, { transports: ['websocket'] });
        ios.push(io);
        const injectable = new Proxy(pub, {
          get(target, key) {
            if (key === 'publish')
              return (...args) =>
                rejectPublish && replica === 0
                  ? Promise.reject(new Error('injected Redis rejection'))
                  : target.publish(...args);
            const value = Reflect.get(target, key, target);
            return typeof value === 'function' ? value.bind(target) : value;
          },
        });
        io.adapter(createAdapter(containRedisPublication(injectable), sub));
        installSocketIdentity(io, verify, new Conversations(pool));
        http.listen(0, '127.0.0.1');
        servers.push(http);
        await once(http, 'listening');
        bases.push(`http://127.0.0.1:${http.address().port}`);
      }
      await t.test(
        'real login identity accepted on both replicas, rooms and message scope preserved',
        async () => {
          for (let i = 0; i < 2; i++) {
            const socket = socketAt(bases[i], accessToken);
            sockets.push(socket);
            await connect(socket);
            const serverSocket = ios[i].sockets.sockets.get(socket.id);
            assert.equal(serverSocket.data.identity.sub, user.id);
            assert.deepEqual([...serverSocket.rooms], [socket.id, `user:${user.id}`]);
            let delivered = false;
            let acked = false;
            socket.on('message:new', () => {
              delivered = true;
            });
            socket.emit(
              'message:send',
              { conversationId: randomUUID(), senderId: randomUUID(), content: 'not implemented' },
              () => {
                acked = true;
              },
            );
            await delay(100);
            assert.equal(acked, true);
            assert.equal(delivered, false);
            assert.equal(
              (await pool.query('SELECT count(*)::int AS count FROM chat.messages')).rows[0].count,
              0,
            );
          }
          // Exercise the unchanged Redis adapter itself across the two socket servers.
          const remote = [...ios[1].sockets.sockets.values()][0];
          const received = once(sockets[1], 'adapter:test');
          ios[0].to(remote.id).emit('adapter:test', 'redis transport only');
          assert.deepEqual(await received, ['redis transport only']);
        },
      );
      await t.test(
        'private messages authorize, persist, broadcast and deduplicate across replicas',
        async () => {
          const others = [];
          for (const username of ['identity_bob', 'identity_eve', 'identity_carol']) {
            const credentials = { username, password: 'fictional identity password' };
            const registration = await fetch(authBase + '/api/auth/register', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(credentials),
            });
            const person = await registration.json();
            const login = await fetch(authBase + '/api/auth/login', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(credentials),
            });
            others.push({ ...person, token: (await login.json()).accessToken });
          }
          const create = async (partner) => {
            const response = await fetch(bases[0] + '/api/chat/conversations', {
              method: 'POST',
              headers: {
                authorization: `Bearer ${accessToken}`,
                'content-type': 'application/json',
              },
              body: JSON.stringify({ type: 'private', participantIds: [user.id, partner.id] }),
            });
            assert.equal(response.status, 201);
            return (await response.json()).id;
          };
          const conversationId = await create(others[0]);
          const otherConversation = await create(others[2]);
          const alice = socketAt(bases[0], accessToken),
            bob = socketAt(bases[1], others[0].token),
            eve = socketAt(bases[1], others[1].token),
            alice2 = socketAt(bases[1], accessToken);
          sockets.push(alice, bob, eve, alice2);
          await Promise.all([alice, bob, eve, alice2].map(connect));
          const send = (socket, input) =>
            new Promise((resolve, reject) =>
              socket
                .timeout(4000)
                .emit('message:send', input, (err, result) =>
                  err ? reject(err) : resolve(result),
                ),
            );
          const waitMessage = (socket, input, onMessage = async () => {}) =>
            new Promise((resolve, reject) => {
              const timer = setTimeout(() => {
                socket.off('message:new', receive);
                reject(new Error('Evento esperado não chegou'));
              }, 4000);
              function receive(message) {
                if (
                  message.conversationId !== input.conversationId ||
                  message.clientMessageId !== input.clientMessageId
                )
                  return;
                clearTimeout(timer);
                socket.off('message:new', receive);
                Promise.resolve(onMessage(message)).then(() => resolve(message), reject);
              }
              socket.on('message:new', receive);
            });
          // The same two live Socket.IO instances exercise group delivery and global keys.
          const carol = socketAt(bases[0], others[2].token);
          sockets.push(carol);
          await connect(carol);
          const postGroup = (body) =>
            fetch(bases[0] + '/api/chat/conversations', {
              method: 'POST',
              headers: {
                authorization: `Bearer ${accessToken}`,
                'content-type': 'application/json',
              },
              body: JSON.stringify(body),
            });
          const groupBody = {
            type: 'group',
            name: '  Grupo 🌎 é  ',
            participantIds: [user.id, others[0].id, others[2].id],
          };
          const creations = await Promise.all([postGroup(groupBody), postGroup(groupBody)]);
          assert.deepEqual(
            creations.map((r) => r.status),
            [201, 201],
          );
          const [group, group2] = await Promise.all(creations.map((r) => r.json()));
          assert.notEqual(group.id, group2.id);
          assert.equal(group.name, 'Grupo 🌎 é');
          assert.equal(group.participantIds.length, 3);
          for (const person of [{ token: accessToken }, others[0], others[2]]) {
            const list = await fetch(bases[1] + '/api/chat/conversations', {
              headers: { authorization: `Bearer ${person.token}` },
            });
            assert.ok((await list.json()).items.some((c) => c.id === group.id));
          }
          const outside = await fetch(bases[0] + '/api/chat/conversations', {
            headers: { authorization: `Bearer ${others[1].token}` },
          });
          assert.ok(!(await outside.json()).items.some((c) => c.id === group.id));
          let groupLeak = false;
          eve.on('message:new', (m) => {
            if (m.conversationId === group.id) groupLeak = true;
          });
          const groupInput = {
            conversationId: group.id,
            clientMessageId: randomUUID(),
            content: 'Olá grupo',
          };
          const groupEvents = [alice, bob, carol, alice2].map((s) => waitMessage(s, groupInput));
          const groupAck = await send(alice, groupInput);
          assert.equal(groupAck.ok, true);
          for (const e of await Promise.all(groupEvents)) assert.deepEqual(e, groupAck.message);
          for (const person of [{ token: accessToken }, others[0], others[2]]) {
            const h = await fetch(bases[1] + `/api/chat/conversations/${group.id}/messages`, {
              headers: { authorization: `Bearer ${person.token}` },
            });
            assert.deepEqual((await h.json()).items, [groupAck.message]);
          }
          assert.equal(
            (
              await fetch(bases[0] + `/api/chat/conversations/${group.id}/messages`, {
                headers: { authorization: `Bearer ${others[1].token}` },
              })
            ).status,
            403,
          );
          assert.equal(
            (await send(eve, { ...groupInput, clientMessageId: randomUUID() })).error.code,
            'FORBIDDEN',
          );
          assert.equal(groupLeak, false);
          const sameGroup = { ...groupInput, clientMessageId: randomUUID() };
          const duplicates = await Promise.all([send(alice, sameGroup), send(alice2, sameGroup)]);
          assert.deepEqual(duplicates[0], duplicates[1]);
          assert.equal(
            (
              await pool.query(
                'SELECT count(*)::int n FROM chat.messages WHERE sender_id=$1 AND client_message_id=$2',
                [user.id, sameGroup.clientMessageId],
              )
            ).rows[0].n,
            1,
          );
          for (const target of [otherConversation, group2.id]) {
            const key = randomUUID();
            const race = await Promise.all([
              send(alice, { ...groupInput, clientMessageId: key }),
              send(alice2, { ...groupInput, conversationId: target, clientMessageId: key }),
            ]);
            assert.equal(race.filter((x) => x.ok).length, 1);
            assert.equal(race.find((x) => !x.ok).error.code, 'CONFLICT');
          }
          const orderedGroup = await Promise.all(
            Array.from({ length: 8 }, (_, i) =>
              send(i % 2 ? alice : alice2, {
                ...groupInput,
                clientMessageId: randomUUID(),
                content: `grupo ${i}`,
              }),
            ),
          );
          assert.equal(new Set(orderedGroup.map((x) => x.message.position)).size, 8);
          const beforeInvalid = (await pool.query('SELECT count(*)::int n FROM chat.conversations'))
            .rows[0].n;
          for (const body of [
            { ...groupBody, name: '' },
            { ...groupBody, name: '   ' },
            { ...groupBody, name: 'x'.repeat(101) },
            { ...groupBody, name: '\u0000' },
            { ...groupBody, name: '\ud800' },
            { ...groupBody, name: 4 },
            { type: 'group', participantIds: groupBody.participantIds },
            { ...groupBody, extra: true },
            { ...groupBody, participantIds: [user.id] },
            { ...groupBody, participantIds: [user.id, user.id.toUpperCase()] },
            { ...groupBody, participantIds: [others[0].id, others[2].id] },
            { ...groupBody, participantIds: [user.id, randomUUID()] },
            { ...groupBody, participantIds: [user.id, 'invalid'] },
            {
              ...groupBody,
              participantIds: [user.id, ...Array.from({ length: 100 }, () => randomUUID())],
            },
          ])
            assert.equal((await postGroup(body)).status, 400);
          assert.equal(
            (await pool.query('SELECT count(*)::int n FROM chat.conversations')).rows[0].n,
            beforeInvalid,
          );
          for (const name of ['x', '🌎'.repeat(100)]) {
            const r = await postGroup({ ...groupBody, name });
            assert.equal(r.status, 201);
            assert.equal((await r.json()).name, name);
          }
          const extraIds = Array.from({ length: 99 }, () => randomUUID());
          const fixtureHash = (
            await pool.query('SELECT password_hash FROM auth.users WHERE id=$1', [user.id])
          ).rows[0].password_hash;
          for (let i = 0; i < extraIds.length; i++)
            await pool.query(
              'INSERT INTO auth.users(id,username,password_hash) VALUES ($1,$2,$3)',
              [extraIds[i], `group_fixture_${i}`, fixtureHash],
            );
          const hundred = await postGroup({ ...groupBody, participantIds: [user.id, ...extraIds] });
          assert.equal(hundred.status, 201);
          const largeGroup = await hundred.json();
          assert.equal(largeGroup.participantIds.length, 100);
          for (const id of extraIds) {
            const token = await sign({ ...claims(), sub: id });
            const page = await fetch(bases[1] + '/api/chat/conversations', {
              headers: { authorization: `Bearer ${token}` },
            });
            assert.ok((await page.json()).items.some((c) => c.id === largeGroup.id));
          }
          const fixtureLogin = await fetch(authBase + '/api/auth/login', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              username: 'group_fixture_98',
              password: 'fictional identity password',
            }),
          });
          assert.equal(fixtureLogin.status, 200);
          const fixtureSocket = socketAt(bases[1], (await fixtureLogin.json()).accessToken);
          sockets.push(fixtureSocket);
          await connect(fixtureSocket);
          assert.equal(
            (
              await send(fixtureSocket, {
                conversationId: largeGroup.id,
                clientMessageId: randomUUID(),
                content: 'membro 100',
              })
            ).ok,
            true,
          );
          await pool.query(
            `CREATE FUNCTION chat.test_group_members_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected'; END $$; CREATE TRIGGER test_group_members_failure BEFORE INSERT ON chat.conversation_members FOR EACH ROW EXECUTE FUNCTION chat.test_group_members_failure()`,
          );
          try {
            const n = (await pool.query('SELECT count(*)::int n FROM chat.conversations')).rows[0]
              .n;
            assert.equal((await postGroup(groupBody)).status, 500);
            assert.equal(
              (await pool.query('SELECT count(*)::int n FROM chat.conversations')).rows[0].n,
              n,
            );
          } finally {
            await pool.query(
              'DROP TRIGGER test_group_members_failure ON chat.conversation_members; DROP FUNCTION chat.test_group_members_failure()',
            );
          }
          const input = {
            conversationId,
            clientMessageId: randomUUID(),
            content: '  Olá 🌎\n é  ',
          };
          let leaked = false;
          eve.on('message:new', () => {
            leaked = true;
          });
          const deliveries = [alice, bob, alice2].map((s) => waitMessage(s, input));
          const first = await send(alice, input);
          assert.equal(first.ok, true);
          for (const event of await Promise.all(deliveries)) assert.deepEqual(event, first.message);
          assert.equal(first.message.content, input.content);
          assert.equal(first.message.senderId, user.id);
          assert.equal(leaked, false);
          const history = await fetch(
            bases[1] + `/api/chat/conversations/${conversationId}/messages`,
            { headers: { authorization: `Bearer ${others[0].token}` } },
          );
          assert.deepEqual((await history.json()).items, [first.message]);
          assert.equal(
            (
              await fetch(bases[0] + `/api/chat/conversations/${conversationId}/messages`, {
                headers: { authorization: `Bearer ${others[1].token}` },
              })
            ).status,
            403,
          );
          assert.equal(
            (await send(eve, { ...input, clientMessageId: randomUUID() })).error.code,
            'FORBIDDEN',
          );
          for (const content of ['', '   ', 'x'.repeat(4001), '\u0000', '\ud800'])
            assert.equal(
              (await send(alice, { ...input, clientMessageId: randomUUID(), content })).error.code,
              'VALIDATION_ERROR',
            );
          assert.equal(
            (await send(alice, { ...input, senderId: others[0].id })).error.code,
            'VALIDATION_ERROR',
          );
          const before = (await pool.query('SELECT count(*)::int n FROM chat.messages')).rows[0].n;
          alice.emit('message:send', { ...input, clientMessageId: randomUUID() });
          await delay(100);
          assert.equal(
            (await pool.query('SELECT count(*)::int n FROM chat.messages')).rows[0].n,
            before,
          );
          const duplicate = { ...input, clientMessageId: randomUUID() };
          const same = await Promise.all([send(alice, duplicate), send(alice2, duplicate)]);
          assert.deepEqual(same[0], same[1]);
          const race = { ...input, clientMessageId: randomUUID() };
          const conflicting = await Promise.all([
            send(alice, race),
            send(alice2, { ...race, conversationId: otherConversation }),
          ]);
          assert.equal(conflicting.filter((x) => x.ok).length, 1);
          assert.equal(conflicting.find((x) => !x.ok).error.code, 'CONFLICT');
          assert.equal(
            (await send(bob, { ...input, clientMessageId: duplicate.clientMessageId })).ok,
            true,
          );
          const retry = await send(alice, input);
          assert.deepEqual(retry, first);
          assert.equal(
            (
              await pool.query(
                'SELECT count(*)::int n FROM chat.messages WHERE sender_id=$1 AND client_message_id=$2',
                [user.id, input.clientMessageId],
              )
            ).rows[0].n,
            1,
          );
          const large = await send(alice, {
            ...input,
            clientMessageId: randomUUID(),
            content: '🌎'.repeat(4000),
          });
          assert.equal(large.ok, true);
          const ordered = await Promise.all(
            Array.from({ length: 8 }, (_, i) =>
              send(i % 2 ? alice : alice2, {
                ...input,
                clientMessageId: randomUUID(),
                content: `ordered ${i}`,
              }),
            ),
          );
          assert.equal(new Set(ordered.map((x) => x.message.position)).size, 8);
          const reused = { ...input, clientMessageId: randomUUID() };
          const different = await Promise.all([
            send(alice, reused),
            send(alice2, { ...reused, content: 'different' }),
          ]);
          assert.equal(different.filter((x) => x.ok).length, 1);
          assert.equal(different.find((x) => !x.ok).error.code, 'CONFLICT');
          const spy = createClient({ url: `redis://127.0.0.1:${redisPort}` });
          clients.push(spy);
          await spy.connect();
          await spy.pSubscribe('socket.io-request#*', () => {});
          const started = Date.now();
          const unresponsive = await send(alice, {
            ...input,
            clientMessageId: randomUUID(),
            content: 'peer does not reply',
          });
          assert.equal(unresponsive.ok, true);
          assert.ok(Date.now() - started < 4000);
          const committedInput = {
            ...input,
            clientMessageId: randomUUID(),
            content: 'observed commit',
          };
          const committedEvent = waitMessage(bob, committedInput, async (message) => {
            assert.equal(
              (
                await pool.query('SELECT count(*)::int n FROM chat.messages WHERE id=$1', [
                  message.id,
                ])
              ).rows[0].n,
              1,
            );
          });
          const committedAck = await send(alice, committedInput);
          const observed = await committedEvent;
          assert.deepEqual(observed, committedAck.message);
          assert.equal(
            (
              await pool.query('SELECT count(*)::int n FROM chat.messages WHERE id=$1', [
                observed.id,
              ])
            ).rows[0].n,
            1,
          );
          assert.equal(
            (
              await pool.query('SELECT count(*)::int n FROM chat.messages WHERE id=$1', [
                committedAck.message.id,
              ])
            ).rows[0].n,
            1,
          );
          // A database failure after allocating a position must roll back both writes.
          const nextBefore = (
            await pool.query('SELECT next_position FROM chat.conversations WHERE id=$1', [
              conversationId,
            ])
          ).rows[0].next_position;
          await pool.query(
            `CREATE FUNCTION chat.reject_test_message() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.content = 'forced rollback' THEN RAISE EXCEPTION 'injected'; END IF; RETURN NEW; END $$`,
          );
          await pool.query(
            'CREATE TRIGGER reject_test_message BEFORE INSERT ON chat.messages FOR EACH ROW EXECUTE FUNCTION chat.reject_test_message()',
          );
          const failing = await send(alice, {
            ...input,
            clientMessageId: randomUUID(),
            content: 'forced rollback',
          });
          assert.equal(failing.error.code, 'INTERNAL_ERROR');
          assert.equal(
            (
              await pool.query('SELECT next_position FROM chat.conversations WHERE id=$1', [
                conversationId,
              ])
            ).rows[0].next_position,
            nextBefore,
          );
          await pool.query('DROP TRIGGER reject_test_message ON chat.messages');
          await pool.query('DROP FUNCTION chat.reject_test_message()');
          // Publication can fail after commit: retry and history still recover the same row.
          const rejected = {
            ...input,
            clientMessageId: randomUUID(),
            content: 'async publish failure',
          };
          rejectPublish = true;
          let rejectionAck;
          try {
            rejectionAck = await send(alice, rejected);
            await delay(100);
            assert.equal(rejectionAck.ok, true);
          } finally {
            rejectPublish = false;
          }
          assert.deepEqual(await send(alice, rejected), rejectionAck);
          const originalTo = ios[0].to;
          ios[0].to = () => {
            throw new Error('injected publication failure');
          };
          const lost = { ...input, clientMessageId: randomUUID(), content: 'durable' };
          let durable;
          try {
            durable = await send(alice, lost);
            assert.equal(durable.ok, true);
          } finally {
            ios[0].to = originalTo;
          }
          assert.deepEqual(await send(alice, lost), durable);
          await pool.query('UPDATE chat.conversations SET next_position=$2 WHERE id=$1', [
            otherConversation,
            '9007199254740993',
          ]);
          const big = await send(alice, {
            ...input,
            conversationId: otherConversation,
            clientMessageId: randomUUID(),
          });
          assert.equal(big.message.position, '9007199254740993');
          const waitForLock = async (pattern) => {
            for (let i = 0; i < 40; i++) {
              const result = await pool.query(
                "SELECT count(*)::int n FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE $1",
                [pattern],
              );
              if (result.rows[0].n) return;
              await delay(10);
            }
            throw new Error('blocked SQL not observed');
          };
          const locked = await pool.connect();
          await locked.query('BEGIN');
          await locked.query('SELECT 1 FROM chat.conversations WHERE id=$1 FOR UPDATE', [
            conversationId,
          ]);
          const exp = await shortExpiry();
          const short = socketAt(
            bases[0],
            await sign({ ...claims(), sub: user.id, iat: exp - 3600, exp }),
          );
          sockets.push(short);
          await connect(short);
          const attempted = { ...input, clientMessageId: randomUUID() };
          short.emit('message:send', attempted, () => {});
          await waitForLock('UPDATE chat.conversations SET next_position%');
          await once(short, 'disconnect');
          await locked.query('ROLLBACK');
          locked.release();
          await delay(300);
          assert.equal(
            (
              await pool.query(
                'SELECT count(*)::int n FROM chat.messages WHERE client_message_id=$1',
                [attempted.clientMessageId],
              )
            ).rows[0].n,
            0,
          );
          // A second transaction holds the same advisory key until the socket expires.
          const keyAttempt = { ...input, clientMessageId: randomUUID() };
          const keyLock = await pool.connect();
          await keyLock.query('BEGIN');
          await keyLock.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
            user.id + ':' + keyAttempt.clientMessageId,
          ]);
          const keyExp = await shortExpiry();
          const keySocket = socketAt(
            bases[0],
            await sign({ ...claims(), sub: user.id, iat: keyExp - 3600, exp: keyExp }),
          );
          sockets.push(keySocket);
          await connect(keySocket);
          keySocket.emit('message:send', keyAttempt, () => {});
          await waitForLock('SELECT pg_advisory_xact_lock%');
          await once(keySocket, 'disconnect');
          await keyLock.query('ROLLBACK');
          keyLock.release();
          await delay(100);
          assert.equal(
            (
              await pool.query(
                'SELECT count(*)::int n FROM chat.messages WHERE client_message_id=$1',
                [keyAttempt.clientMessageId],
              )
            ).rows[0].n,
            0,
          );
          const smallPool = new pg.Pool({
            connectionString: pool.options.connectionString,
            max: 1,
            connectionTimeoutMillis: 2000,
          });
          const held = await smallPool.connect();
          const temporaryHttp = createServer(
            createChatApp(
              createIdentityVerifier(keys.publicKey),
              async () => {},
              new Conversations(smallPool),
              authBase,
            ),
          );
          const temporaryIo = new Server(temporaryHttp, { transports: ['websocket'] });
          installSocketIdentity(
            temporaryIo,
            createIdentityVerifier(keys.publicKey),
            new Conversations(smallPool),
          );
          temporaryHttp.listen(0, '127.0.0.1');
          await once(temporaryHttp, 'listening');
          try {
            const poolExp = await shortExpiry();
            const poolSocket = socketAt(
              `http://127.0.0.1:${temporaryHttp.address().port}`,
              await sign({ ...claims(), sub: user.id, iat: poolExp - 3600, exp: poolExp }),
            );
            sockets.push(poolSocket);
            await connect(poolSocket);
            const poolInput = { ...input, clientMessageId: randomUUID() };
            poolSocket.emit('message:send', poolInput, () => {});
            await once(poolSocket, 'disconnect');
            held.release();
            await delay(100);
            assert.equal(
              (
                await smallPool.query(
                  'SELECT count(*)::int n FROM chat.messages WHERE client_message_id=$1',
                  [poolInput.clientMessageId],
                )
              ).rows[0].n,
              0,
            );
          } finally {
            await new Promise((resolve) => temporaryIo.close(resolve));
            await smallPool.end();
          }
          assert.equal(
            (
              await send(alice, {
                ...input,
                conversationId: 'invalid',
                clientMessageId: randomUUID(),
              })
            ).error.code,
            'VALIDATION_ERROR',
          );
          const groupId = randomUUID();
          await pool.query(
            `INSERT INTO chat.conversations(id,type,name) VALUES ($1,'group','test')`,
            [groupId],
          );
          await pool.query(
            'INSERT INTO chat.conversation_members(conversation_id,user_id) VALUES ($1,$2),($1,$3)',
            [groupId, user.id, others[0].id],
          );
          assert.equal(
            (
              await send(alice, {
                ...input,
                conversationId: groupId,
                clientMessageId: randomUUID(),
              })
            ).ok,
            true,
          );
          eve.emit('join', `user:${user.id}`);
          await delay(50);
          assert.equal(ios[1].sockets.sockets.get(eve.id).rooms.has(`user:${user.id}`), false);
          // Client disconnects while the server waits before commit; retry recovers the durable write.
          await pool.query(
            `CREATE FUNCTION chat.delay_test_message() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.content = 'lost ack' THEN PERFORM pg_sleep(0.5); END IF; RETURN NEW; END $$`,
          );
          await pool.query(
            'CREATE TRIGGER delay_test_message BEFORE INSERT ON chat.messages FOR EACH ROW EXECUTE FUNCTION chat.delay_test_message()',
          );
          const lostSocket = socketAt(bases[0], accessToken);
          await connect(lostSocket);
          const lostInput = { ...input, clientMessageId: randomUUID(), content: 'lost ack' };
          lostSocket.emit('message:send', lostInput, () => {});
          await delay(200);
          lostSocket.close();
          await delay(600);
          const persisted = await pool.query(
            'SELECT id FROM chat.messages WHERE sender_id=$1 AND client_message_id=$2',
            [user.id, lostInput.clientMessageId],
          );
          assert.equal(persisted.rowCount, 1);
          const recovered = await send(alice, lostInput);
          assert.equal(recovered.message.id, persisted.rows[0].id);
          await pool.query('DROP TRIGGER delay_test_message ON chat.messages');
          await pool.query('DROP FUNCTION chat.delay_test_message()');
        },
      );
      await t.test(
        'strict adversarial tokens are denied before connection on HTTP and socket',
        async () => {
          const variants = [];
          for (const field of ['sub', 'iss', 'aud', 'iat', 'exp']) {
            const value = claims();
            delete value[field];
            variants.push(value);
          }
          for (const override of [
            { sub: 1 },
            { sub: 'bad' },
            { iss: 1 },
            { iss: 'wrong' },
            { aud: ['scd-chat'] },
            { aud: 'wrong' },
            { iat: '1' },
            { exp: '1' },
            { iat: null },
            { exp: null },
            { iat: now() + 100, exp: now() + 3700 },
            { iat: now() - 3601, exp: now() - 1 },
            { exp: now() + 7200 },
            { iat: now() + 0.5 },
            { nbf: now() + 10 },
            { nbf: 'bad' },
          ])
            variants.push({ ...claims(), ...override });
          const bad = [
            undefined,
            '',
            12,
            {},
            'garbage',
            ...(await Promise.all(variants.map((value) => sign(value)))),
          ];
          const token = await sign(claims());
          const [header, body, signature] = token.split('.');
          bad.push(
            `${header}.${Buffer.from(JSON.stringify({ ...claims(), sub: randomUUID() })).toString('base64url')}.${signature}`,
          );
          bad.push(
            await sign(claims(), generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey),
          );
          bad.push(await sign(claims(), keys.privateKey, 'RS512'));
          bad.push(`${Buffer.from('{"alg":"none"}').toString('base64url')}.${body}.`);
          const hsInput = `${Buffer.from('{"alg":"HS256"}').toString('base64url')}.${body}`;
          bad.push(
            `${hsInput}.${createHmac(
              'sha256',
              keys.publicKey.export({ type: 'spki', format: 'pem' }),
            )
              .update(hsInput)
              .digest('base64url')}`,
          );
          for (const value of bad) {
            const before = ios.map((io) => io.sockets.sockets.size);
            await denied(bases[0], value);
            assert.deepEqual(
              ios.map((io) => io.sockets.sockets.size),
              before,
            );
            const response = await fetch(bases[1] + '/api/chat/conversations', {
              headers:
                value === undefined
                  ? {}
                  : {
                      authorization: `Bearer ${typeof value === 'string' ? value : JSON.stringify(value)}`,
                    },
            });
            assert.equal(response.status, 401);
            const error = (await response.json()).error;
            assert.equal(error.code, 'UNAUTHENTICATED');
            assert.match(error.requestId, /^[a-f0-9-]{36}$/);
          }
          await denied(bases[0] + '?token=' + encodeURIComponent(accessToken), undefined);
        },
      );
      await t.test(
        'health public, business HTTP authenticates and ignores query tokens',
        async () => {
          for (const base of bases) {
            for (const path of ['/health/live', '/health/ready', '/api/chat/health'])
              assert.equal((await fetch(base + path)).status, 200);
            for (const [path, method] of [
              ['/api/chat/conversations', 'GET'],
              ['/api/chat/conversations', 'POST'],
              [`/api/chat/conversations/${randomUUID()}/messages`, 'GET'],
            ]) {
              assert.equal((await fetch(base + path, { method })).status, 401);
              const response = await fetch(base + path, {
                method,
                headers: { authorization: `Bearer ${accessToken}` },
              });
              assert.equal(
                response.status,
                method === 'POST' ? 400 : path.endsWith('/messages') ? 404 : 200,
              );
            }
            assert.equal(
              (
                await fetch(
                  base + '/api/chat/conversations?token=' + encodeURIComponent(accessToken),
                )
              ).status,
              401,
            );
          }
        },
      );
      await t.test(
        'expiry emits auth:expired before disconnect and expired token cannot reconnect',
        async () => {
          for (const base of bases) {
            const exp = now() + 2;
            const token = await sign({ ...claims(), sub: user.id, iat: exp - 3600, exp });
            const socket = socketAt(base, token);
            sockets.push(socket);
            await connect(socket);
            const order = [];
            socket.on('auth:expired', () => order.push('expired'));
            const disconnected = once(socket, 'disconnect');
            await disconnected;
            order.push('disconnect');
            assert.deepEqual(order, ['expired', 'disconnect']);
            assert.equal(socket.connected, false);
            await denied(base, token);
            assert.equal(
              (
                await fetch(base + '/api/chat/conversations', {
                  headers: { authorization: `Bearer ${token}` },
                })
              ).status,
              401,
            );
          }
        },
      );
      await t.test('packet guard closes an expired socket even before the timer runs', async () => {
        const exp = now() + 30;
        const socket = socketAt(bases[0], await sign({ ...claims(), iat: exp - 3600, exp }));
        sockets.push(socket);
        await connect(socket);
        const serverSocket = ios[0].sockets.sockets.get(socket.id);
        let handled = false;
        // A test-only handler observes whether a future business handler could run.
        serverSocket.on('test:protected', () => {
          handled = true;
        });
        const disconnected = once(socket, 'disconnect');
        let notified = false;
        socket.on('auth:expired', () => {
          notified = true;
        });
        const original = Date.now;
        Date.now = () => exp * 1000;
        try {
          socket.emit('test:protected');
          await disconnected;
          assert.equal(handled, false);
          assert.equal(notified, true);
        } finally {
          Date.now = original;
        }
      });
      await t.test('duplicate Authorization headers are refused', async () => {
        await new Promise((resolve, reject) => {
          const req = httpRequest(
            bases[0] + '/api/chat/conversations',
            {
              headers: [
                'Host',
                new URL(bases[0]).host,
                'Authorization',
                'Bearer ' + accessToken,
                'Authorization',
                'Bearer ' + accessToken,
              ],
            },
            (res) => {
              res.resume();
              try {
                assert.equal(res.statusCode, 401);
                resolve();
              } catch (error) {
                reject(error);
              }
            },
          );
          req.on('error', reject);
          req.end();
        });
      });
      await t.test('client disconnect clears expiration timer and leaves no socket', async () => {
        const exp = now() + 2;
        const socket = socketAt(bases[0], await sign({ ...claims(), iat: exp - 3600, exp }));
        await connect(socket);
        const serverSocket = ios[0].sockets.sockets.get(socket.id);
        const ended = once(serverSocket, 'disconnect');
        socket.close();
        await ended;
        assert.equal(ios[0].sockets.sockets.has(socket.id), false);
        await delay(2100);
      });
    } finally {
      for (const socket of sockets) socket.close();
      for (const io of ios) await new Promise((resolve) => io.close(resolve));
      for (const server of servers)
        if (server.listening) await new Promise((resolve) => server.close(resolve));
      for (const redis of clients) if (redis.isOpen) await redis.quit();
      await pool?.end();
      for (const name of containers.reverse()) docker('rm', '-f', name);
    }
  },
);
