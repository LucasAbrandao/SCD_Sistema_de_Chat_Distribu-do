// Fresh, explicitly named Compose project; no existing resources or volumes are removed.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';

const project = process.env.COMPOSE_PROJECT_NAME,
  port = process.env.PORT,
  base = process.env.BASE_URL;
if (
  !project ||
  !/^[a-z0-9][a-z0-9_-]+$/.test(project) ||
  project === 'scd' ||
  !port ||
  !base ||
  !/^\d+$/.test(port) ||
  Number(port) < 1024 ||
  Number(port) > 65535 ||
  ![`http://localhost:${port}`, `http://127.0.0.1:${port}`].includes(base)
)
  throw Error(
    'Informe COMPOSE_PROJECT_NAME exclusivo, PORT livre e BASE_URL local correspondente.',
  );
const docker = (...args) =>
  execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
for (const kind of ['container', 'volume', 'network']) {
  const existing = docker(
    kind,
    'ls',
    '-q',
    '--filter',
    `label=com.docker.compose.project=${project}`,
  );
  assert.equal(existing, '', `Projeto ${project} já possui ${kind}; escolha outro nome.`);
}
// Compose can adopt a conventionally named resource even without its labels.
for (const [kind, name] of [
  ['volume', `${project}_postgres-data`],
  ['network', `${project}_default`],
  ...['postgres', 'redis', 'migrate', 'auth-1', 'auth-2', 'chat-1', 'chat-2', 'web', 'traefik'].map(
    (service) => ['container', `${project}-${service}-1`],
  ),
]) {
  if (spawnSync('docker', [kind, 'inspect', name], { stdio: 'ignore' }).status === 0)
    throw Error(`Recurso ${kind} ${name} já existe; escolha outro projeto.`);
}
const probe = createServer();
await new Promise((resolve, reject) =>
  probe.once('error', reject).listen(Number(port), '127.0.0.1', resolve),
);
await new Promise((resolve) => probe.close(resolve));
const artifacts = process.env.WEB_CHAT_ARTIFACTS || mkdtempSync(join(tmpdir(), 'scd-phase-two-'));
if (process.env.WEB_CHAT_ARTIFACTS) mkdirSync(artifacts);
const env = { ...process.env, WEB_CHAT_ARTIFACTS: artifacts };
const compose = (enabled, ...args) =>
  execFileSync('docker', ['compose', ...args], {
    env: { ...env, REGISTRATION_ENABLED: String(enabled) },
    stdio: 'inherit',
  });
try {
  execFileSync(process.execPath, ['tests/phase-one.mjs', '--keep-stack'], {
    env,
    stdio: 'inherit',
  });
  compose(true, 'up', '-d', '--wait', 'auth-1', 'auth-2');
  execFileSync(process.execPath, ['tests/web-chat.mjs'], {
    env: { ...env, REGISTRATION_ENABLED: 'true' },
    stdio: 'inherit',
  });
} finally {
  try {
    compose(false, 'up', '-d', '--wait', 'auth-1', 'auth-2');
  } finally {
    try {
      compose(false, 'down');
    } finally {
      if (!process.env.WEB_CHAT_ARTIFACTS) rmSync(artifacts, { recursive: true, force: true });
    }
  }
}
