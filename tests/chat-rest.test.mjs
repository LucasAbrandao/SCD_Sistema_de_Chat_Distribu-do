import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { SignJWT } from 'jose';
import { mkdtemp, mkdir, cp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { createApp } from '../services/auth/dist/transport/app.js';
import { createAuthentication } from '../services/auth/dist/application/authentication.js';
import { createChatApp } from '../services/chat/dist/transport/app.js';
import { createIdentityVerifier } from '../services/chat/dist/transport/identity.js';
import { Conversations } from '../services/chat/dist/application/conversations.js';
import { migrate } from '../scripts/migrate.mjs';

async function shortExpiry() {
  const remainder = Date.now() % 1000;
  if (remainder > 200) await delay(1000 - remainder);
  return Math.floor(Date.now() / 1000) + 1;
}
async function bounded(promise) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error('Espera controlada não foi alcançada')), 2000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

test('REST privado com PostgreSQL e Auth reais', { timeout: 120000 }, async (t) => {
  const name = `scdterra2i1-rest-${process.pid}-${Date.now()}`;
  const docker = (...args) =>
    execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const servers = [];
  let pool;
  try {
    docker(
      'run',
      '--rm',
      '-d',
      '--name',
      name,
      '-e',
      'POSTGRES_PASSWORD=isolated-test-only',
      '-p',
      '127.0.0.1::5432',
      'postgres:17.6-alpine',
    );
    for (let i = 0; ; i++) {
      try {
        docker('exec', name, 'pg_isready', '-U', 'postgres');
        break;
      } catch {
        if (i === 60) throw Error('pg_isready timeout');
        await delay(500);
      }
    }
    const port = docker('port', name, '5432/tcp').split(':').at(-1);
    pool = new pg.Pool({
      connectionString: `postgres://postgres:isolated-test-only@127.0.0.1:${port}/postgres`,
      connectionTimeoutMillis: 2000,
    });
    for (let i = 0; ; i++) {
      try {
        await pool.query('SELECT 1');
        break;
      } catch {
        if (i === 60) throw Error('TCP timeout');
        await delay(500);
      }
    }
    const temp = await mkdtemp(join(tmpdir(), 'scd-r1-upgrade-'));
    try {
      for (const service of ['auth', 'chat']) {
        await mkdir(join(temp, service), { recursive: true });
        await cp(
          new URL(`../services/${service}/migrations/`, import.meta.url),
          join(temp, service, 'migrations'),
          { recursive: true },
        );
      }
      await rm(join(temp, 'chat/migrations/002_conversations_messages.sql'));
      await migrate(pool, pathToFileURL(temp + '/'));
      await pool.query(
        "INSERT INTO auth.users VALUES ('00000000-0000-4000-8000-000000000001','legacy_user','legacy_hash')",
      );
      await migrate(pool);
      await migrate(pool);
      assert.equal(
        (await pool.query("SELECT password_hash FROM auth.users WHERE username='legacy_user'"))
          .rows[0].password_hash,
        'legacy_hash',
      );
      assert.equal((await pool.query('SELECT * FROM public.scd_migrations')).rowCount, 4);
    } finally {
      await rm(temp, { recursive: true, force: true });
    }
    const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
    async function start(app) {
      const s = app.listen(0, '127.0.0.1');
      servers.push(s);
      await once(s, 'listening');
      return `http://127.0.0.1:${s.address().port}`;
    }
    const auth = await start(createApp(pool, true, createAuthentication(keys.privateKey)));
    const users = [];
    for (const username of ['alice_rest', 'bob_rest', 'eve_rest']) {
      const input = { username, password: 'fictional rest password' };
      let r = await fetch(auth + '/api/auth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      });
      assert.equal(r.status, 201);
      const user = await r.json();
      r = await fetch(auth + '/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      });
      assert.equal(r.status, 200);
      users.push({ ...user, token: (await r.json()).accessToken });
    }
    const bases = [];
    for (let i = 0; i < 2; i++)
      bases.push(
        await start(
          createChatApp(
            createIdentityVerifier(keys.publicKey),
            async () => {},
            new Conversations(pool),
            auth,
          ),
        ),
      );
    const call = (base, path, user, body) =>
      fetch(base + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          authorization: `Bearer ${user.token}`,
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    let conversation;
    await t.test('criações simultâneas em ordem inversa são atômicas', async () => {
      const replies = await Promise.all(
        Array.from({ length: 12 }, (_, i) =>
          call(bases[i % 2], '/api/chat/conversations', users[i % 2], {
            type: 'private',
            participantIds: i % 2 ? [users[1].id, users[0].id] : [users[0].id, users[1].id],
          }),
        ),
      );
      assert.equal(replies.filter((r) => r.status === 201).length, 1);
      assert.equal(replies.filter((r) => r.status === 200).length, 11);
      const bodies = await Promise.all(replies.map((r) => r.json()));
      assert.equal(new Set(bodies.map((b) => b.id)).size, 1);
      conversation = bodies[0];
      assert.equal(
        (
          await pool.query('SELECT * FROM chat.conversation_members WHERE conversation_id=$1', [
            conversation.id,
          ])
        ).rowCount,
        2,
      );
    });
    await t.test('autorização, paginação bigint e entradas inválidas', async () => {
      let r = await call(bases[0], '/api/chat/conversations', users[2]);
      assert.deepEqual((await r.json()).items, []);
      r = await call(bases[0], `/api/chat/conversations/${conversation.id}/messages`, users[2]);
      assert.equal(r.status, 403);
      r = await call(bases[0], `/api/chat/conversations/${randomUUID()}/messages`, users[0]);
      assert.equal(r.status, 404);
      await pool.query(
        "INSERT INTO chat.messages(id,conversation_id,sender_id,client_message_id,content,position) SELECT gen_random_uuid(),$1,$2,gen_random_uuid(),'texto',9007199254740992 + n FROM generate_series(1,105) n",
        [conversation.id, users[0].id],
      );
      const positions = [];
      let cursor = '0';
      do {
        r = await call(
          bases[0],
          `/api/chat/conversations/${conversation.id}/messages?after=${cursor}&limit=20`,
          users[0],
        );
        assert.equal(r.status, 200);
        const page = await r.json();
        positions.push(...page.items.map((m) => m.position));
        cursor = page.nextCursor;
      } while (cursor);
      assert.equal(positions.length, 105);
      assert.equal(new Set(positions).size, 105);
      assert.equal(positions[0], '9007199254740993');
      for (const path of [
        '/api/chat/conversations?limit=01',
        '/api/chat/conversations?limit=1&limit=2',
        '/api/chat/conversations?extra=1',
        `/api/chat/conversations/${conversation.id}/messages?after=9223372036854775808`,
        '/api/chat/conversations/%ZZ/messages',
      ]) {
        r = await call(bases[0], path, users[0]);
        assert.equal(r.status, 400, path);
      }
      for (const [body, contentType] of [
        [Buffer.from('{bad'), 'application/json'],
        [Buffer.from('x'.repeat(17000)), 'application/json'],
        [Buffer.from([0xff]), 'application/json'],
        [Buffer.from('{}', 'utf16le'), 'application/json;charset=utf-16le'],
      ]) {
        r = await fetch(bases[0] + '/api/chat/conversations', {
          method: 'POST',
          headers: { authorization: `Bearer ${users[0].token}`, 'content-type': contentType },
          body,
        });
        assert.equal(r.status, 400);
      }
      for (const body of [
        { type: 'private', participantIds: [users[0].id, users[0].id] },
        { type: 'private', participantIds: [users[0].id, randomUUID()] },
        { type: 'private', participantIds: [users[0].id, users[1].id], extra: 1 },
      ]) {
        r = await call(bases[0], '/api/chat/conversations', users[0], body);
        assert.equal(r.status, 400);
      }
    });
    await t.test('paginação de mais de cem conversas sem lacunas', async () => {
      const ids = Array.from({ length: 105 }, () => randomUUID());
      for (const other of ids) {
        const pair = [users[1].id, other].sort();
        const id = randomUUID();
        await pool.query(
          "INSERT INTO chat.conversations(id,type,private_low,private_high) VALUES ($1,'private',$2,$3)",
          [id, ...pair],
        );
        await pool.query('INSERT INTO chat.conversation_members VALUES ($1,$2),($1,$3)', [
          id,
          ...pair,
        ]);
      }
      let cursor = null;
      const all = [];
      do {
        const r = await call(
          bases[0],
          '/api/chat/conversations?limit=20' + (cursor ? '&after=' + cursor : ''),
          users[1],
        );
        assert.equal(r.status, 200);
        const page = await r.json();
        all.push(...page.items.map((x) => x.id));
        cursor = page.nextCursor;
      } while (cursor);
      assert.equal(all.length, 106);
      assert.equal(new Set(all).size, 106);
      assert.deepEqual(all, [...all].sort());
      await pool.query('DELETE FROM chat.conversation_members WHERE conversation_id<>$1', [
        conversation.id,
      ]);
      await pool.query('DELETE FROM chat.conversations WHERE id<>$1', [conversation.id]);
    });
    await t.test('Auth inválido, corpo lento e expiração não criam registros', async () => {
      let mode = 'duplicate';
      let redirected = false;
      let entered;
      let release;
      let enteredPromise = new Promise((resolve) => (entered = resolve));
      let gate = new Promise((resolve) => (release = resolve));
      const fake = createServer((req, res) => {
        req.resume();
        if (req.url === '/redirect-target') {
          redirected = true;
          res.writeHead(500);
          res.end();
          return;
        }
        if (mode === 'unexpected') {
          res.writeHead(201, { 'content-type': 'application/json' });
          res.end(
            JSON.stringify({
              users: [
                { id: users[0].id, username: users[0].username },
                { id: users[2].id, username: users[2].username },
              ],
              missingIds: [],
            }),
          );
          return;
        }
        if (mode === 'redirect') {
          res.writeHead(302, { location: '/redirect-target' });
          res.end();
          return;
        }
        res.writeHead(200, { 'content-type': 'application/json' });
        if (mode === 'status') {
          res.destroy();
          return;
        }
        if (mode === 'incomplete') {
          res.end(JSON.stringify({ users: [], missingIds: [] }));
          return;
        }
        if (mode === 'invalidjson') {
          res.end('{');
          return;
        }
        if (mode === 'missing') {
          res.end(
            JSON.stringify({
              users: [{ id: users[0].id, username: users[0].username }],
              missingIds: [users[2].id],
            }),
          );
          return;
        }
        if (mode === 'slow') {
          res.write('{');
          setTimeout(() => res.end('}'), 2400);
          return;
        }
        if (mode === 'gated') {
          entered();
          gate.then(() =>
            res.end(
              JSON.stringify({
                users: [
                  { id: users[0].id, username: users[0].username },
                  { id: users[2].id, username: users[2].username },
                ],
                missingIds: [],
              }),
            ),
          );
          return;
        }
        res.end(
          JSON.stringify({
            users: [
              { id: users[0].id, username: users[0].username },
              { id: users[0].id, username: users[0].username },
            ],
            missingIds: [],
          }),
        );
      });
      fake.listen(0, '127.0.0.1');
      servers.push(fake);
      await once(fake, 'listening');
      const base = await start(
        createChatApp(
          createIdentityVerifier(keys.publicKey),
          async () => {},
          new Conversations(pool),
          `http://127.0.0.1:${fake.address().port}`,
        ),
      );
      const body = { type: 'private', participantIds: [users[0].id, users[2].id] };
      let r = await call(base, '/api/chat/conversations', users[0], body);
      assert.equal(r.status, 503);
      for (mode of ['status', 'unexpected', 'incomplete', 'invalidjson']) {
        r = await call(base, '/api/chat/conversations', users[0], body);
        assert.equal(r.status, 503);
      }
      mode = 'redirect';
      r = await call(base, '/api/chat/conversations', users[0], body);
      assert.equal(r.status, 503);
      assert.equal(redirected, false);
      mode = 'missing';
      r = await call(base, '/api/chat/conversations', users[0], body);
      assert.equal(r.status, 400);
      mode = 'slow';
      const begun = Date.now();
      r = await call(base, '/api/chat/conversations', users[0], body);
      assert.equal(r.status, 503);
      assert.ok(Date.now() - begun < 2300);
      const groupBody = {
        type: 'group',
        name: 'Falha Auth',
        participantIds: [users[0].id, users[2].id],
      };
      for (mode of [
        'duplicate',
        'status',
        'unexpected',
        'incomplete',
        'invalidjson',
        'redirect',
        'slow',
      ]) {
        r = await call(base, '/api/chat/conversations', users[0], groupBody);
        assert.equal(r.status, 503, mode);
      }
      mode = 'missing';
      r = await call(base, '/api/chat/conversations', users[0], groupBody);
      assert.equal(r.status, 400);
      const offline = await start(
        createChatApp(
          createIdentityVerifier(keys.publicKey),
          async () => {},
          new Conversations(pool),
          'http://127.0.0.1:1',
        ),
      );
      assert.equal(
        (await call(offline, '/api/chat/conversations', users[0], groupBody)).status,
        503,
      );
      mode = 'gated';
      const exp = await shortExpiry();
      const token = await new SignJWT({
        sub: users[0].id,
        iss: 'scd-auth',
        aud: 'scd-chat',
        iat: exp - 3600,
        exp,
      })
        .setProtectedHeader({ alg: 'RS256' })
        .sign(keys.privateKey);
      const pending = call(base, '/api/chat/conversations', { token }, body);
      try {
        await bounded(enteredPromise);
        assert.ok(Date.now() < exp * 1000);
        await delay(Math.max(0, exp * 1000 - Date.now() + 20));
      } finally {
        release();
      }
      r = await pending;
      assert.equal(r.status, 401);
      assert.equal(
        (await pool.query('SELECT count(*)::int AS n FROM chat.conversations')).rows[0].n,
        1,
      );
    });
    await t.test('expiração durante constraints adiadas antes do commit faz rollback', async () => {
      await pool.query(`CREATE FUNCTION chat.test_commit_delay() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_sleep(1.2); RETURN NEW; END $$;
        CREATE CONSTRAINT TRIGGER test_commit_delay AFTER INSERT ON chat.conversations DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION chat.test_commit_delay()`);
      try {
        const exp = await shortExpiry();
        const token = await new SignJWT({
          sub: users[0].id,
          iss: 'scd-auth',
          aud: 'scd-chat',
          iat: exp - 3600,
          exp,
        })
          .setProtectedHeader({ alg: 'RS256' })
          .sign(keys.privateKey);
        const r = await call(
          bases[0],
          '/api/chat/conversations',
          { token },
          { type: 'private', participantIds: [users[0].id, users[2].id] },
        );
        assert.equal(r.status, 401);
        assert.equal(
          (await pool.query('SELECT count(*)::int AS n FROM chat.conversations')).rows[0].n,
          1,
        );
      } finally {
        await pool.query(
          'DROP TRIGGER test_commit_delay ON chat.conversations; DROP FUNCTION chat.test_commit_delay()',
        );
      }
    });
    await t.test('resultado tardio de commit durável é recuperado idempotentemente', async () => {
      const delayedPool = {
        connect: async () => {
          const client = await pool.connect();
          return {
            query: async (...args) => {
              const result = await client.query(...args);
              if (args[0] === 'COMMIT') await delay(1300);
              return result;
            },
            release: (...args) => client.release(...args),
          };
        },
      };
      const base = await start(
        createChatApp(
          createIdentityVerifier(keys.publicKey),
          async () => {},
          new Conversations(delayedPool),
          auth,
        ),
      );
      const exp = await shortExpiry();
      const token = await new SignJWT({
        sub: users[0].id,
        iss: 'scd-auth',
        aud: 'scd-chat',
        iat: exp - 3600,
        exp,
      })
        .setProtectedHeader({ alg: 'RS256' })
        .sign(keys.privateKey);
      const body = { type: 'private', participantIds: [users[0].id, users[2].id] };
      let r = await call(base, '/api/chat/conversations', { token }, body);
      assert.equal(r.status, 401);
      const pair = [users[0].id, users[2].id].sort();
      const stored = await pool.query(
        'SELECT id FROM chat.conversations WHERE private_low=$1 AND private_high=$2',
        pair,
      );
      assert.equal(stored.rowCount, 1);
      r = await call(bases[0], '/api/chat/conversations', users[0], body);
      assert.equal(r.status, 200);
      assert.equal((await r.json()).id, stored.rows[0].id);
      await pool.query('DELETE FROM chat.conversation_members WHERE conversation_id=$1', [
        stored.rows[0].id,
      ]);
      await pool.query('DELETE FROM chat.conversations WHERE id=$1', [stored.rows[0].id]);
    });
    await t.test('statement timeout cancela SQL e a sessão é descartada', async () => {
      await pool.query(`CREATE FUNCTION chat.test_statement_delay() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_sleep(2.2); RETURN NEW; END $$;
        CREATE TRIGGER test_statement_delay BEFORE INSERT ON chat.conversations FOR EACH ROW EXECUTE FUNCTION chat.test_statement_delay()`);
      try {
        const r = await call(bases[0], '/api/chat/conversations', users[0], {
          type: 'private',
          participantIds: [users[0].id, users[2].id],
        });
        assert.equal(r.status, 503);
        assert.equal(
          (await pool.query('SELECT count(*)::int AS n FROM chat.conversations')).rows[0].n,
          1,
        );
        assert.equal((await call(bases[0], '/api/chat/conversations', users[0])).status, 200);
      } finally {
        await pool.query(
          'DROP TRIGGER test_statement_delay ON chat.conversations; DROP FUNCTION chat.test_statement_delay()',
        );
      }
    });
    await t.test('timeout de cliente destrói conexão com consulta pendente', async () => {
      const limited = new pg.Pool({
        connectionString: `postgres://postgres:isolated-test-only@127.0.0.1:${port}/postgres`,
        max: 1,
        connectionTimeoutMillis: 2000,
        query_timeout: 100,
      });
      await pool.query(`CREATE FUNCTION chat.test_client_delay() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN PERFORM pg_sleep(1); RETURN NEW; END $$;
        CREATE TRIGGER test_client_delay BEFORE INSERT ON chat.conversations FOR EACH ROW EXECUTE FUNCTION chat.test_client_delay()`);
      try {
        const base = await start(
          createChatApp(
            createIdentityVerifier(keys.publicKey),
            async () => {},
            new Conversations(limited),
            auth,
          ),
        );
        const r = await call(base, '/api/chat/conversations', users[0], {
          type: 'private',
          participantIds: [users[0].id, users[2].id],
        });
        assert.equal(r.status, 503);
        await delay(1200);
        assert.equal(
          (await pool.query('SELECT count(*)::int AS n FROM chat.conversations')).rows[0].n,
          1,
        );
        assert.equal((await call(base, '/api/chat/conversations', users[0])).status, 200);
      } finally {
        await limited.end();
        await pool.query(
          'DROP TRIGGER test_client_delay ON chat.conversations; DROP FUNCTION chat.test_client_delay()',
        );
      }
    });
    await t.test('espera pelo pool revalida expiração e mantém pool utilizável', async () => {
      const limited = new pg.Pool({
        connectionString: `postgres://postgres:isolated-test-only@127.0.0.1:${port}/postgres`,
        max: 1,
        connectionTimeoutMillis: 2000,
        query_timeout: 2000,
      });
      const held = await limited.connect();
      let released = false;
      try {
        let entered;
        const waiting = new Promise((resolve) => (entered = resolve));
        const observed = {
          connect: () => {
            entered();
            return limited.connect();
          },
        };
        const base = await start(
          createChatApp(
            createIdentityVerifier(keys.publicKey),
            async () => {},
            new Conversations(observed),
            auth,
          ),
        );
        const exp = await shortExpiry();
        const token = await new SignJWT({
          sub: users[0].id,
          iss: 'scd-auth',
          aud: 'scd-chat',
          iat: exp - 3600,
          exp,
        })
          .setProtectedHeader({ alg: 'RS256' })
          .sign(keys.privateKey);
        const pending = call(base, '/api/chat/conversations', { token });
        await bounded(waiting);
        assert.ok(Date.now() < exp * 1000);
        await delay(Math.max(0, exp * 1000 - Date.now() + 20));
        held.release();
        released = true;
        const response = await pending;
        assert.equal(response.status, 401);
        assert.equal((await call(base, '/api/chat/conversations', users[0])).status, 200);
      } finally {
        if (!released) held.release();
        await limited.end();
      }
    });
    await t.test('lock com timeout e expiração faz rollback sem registros parciais', async () => {
      const locker = await pool.connect();
      try {
        await locker.query('BEGIN');
        await locker.query('LOCK TABLE chat.conversations IN ACCESS EXCLUSIVE MODE');
        const body = { type: 'private', participantIds: [users[0].id, users[2].id] };
        let r = await call(bases[0], '/api/chat/conversations', users[0], body);
        assert.equal(r.status, 503);
        await locker.query('ROLLBACK');
        for (const [path, requestBody] of [
          ['/api/chat/conversations', body],
          ['/api/chat/conversations', undefined],
          [`/api/chat/conversations/${conversation.id}/messages`, undefined],
        ]) {
          await locker.query('BEGIN');
          await locker.query('LOCK TABLE chat.conversations IN ACCESS EXCLUSIVE MODE');
          let entered;
          const waiting = new Promise((resolve) => (entered = resolve));
          const observed = {
            connect: async () => {
              const client = await pool.connect();
              return {
                query: (...args) => {
                  if (
                    /INSERT INTO chat.conversations|FROM chat.conversation_members own|FROM chat.conversations WHERE id=/.test(
                      String(args[0]),
                    )
                  )
                    entered();
                  return client.query(...args);
                },
                release: (...args) => client.release(...args),
              };
            },
          };
          const base = await start(
            createChatApp(
              createIdentityVerifier(keys.publicKey),
              async () => {},
              new Conversations(observed),
              auth,
            ),
          );
          const exp = await shortExpiry();
          const token = await new SignJWT({
            sub: users[0].id,
            iss: 'scd-auth',
            aud: 'scd-chat',
            iat: exp - 3600,
            exp,
          })
            .setProtectedHeader({ alg: 'RS256' })
            .sign(keys.privateKey);
          const pending = call(base, path, { token }, requestBody);
          await bounded(waiting);
          assert.ok(Date.now() < exp * 1000);
          await delay(Math.max(0, exp * 1000 - Date.now() + 20));
          await locker.query('ROLLBACK');
          assert.equal((await pending).status, 401);
        }
      } finally {
        await locker.query('ROLLBACK');
        locker.release();
      }
      assert.equal(
        (await pool.query('SELECT count(*)::int AS n FROM chat.conversations')).rows[0].n,
        1,
      );
      assert.equal((await call(bases[0], '/api/chat/conversations', users[0])).status, 200);
    });
  } finally {
    for (const s of servers) await new Promise((resolve) => s.close(resolve));
    await pool?.end();
    try {
      docker('rm', '-f', name);
    } catch {
      /* Failure is handled by the surrounding retry or cleanup. */
    }
  }
});
