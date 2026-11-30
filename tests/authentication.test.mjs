import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, createHmac, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import pg from 'pg';
import { SignJWT, decodeJwt, decodeProtectedHeader } from 'jose';
import { createTokenVerifier } from '@scd/security';
import { createApp } from '../services/auth/dist/transport/app.js';
import { createAuthentication } from '../services/auth/dist/application/authentication.js';
import { migrate } from '../scripts/migrate.mjs';
const keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
const authentication = createAuthentication(keys.privateKey);
const now = () => Math.floor(Date.now() / 1000);
const claims = () => ({
  sub: randomUUID(),
  iss: 'scd-auth',
  aud: 'scd-chat',
  iat: now(),
  exp: now() + 3600,
});
const sign = (payload, key = keys.privateKey, header = { alg: 'RS256' }) =>
  new SignJWT(payload).setProtectedHeader(header).sign(key);

test('RS256 verifier rejects adverse signatures, required and optional claims', async () => {
  const verify = createTokenVerifier(keys.publicKey);
  assert.match((await verify(await sign(claims()))).sub, /^[a-f0-9-]{36}$/);
  const variants = [];
  for (const field of ['sub', 'iss', 'aud', 'iat', 'exp']) {
    const value = claims();
    delete value[field];
    variants.push(value);
  }
  variants.push(
    ...[
      { sub: 'not-uuid' },
      { iss: 'other' },
      { aud: 'other' },
      { aud: ['scd-chat', 'other'] },
      { iat: String(now()) },
      { exp: String(now() + 3600) },
      { iat: now() + 100, exp: now() + 3700 },
      { iat: now() - 3600, exp: now() },
      { exp: now() + 7200 },
      { iat: now() + 0.5 },
      { nbf: now() + 100 },
      { nbf: 'ignore' },
      { exp: null },
      { sub: 12 },
    ].map((override) => ({ ...claims(), ...override })),
  );
  for (const payload of variants) await assert.rejects(verify(await sign(payload)));
  await assert.rejects(
    verify(await sign(claims(), generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey)),
  );
  const token = await sign(claims());
  const [header, body, signature] = token.split('.');
  await assert.rejects(
    verify(
      `${header}.${Buffer.from(JSON.stringify({ ...claims(), sub: randomUUID() })).toString('base64url')}.${signature}`,
    ),
  );
  await assert.rejects(verify(`${Buffer.from('{"alg":"none"}').toString('base64url')}.${body}.`));
  const hsHeader = Buffer.from('{"alg":"HS256"}').toString('base64url');
  const hsInput = `${hsHeader}.${body}`;
  const hsSig = createHmac('sha256', keys.publicKey.export({ type: 'spki', format: 'pem' }))
    .update(hsInput)
    .digest('base64url');
  await assert.rejects(verify(`${hsInput}.${hsSig}`));
  await assert.rejects(verify(await sign(claims(), keys.privateKey, { alg: 'RS512' })));
  const critical = await new SignJWT(claims())
    .setProtectedHeader({ alg: 'RS256', crit: ['custom'], custom: true })
    .sign(keys.privateKey, { crit: { custom: true } });
  await assert.rejects(verify(critical));
  const expiring = await sign({ ...claims(), iat: now() - 3599, exp: now() + 1 });
  await verify(expiring);
  await new Promise((resolve) => setTimeout(resolve, 1100));
  await assert.rejects(verify(expiring));
});

test(
  'R1 I2: real PostgreSQL and HTTP login, users and internal resolution',
  { timeout: 120000 },
  async (t) => {
    const name = `scd-authentication-${process.pid}-${Date.now()}`;
    const docker = (...args) =>
      execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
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
    let pool;
    let server;
    try {
      for (let attempt = 0; ; attempt++) {
        try {
          docker('exec', name, 'pg_isready', '-U', 'postgres');
          break;
        } catch {
          if (attempt === 60) throw new Error('DB startup timeout');
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }
      const port = docker('port', name, '5432/tcp').split(':').at(-1);
      pool = new pg.Pool({
        connectionString: `postgres://postgres:isolated-test-only@127.0.0.1:${port}/postgres`,
        connectionTimeoutMillis: 2000,
      });
      for (let attempt = 0; ; attempt++) {
        try {
          await pool.query('SELECT 1');
          await new Promise((resolve) => setTimeout(resolve, 500));
          await pool.query('SELECT 1');
          break;
        } catch {
          if (attempt === 60) throw new Error('TCP DB startup timeout');
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }
      await migrate(pool);
      await migrate(pool);
      server = createApp(pool, true, authentication).listen(0, '127.0.0.1');
      await once(server, 'listening');
      let base = `http://127.0.0.1:${server.address().port}`;
      async function request(path, body, token, method = body === undefined ? 'GET' : 'POST') {
        const response = await fetch(base + path, {
          method,
          headers: {
            'content-type': 'application/json',
            ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
        return {
          status: response.status,
          body: await response.json(),
          cache: response.headers.get('cache-control'),
        };
      }
      const input = { username: 'alice_login', password: '  fictional password 😀  ' };
      const user = (await request('/api/auth/register', input)).body;
      let token;
      await t.test(
        'login preserves password, issues required claims and allows concurrent sessions',
        async () => {
          const responses = await Promise.all(
            Array.from({ length: 4 }, () => request('/api/auth/login', input)),
          );
          for (const result of responses) {
            assert.equal(result.status, 200);
            assert.equal(result.cache, 'no-store');
            assert.deepEqual(Object.keys(result.body).sort(), [
              'accessToken',
              'expiresIn',
              'tokenType',
              'user',
            ]);
            assert.deepEqual(result.body.user, user);
            assert.equal(result.body.expiresIn, 3600);
            assert.equal(result.body.tokenType, 'Bearer');
            const payload = decodeJwt(result.body.accessToken);
            assert.deepEqual(Object.keys(payload).sort(), ['aud', 'exp', 'iat', 'iss', 'sub']);
            assert.equal(payload.sub, user.id);
            assert.equal(payload.exp - payload.iat, 3600);
            assert.equal(decodeProtectedHeader(result.body.accessToken).alg, 'RS256');
            await createTokenVerifier(keys.publicKey)(result.body.accessToken);
          }
          token = responses[0].body.accessToken;
          const wrong = await request('/api/auth/login', {
            ...input,
            password: input.password.trim(),
          });
          const absent = await request('/api/auth/login', {
            ...input,
            username: 'missing_account',
          });
          assert.equal(wrong.status, 401);
          assert.equal(absent.status, 401);
          assert.equal(wrong.body.error.message, absent.body.error.message);
          assert.equal(wrong.body.error.code, 'UNAUTHENTICATED');
          for (const invalid of [
            null,
            [],
            {},
            { ...input, extra: true },
            { ...input, username: 'ABC' },
            { ...input, password: 'short' },
            { ...input, password: '\ud800'.repeat(12) },
          ])
            assert.equal((await request('/api/auth/login', invalid)).status, 400);
        },
      );
      await t.test('login shares strict JSON UTF-8 and size validation', async () => {
        for (const [body, contentType] of [
          ['{broken', 'application/json'],
          [JSON.stringify({ ...input, password: 'x'.repeat(17000) }), 'application/json'],
          [JSON.stringify(input), 'text/plain'],
          [Buffer.from(JSON.stringify(input), 'utf16le'), 'application/json;charset=utf-16le'],
          [Buffer.from([0xff]), 'application/json'],
        ]) {
          const response = await fetch(base + '/api/auth/login', {
            method: 'POST',
            headers: { 'content-type': contentType },
            body,
          });
          assert.equal(response.status, 400);
          assert.equal((await response.json()).error.code, 'VALIDATION_ERROR');
        }
      });
      await t.test(
        'protected endpoints reject absent/adverse tokens, even future nbf',
        async () => {
          const bad = [
            'invalid',
            await sign({ ...claims(), exp: now() - 1, iat: now() - 3601 }),
            await sign({ ...claims(), nbf: now() + 100 }),
            await sign({ ...claims(), aud: 'wrong' }),
          ];
          for (const value of [undefined, ...bad]) {
            for (const [path, body] of [
              ['/api/auth/users', undefined],
              ['/internal/users/resolve', { ids: [user.id] }],
            ]) {
              const result = await request(path, body, value);
              assert.equal(result.status, 401);
              assert.equal(result.body.error.code, 'UNAUTHENTICATED');
            }
          }
          const queryToken = await request('/api/auth/users?token=not-a-token');
          assert.equal(queryToken.status, 401);
        },
      );
      await t.test(
        'literal prefixes, UUID ordering, exclusive cursor and exact nextCursor',
        async () => {
          for (const username of ['pre_one', 'pre_two', 'prexthree', 'zebra'])
            assert.equal((await request('/api/auth/register', { ...input, username })).status, 201);
          const literal = await request('/api/auth/users?q=pre_&limit=1', undefined, token);
          assert.equal(literal.status, 200);
          assert.equal(literal.body.items.length, 1);
          assert.equal(literal.body.nextCursor, literal.body.items[0].id);
          const next = await request(
            `/api/auth/users?q=pre_&limit=1&after=${literal.body.nextCursor}`,
            undefined,
            token,
          );
          assert.equal(next.body.items.length, 1);
          assert.equal(next.body.nextCursor, null);
          assert.ok(next.body.items[0].id > literal.body.items[0].id);
          assert.ok(
            [...literal.body.items, ...next.body.items].every(
              (row) =>
                row.username.startsWith('pre_') && Object.keys(row).sort().join() === 'id,username',
            ),
          );
          const all = (await request('/api/auth/users', undefined, token)).body;
          assert.equal(all.items.length, 5);
          assert.equal(all.nextCursor, null);
          assert.deepEqual(
            all.items.map((row) => row.id),
            all.items.map((row) => row.id).sort(),
          );
          assert.deepEqual((await request('/api/auth/users?q=nomatch', undefined, token)).body, {
            items: [],
            nextCursor: null,
          });
          for (const query of [
            'limit=0',
            'limit=101',
            'limit=01',
            'limit=1.5',
            'limit=',
            'q=%25',
            'q=UPPER',
            'q=' + 'a'.repeat(33),
            'after=no',
            'after=',
            'extra=1',
            'q=pre&q=pre',
            'limit=1&limit=2',
            'after=' + user.id + '&after=' + user.id,
            'q[x]=pre',
          ]) {
            assert.equal(
              (await request('/api/auth/users?' + query, undefined, token)).status,
              400,
              query,
            );
          }
          assert.equal(
            (await request('/api/auth/users?limit=100&q=', undefined, token)).status,
            200,
          );
        },
      );
      await t.test(
        'internal resolve validates unique UUIDs and returns public users/missingIds',
        async () => {
          const missing = randomUUID();
          assert.deepEqual(
            (
              await request(
                '/internal/users/resolve',
                { ids: [user.id.toUpperCase(), missing] },
                token,
              )
            ).body,
            { users: [user], missingIds: [missing] },
          );
          for (const body of [
            {},
            { ids: [] },
            { ids: ['bad'] },
            { ids: [user.id, user.id.toUpperCase()] },
            { ids: Array.from({ length: 101 }, randomUUID) },
            { ids: [user.id], extra: true },
            [],
          ])
            assert.equal((await request('/internal/users/resolve', body, token)).status, 400);
          const ids = Array.from({ length: 100 }, () => randomUUID());
          assert.deepEqual((await request('/internal/users/resolve', { ids }, token)).body, {
            users: [],
            missingIds: ids,
          });
        },
      );
      await t.test('dependency failure sanitizes login and protected user errors', async () => {
        await pool.end();
        const dead = new pg.Pool({
          connectionString: 'postgres://none:none@127.0.0.1:1/none',
          connectionTimeoutMillis: 100,
        });
        pool = dead;
        await new Promise((resolve) => server.close(resolve));
        server = createApp(dead, false, authentication).listen(0, '127.0.0.1');
        await once(server, 'listening');
        base = `http://127.0.0.1:${server.address().port}`;
        for (const [path, body] of [
          ['/api/auth/login', input],
          ['/api/auth/users', undefined],
          ['/internal/users/resolve', { ids: [user.id] }],
        ]) {
          const result = await request(path, body, token);
          assert.equal(result.status, 503);
          assert.equal(result.body.error.code, 'DEPENDENCY_UNAVAILABLE');
          assert.equal(JSON.stringify(result).includes(input.password), false);
        }
      });
    } finally {
      if (server) await new Promise((resolve) => server.close(resolve));
      await pool?.end();
      docker('rm', '-f', name);
    }
  },
);
