import { spawn, execFileSync } from 'node:child_process';
import { createWriteStream, existsSync } from 'node:fs';
import { createInterface } from 'node:readline';

const [project, marker, output] = process.argv.slice(2);
const out = createWriteStream(output, { mode: 0o600 });
let child;
let stopped = false;
const stop = () => {
  stopped = true;
  if (child) {
    child.kill('SIGTERM');
    setTimeout(() => child.kill('SIGKILL'), 5000).unref();
  }
};
process.on('SIGTERM', stop);
while (!stopped && !existsSync(marker)) await new Promise((resolve) => setTimeout(resolve, 100));
if (!stopped) {
  const ids = execFileSync(
    'docker',
    ['container', 'ls', '--filter', `label=com.docker.compose.project=${project}`, '-q'],
    { encoding: 'utf8', timeout: 10000 },
  )
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  child = spawn('docker', ['stats', '--format', '{{.Name}} {{.CPUPerc}} {{.MemUsage}}', ...ids], {
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  const lines = createInterface({ input: child.stdout });
  lines.on('line', (line) => {
    const clean = line
      .replace(new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*[A-Za-z]`, 'g'), '')
      .trim();
    if (clean) out.write(`${new Date().toISOString()}\n${clean}\n`);
  });
  await new Promise((resolve) => child.once('close', resolve));
  if (!stopped) {
    out.write('stats sample failed\n');
    process.exitCode = 1;
  }
}
out.end();
await new Promise((resolve) => out.once('finish', resolve));
