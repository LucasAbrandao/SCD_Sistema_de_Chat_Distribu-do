// Integration against an explicitly isolated project; never removes volumes.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verifyWeb } from './web-session.mjs';
const project = process.env.COMPOSE_PROJECT_NAME,
  base = process.env.BASE_URL;
if (!project || project === 'scd' || !base || !process.env.PORT)
  throw new Error('Informe COMPOSE_PROJECT_NAME isolado, PORT e BASE_URL.');
const env = { ...process.env };
const compose = (enabled, ...args) =>
  execFileSync('docker', ['compose', ...args], {
    env: { ...env, REGISTRATION_ENABLED: String(enabled) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
const artifacts = mkdtempSync(join(tmpdir(), 'scd-phase-one-'));
const users = [0, 1].map(() => ({
  username: 'web_' + randomUUID().replaceAll('-', '').slice(0, 20),
  password: randomUUID(),
}));
const usersFile = join(artifacts, 'users.json');
writeFileSync(usersFile, JSON.stringify(users), { mode: 0o600 });
try {
  compose(false, 'up', '--build', '-d', '--wait', '--wait-timeout', '180');
  compose(true, 'up', '-d', '--wait', 'auth-1', 'auth-2');
  for (const credentials of users) {
    const r = await fetch(base + '/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(credentials),
    });
    assert.equal(r.status, 201);
  }
  compose(false, 'up', '-d', '--wait', 'auth-1', 'auth-2');
  compose(false, 'run', '--rm', 'migrate');
  compose(false, 'run', '--rm', 'migrate');
  compose(false, 'restart', 'postgres', 'auth-1', 'auth-2');
  compose(false, 'up', '-d', '--wait', '--wait-timeout', '180');
  execFileSync(process.execPath, ['tests/smoke.mjs'], {
    env: { ...env, SMOKE_USERS_FILE: usersFile },
    stdio: 'inherit',
  });
  // User APIs stay protected, with credentials absent from both public/internal results.
  const login = await fetch(base + '/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(users[0]),
  });
  assert.equal(login.status, 200);
  const session = await login.json();
  assert.equal((await fetch(base + '/api/auth/users')).status, 401);
  const listing = await fetch(base + '/api/auth/users?q=web_', {
    headers: { authorization: `Bearer ${session.accessToken}` },
  });
  assert.equal(listing.status, 200);
  for (const user of (await listing.json()).items)
    assert.deepEqual(Object.keys(user).sort(), ['id', 'username']);
  const probe = `let data='';for await(const c of process.stdin)data+=c;const {token,id}=JSON.parse(data);const url='http://localhost:3000/internal/users/resolve';if((await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({ids:[id]})})).status!==401)process.exit(1);const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify({ids:[id]})});const result=await r.json();if(r.status!==200||result.users[0].id!==id||Object.keys(result.users[0]).sort().join(',')!=='id,username')process.exit(1);`;
  for (const replica of ['auth-1', 'auth-2'])
    execFileSync(
      'docker',
      ['compose', 'exec', '-T', replica, 'node', '--input-type=module', '-e', probe],
      {
        env,
        input: JSON.stringify({ token: session.accessToken, id: session.user.id }),
        stdio: ['pipe', 'pipe', 'pipe'],
      },
    );
  await verifyWeb(base, users, artifacts);
  console.log(
    'OK: contas persistem após restart, migrações reexecutadas, busca/resolução protegidas nas duas Auth.',
  );
  console.log('Artefatos visuais temporários: ' + artifacts);
} finally {
  rmSync(usersFile, { force: true });
  compose(false, 'up', '-d', '--wait', 'auth-1', 'auth-2');
  if (!process.argv.includes('--keep-stack')) compose(false, 'down');
}
