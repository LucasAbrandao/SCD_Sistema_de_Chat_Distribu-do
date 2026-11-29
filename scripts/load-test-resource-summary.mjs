import { readFileSync, writeFileSync } from 'node:fs';
const [input, output, resultFile] = process.argv.slice(2);
const lines = readFileSync(input, 'utf8').split('\n');
let window;
try {
  const result = JSON.parse(readFileSync(resultFile, 'utf8'));
  window = [Date.parse(result.windowStartUtc), Date.parse(result.windowEndUtc)];
} catch {
  /* Partial runs may lack a completed window. */
}
const units = {
  B: 1,
  KiB: 1024,
  MiB: 1024 ** 2,
  GiB: 1024 ** 3,
  TiB: 1024 ** 4,
  kB: 1000,
  MB: 1000 ** 2,
  GB: 1000 ** 3,
  TB: 1000 ** 4,
};
let time,
  errors = 0;
const samples = [];
for (const line of lines) {
  if (!line) continue;
  if (/^\d{4}-\d\d-\d\dT/.test(line)) {
    time = Date.parse(line);
    continue;
  }
  const match = line.match(/^(\S+)\s+([\d.]+)%\s+([\d.]+)([A-Za-z]+)\s*\//);
  if (!match || !units[match[4]] || !Number.isFinite(time)) {
    errors++;
    continue;
  }
  samples.push({
    time,
    name: match[1],
    cpu: Number(match[2]),
    memory: Number(match[3]) * units[match[4]],
  });
}
const describe = (values) =>
  values.length
    ? {
        n: values.length,
        mean: values.reduce((a, b) => a + b, 0) / values.length,
        max: Math.max(...values),
      }
    : { n: 0, mean: null, max: null };
function summarize(rows) {
  const services = {},
    seconds = new Map();
  for (const row of rows) {
    const entry = (services[row.name] ??= []);
    entry.push(row);
    const key = Math.floor(row.time / 1000);
    const total = seconds.get(key) ?? { cpu: 0, memory: 0, names: new Set() };
    if (total.names.has(row.name)) continue;
    total.names.add(row.name);
    total.cpu += row.cpu;
    total.memory += row.memory;
    seconds.set(key, total);
  }
  const count = Object.keys(services).length;
  const complete = [...seconds.values()].filter((v) => v.names.size === count);
  return {
    services: Object.fromEntries(
      Object.entries(services).map(([name, values]) => [
        name,
        {
          cpuPercent: describe(values.map((v) => v.cpu)),
          memoryBytes: describe(values.map((v) => v.memory)),
        },
      ]),
    ),
    total: {
      cpuPercent: describe(complete.map((v) => v.cpu)),
      memoryBytes: describe(complete.map((v) => v.memory)),
      incompleteSeconds: seconds.size - complete.length,
    },
  };
}
writeFileSync(
  output,
  JSON.stringify(
    {
      errors,
      units: 'Docker CPU percent; container memory bytes',
      global: summarize(samples),
      window: window?.every(Number.isFinite)
        ? summarize(samples.filter((s) => s.time >= window[0] && s.time < window[1]))
        : null,
    },
    null,
    2,
  ) + '\n',
);
