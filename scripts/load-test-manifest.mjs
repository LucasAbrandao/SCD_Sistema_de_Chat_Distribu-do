import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';

const command = (program, args) =>
  execFileSync(program, args, { encoding: 'utf8', timeout: 10000 }).trim();
const files = command('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'])
  .split('\0')
  .filter(
    (file) =>
      /^(apps|services|packages|scripts|tests|infra)\//.test(file) ||
      /^(compose\.yaml|Dockerfile|package(-lock)?\.json|\.dockerignore)$/.test(file),
  );
const hashes = {};
for (const file of files.sort()) {
  try {
    hashes[file] = createHash('sha256').update(readFileSync(file)).digest('hex');
  } catch {
    hashes[file] = null;
  }
}
const result = {
  schema: 1,
  utc: new Date().toISOString(),
  head: command('git', ['rev-parse', 'HEAD']),
  gitStatus: command('git', ['status', '--short']),
  hashes,
  project: process.env.LOAD_PROJECT,
  port: Number(process.env.LOAD_PORT),
  chatReplicas: Number(process.env.LOAD_CHAT_REPLICAS || 2),
  authReplicas: 2,
  versions: {
    node: process.version,
    npm: command('npm', ['--version']),
    docker: command('docker', ['version', '--format', '{{.Server.Version}}']),
    compose: command('docker', ['compose', 'version', '--short']),
  },
  host: {
    platform: os.platform(),
    release: os.release(),
    arch: os.arch(),
    cpus: os.cpus().length,
    memoryBytes: os.totalmem(),
  },
  dockerVm: JSON.parse(
    command('docker', ['info', '--format', '{"cpus":{{.NCPU}},"memoryBytes":{{.MemTotal}}}']),
  ),
  limitsSeconds: {
    build: 300,
    up: 300,
    convergence: 90,
    http: 30,
    handshake: 15,
    ack: 5,
    drain: Number(process.env.LOAD_DRAIN_MS || 15000) / 1000,
    audit: 60,
    teardown: 120,
    watchdog: 600,
  },
};
writeFileSync(process.argv[2], JSON.stringify(result, null, 2) + '\n', { mode: 0o600 });
