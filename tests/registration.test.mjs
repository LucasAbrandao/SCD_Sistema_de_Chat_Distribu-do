import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, cp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { once } from 'node:events';
import pg from 'pg';
import argon2 from 'argon2';
import { generateKeyPairSync } from 'node:crypto';
import { createAuthentication } from '../services/auth/dist/application/authentication.js';
const authentication = createAuthentication(
  generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey,
);
import { migrate } from '../scripts/migrate.mjs';
import { createApp } from '../services/auth/dist/transport/app.js';
import { provisionUsers } from '../scripts/provision-users.mjs';

// All destructive SQL is confined to this newly created disposable container.
test(
  'R1 I1: PostgreSQL real isolado, migrações, cadastro e provisionamento',
  { timeout: 120000 },
  async (t) => {
    const name = `scd-registration-${process.pid}-${Date.now()}`;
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
    const servers = [];
    let temporary;
    try {
      for (let attempt = 0; ; attempt++) {
        try {
          docker('exec', name, 'pg_isready', '-U', 'postgres');
          break;
        } catch {
          if (attempt === 60) throw new Error('PostgreSQL test startup timeout');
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
          break;
        } catch {
          if (attempt === 60) throw new Error('TCP DB startup timeout');
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }
      await t.test(
        'fresh, concurrent runners and reexecution preserve records and versions',
        async () => {
          await Promise.all([migrate(pool), migrate(pool)]);
          assert.equal((await pool.query('SELECT * FROM public.scd_migrations')).rowCount, 4);
          await pool.query(
            "INSERT INTO auth.users VALUES ('00000000-0000-4000-8000-000000000001','preserved','opaque-legacy-hash')",
          );
          await migrate(pool);
          assert.equal((await pool.query('SELECT * FROM auth.users')).rowCount, 1);
        },
      );
      await t.test('upgrade existing schemas without registry preserves data', async () => {
        // The previous release created schemas only; other objects must survive adoption.
        await pool.query(
          'DROP SCHEMA auth CASCADE; DROP SCHEMA chat CASCADE; DROP TABLE public.scd_migrations; CREATE SCHEMA auth; CREATE SCHEMA chat; CREATE TABLE chat.legacy_marker(id integer); INSERT INTO chat.legacy_marker VALUES (7)',
        );
        await migrate(pool);
        assert.deepEqual((await pool.query('SELECT * FROM chat.legacy_marker')).rows, [{ id: 7 }]);
        assert.equal((await pool.query('SELECT * FROM public.scd_migrations')).rowCount, 4);
      });
      await t.test(
        'unexpected incompatible users table is preserved and stops migration without recording success',
        async () => {
          await pool.query(
            "DROP TABLE auth.users; DROP SCHEMA chat CASCADE; DELETE FROM public.scd_migrations; CREATE TABLE auth.users(marker text); INSERT INTO auth.users VALUES ('legacy data')",
          );
          await assert.rejects(migrate(pool));
          assert.deepEqual((await pool.query('SELECT * FROM auth.users')).rows, [
            { marker: 'legacy data' },
          ]);
          assert.equal(
            (await pool.query("SELECT * FROM public.scd_migrations WHERE version='002_users.sql'"))
              .rowCount,
            0,
          );
          await pool.query('DROP TABLE auth.users');
          await migrate(pool);
        },
      );
      await t.test(
        'failed SQL rolls back DDL and version; checksum drift/missing/out-of-order stop safely',
        async () => {
          temporary = await mkdtemp(join(tmpdir(), 'scd-migrations-'));
          for (const service of ['auth', 'chat']) {
            await mkdir(join(temporary, service), { recursive: true });
            await cp(
              new URL(`../services/${service}/migrations/`, import.meta.url),
              join(temporary, service, 'migrations'),
              { recursive: true },
            );
          }
          const root = pathToFileURL(`${temporary}/`);
          const failure = join(temporary, 'auth/migrations/003_failure.sql');
          await writeFile(
            failure,
            'CREATE TABLE auth.must_rollback(id integer); SELECT * FROM auth.nonexistent;',
          );
          await assert.rejects(migrate(pool, root));
          assert.equal(
            (await pool.query("SELECT to_regclass('auth.must_rollback') AS name")).rows[0].name,
            null,
          );
          assert.equal(
            (
              await pool.query(
                "SELECT * FROM public.scd_migrations WHERE version='003_failure.sql'",
              )
            ).rowCount,
            0,
          );
          await writeFile(failure, 'CREATE TABLE auth.recovered(id integer);');
          await migrate(pool, root);
          await rm(failure);
          await assert.rejects(migrate(pool, root), /Missing applied/);
          await writeFile(failure, 'CREATE TABLE auth.recovered(id integer);');
          await writeFile(join(temporary, 'auth/migrations/000_early.sql'), 'SELECT 1;');
          await assert.rejects(migrate(pool, root), /Out-of-order/);
          await rm(join(temporary, 'auth/migrations/000_early.sql'));
          await writeFile(join(temporary, 'auth/migrations/002_users.sql'), 'SELECT 1;');
          await assert.rejects(migrate(pool, root), /changed/);
        },
      );
      async function start(enabled, selectedPool = pool) {
        const server = createApp(selectedPool, enabled, authentication).listen(0, '127.0.0.1');
        servers.push(server);
        await once(server, 'listening');
        return `http://127.0.0.1:${server.address().port}`;
      }
      const base = await start(true);
      const post = async (body, url = base, headers = { 'content-type': 'application/json' }) => {
        const response = await fetch(`${url}/api/auth/register`, {
          method: 'POST',
          headers,
          body: typeof body === 'string' ? body : JSON.stringify(body),
        });
        return { status: response.status, body: await response.json() };
      };
      const input = { username: 'alice_test', password: '  password ficticia  ' };
      await t.test(
        'valid registration returns only public fields and salted Argon2id verifies unchanged password',
        async () => {
          const response = await post(input);
          assert.equal(response.status, 201);
          assert.deepEqual(Object.keys(response.body).sort(), ['id', 'username']);
          assert.match(response.body.id, /^[0-9a-f-]{36}$/);
          const row = (
            await pool.query('SELECT * FROM auth.users WHERE username=$1', [input.username])
          ).rows[0];
          assert.match(row.password_hash, /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
          assert.equal(await argon2.verify(row.password_hash, input.password), true);
          assert.equal(await argon2.verify(row.password_hash, input.password.trim()), false);
          assert.equal(JSON.stringify(response.body).includes(input.password), false);
          const other = await post({ ...input, username: 'other_test' });
          assert.equal(other.status, 201);
          const hashes = (await pool.query('SELECT password_hash FROM auth.users')).rows;
          assert.equal(new Set(hashes.map((row) => row.password_hash)).size, hashes.length);
        },
      );
      await t.test(
        'validation rejects unknown fields, malformed/non-JSON/oversized bodies and boundaries; Unicode password preserved',
        async () => {
          const invalid = [
            null,
            [],
            {},
            { ...input, extra: 1 },
            { ...input, username: 'Abc' },
            { ...input, username: 'abc\n' },
            { ...input, username: 'ab' },
            { ...input, username: 'a'.repeat(33) },
            { ...input, username: ' abc ' },
            { ...input, password: 'x'.repeat(11) },
            { ...input, password: 'x'.repeat(129) },
            { ...input, password: 123 },
            { ...input, password: '😀'.repeat(6) },
            { ...input, password: '😀'.repeat(129) },
            { ...input, password: '\ud800'.repeat(12) },
            '{broken',
            JSON.stringify({ ...input, password: 'x'.repeat(17000) }),
          ];
          for (const entry of invalid) {
            const response = await post(entry);
            assert.equal(response.status, 400);
            assert.equal(response.body.error.code, 'VALIDATION_ERROR');
            assert.deepEqual(Object.keys(response.body.error).sort(), [
              'code',
              'message',
              'requestId',
            ]);
          }
          assert.equal((await post(input, base, { 'content-type': 'text/plain' })).status, 400);
          for (const [username, password] of [
            ['abc', 'x'.repeat(12)],
            ['a'.repeat(32), 'x'.repeat(128)],
            ['unicode', '😀'.repeat(12)],
          ])
            assert.equal((await post({ username, password })).status, 201);
        },
      );
      await t.test(
        'transport rejects non-UTF8 charset and invalid UTF8 bytes; valid replacement character is preserved',
        async () => {
          const valid = { username: 'encoding_test', password: 'fictional password' };
          const invalidRequests = [
            { body: Buffer.from(JSON.stringify(valid), 'utf16le'), charset: 'utf-16le' },
            {
              body: Buffer.concat([
                Buffer.from('{"username":"encoding_test","password":"fictional password'),
                Buffer.from([0xff]),
                Buffer.from('"}'),
              ]),
              charset: 'utf-8',
            },
          ];
          for (const request of invalidRequests) {
            const response = await fetch(`${base}/api/auth/register`, {
              method: 'POST',
              headers: { 'content-type': `application/json;charset=${request.charset}` },
              body: request.body,
            });
            assert.equal(response.status, 400);
            assert.equal((await response.json()).error.code, 'VALIDATION_ERROR');
          }
          assert.equal(
            (await pool.query("SELECT * FROM auth.users WHERE username='encoding_test'")).rowCount,
            0,
          );
          const password = 'valid replacement character \ufffd';
          assert.equal((await post({ ...valid, password })).status, 201);
          const row = (
            await pool.query("SELECT password_hash FROM auth.users WHERE username='encoding_test'")
          ).rows[0];
          assert.equal(await argon2.verify(row.password_hash, password), true);
        },
      );
      await t.test(
        'disabled by default and explicitly disabled reject without inserting',
        async () => {
          const disabled = await start();
          const before = (await pool.query('SELECT * FROM auth.users')).rowCount;
          assert.equal((await post({ ...input, username: 'blocked' }, disabled)).status, 403);
          assert.equal((await pool.query('SELECT * FROM auth.users')).rowCount, before);
          assert.equal((await post(input, await start(false))).body.error.code, 'FORBIDDEN');
        },
      );
      await t.test(
        'concurrent duplicate registrations produce exactly one user, others conflict',
        async () => {
          const results = await Promise.all(
            Array.from({ length: 8 }, () => post({ ...input, username: 'concurrent' })),
          );
          assert.equal(results.filter((r) => r.status === 201).length, 1);
          assert.equal(
            results.filter((r) => r.status === 409 && r.body.error.code === 'CONFLICT').length,
            7,
          );
          assert.equal(
            (await pool.query("SELECT * FROM auth.users WHERE username='concurrent'")).rowCount,
            1,
          );
        },
      );
      await t.test(
        'provision is repeatable, preserves existing credentials, respects disabled and validates whole file',
        async () => {
          const users = [
            { username: 'fixture_one', password: 'fictional password one' },
            { username: 'fixture_two', password: 'fictional password two' },
          ];
          assert.equal(
            (await provisionUsers(users, base)).filter((row) => row.status === 'created').length,
            2,
          );
          const before = (
            await pool.query(
              "SELECT * FROM auth.users WHERE username LIKE 'fixture_%' ORDER BY username",
            )
          ).rows;
          assert.equal(
            (
              await provisionUsers(
                users.map((row) => ({ ...row, password: 'different password' })),
                base,
              )
            ).filter((row) => row.status.startsWith('existing')).length,
            2,
          );
          assert.deepEqual(
            (
              await pool.query(
                "SELECT * FROM auth.users WHERE username LIKE 'fixture_%' ORDER BY username",
              )
            ).rows,
            before,
          );
          await assert.rejects(provisionUsers(users, await start(false)), /403/);
          await assert.rejects(provisionUsers([{ ...input, username: 'never_created' }, {}], base));
          assert.equal(
            (await pool.query("SELECT * FROM auth.users WHERE username='never_created'")).rowCount,
            0,
          );
          await assert.rejects(provisionUsers([input, input], base), /repetidos/);
        },
      );
      await t.test(
        'health and login validation remain intact; unavailable DB gives sanitized structured 503',
        async () => {
          for (const path of ['/health/live', '/health/ready', '/api/auth/health'])
            assert.equal((await fetch(base + path)).status, 200);
          assert.equal((await fetch(base + '/api/auth/login', { method: 'POST' })).status, 400);
          const unavailable = new pg.Pool({
            connectionString: 'postgres://none:none@127.0.0.1:1/none',
            connectionTimeoutMillis: 100,
          });
          try {
            const result = await post(
              { ...input, username: 'unavailable' },
              await start(true, unavailable),
            );
            assert.equal(result.status, 503);
            assert.equal(result.body.error.code, 'DEPENDENCY_UNAVAILABLE');
            assert.equal(JSON.stringify(result).includes(input.password), false);
            assert.equal(JSON.stringify(result).includes('INSERT'), false);
          } finally {
            await unavailable.end();
          }
        },
      );
    } finally {
      await Promise.all(servers.map((server) => new Promise((resolve) => server.close(resolve))));
      await pool?.end();
      if (temporary) await rm(temporary, { recursive: true, force: true });
      docker('rm', '-f', name);
    }
  },
);
