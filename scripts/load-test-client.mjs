import { randomBytes, randomUUID } from 'node:crypto';
import { performance, monitorEventLoopDelay } from 'node:perf_hooks';
import { writeFile } from 'node:fs/promises';
import { writeFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { io } from 'socket.io-client';
import { Accounting, percentiles } from './load-test-accounting.mjs';
import { schedule } from './load-test-schedule.mjs';
import { AbortPolicy } from './load-test-abort.mjs';
import { settlement, audit } from './load-test-lifecycle.mjs';

const run = promisify(execFile);
const base = process.env.LOAD_BASE_URL;
const output = process.env.LOAD_OUTPUT;
const groupsCount = Number(process.env.LOAD_GROUPS || 20);
const waves = Number(process.env.LOAD_WAVES || 24);
const interval = Number(process.env.LOAD_INTERVAL_MS || 5000);
const duration = waves * interval;
const drain = Number(process.env.LOAD_DRAIN_MS || 15000);
const negative = process.env.LOAD_NEGATIVE === '1';
const abortControl = process.env.LOAD_ABORT_CONTROL === '1';
if (
  !base ||
  !output ||
  !Number.isInteger(groupsCount) ||
  groupsCount < 2 ||
  !Number.isInteger(waves) ||
  waves < 1 ||
  !Number.isInteger(interval) ||
  interval < 1 ||
  !Number.isInteger(drain) ||
  drain < 1
)
  throw Error('invalid load test configuration');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
let currentWave = null;
let stage = 'preparation';
const policy = new AbortPolicy({ now: () => performance.now() });
const account = new Accounting({
  onUnauthorized: () => policy.stop('unauthorized delivery', { wave: currentWave }),
});
const eventLoop = monitorEventLoopDelay({ resolution: 20 });
eventLoop.enable();
const users = [],
  groups = [],
  sockets = [],
  loginTimes = [],
  loginAttempts = [],
  authInstances = {},
  diagnostics = [],
  disconnects = [],
  generatorResources = [];
const payload = 'x'.repeat(128);
const request = async (path, { token, body, method = 'GET', timeout = 30000 } = {}) => {
  const started = performance.now();
  const response = await fetch(base + path, {
    method,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeout),
  });
  const data = await response.json();
  return {
    status: response.status,
    data,
    elapsed: performance.now() - started,
    instance: response.headers.get('x-scd-instance'),
  };
};
const assertStatus = (response, status, action) => {
  if (response.status !== status) throw Error(`${action}: HTTP ${response.status}`);
};
let monitor;
let monitorTask;
let acceptingPush = true;
let inFlight = 0;
let maxInFlight = 0;
const delays = [];
const plan = [];
const ackTimers = new Set();
let result = {
  schema: 1,
  parameters: {
    groupsCount,
    users: groupsCount * 5,
    waves,
    interval,
    duration,
    drain,
    negative,
    abortControl,
  },
  expectedMessages: groupsCount * 5 * waves,
  expectedRecipientPairs: groupsCount * 20 * waves,
  expectedEchoes: groupsCount * 5 * waves,
  errors: [],
};
try {
  const seed = process.env.LOAD_SEED || randomBytes(8).toString('hex');
  if (!/^[a-f0-9]{16}$/.test(seed)) throw Error('invalid seed');
  result.seed = seed;
  const credentials = Array.from({ length: groupsCount * 5 }, (_, i) => ({
    username: `load_${seed}_${i}`,
    password: randomBytes(24).toString('base64url'),
  }));
  const registration = await Promise.allSettled(
    credentials.map(async (body) =>
      assertStatus(await request('/api/auth/register', { method: 'POST', body }), 201, 'register'),
    ),
  );
  const registrationFailures = registration.filter((r) => r.status === 'rejected').length;
  result.registrationFailures = registrationFailures;
  if (registrationFailures) throw Error(`registration failures: ${registrationFailures}`);
  const login = await Promise.allSettled(
    credentials.map(async (body, index) => {
      const start = performance.now();
      try {
        const r = await request('/api/auth/login', { method: 'POST', body });
        loginAttempts.push({
          user: index,
          started: start,
          finished: performance.now(),
          status: r.status,
          instance: r.instance,
        });
        loginTimes.push(r.elapsed);
        authInstances[r.instance ?? 'unknown'] = (authInstances[r.instance ?? 'unknown'] ?? 0) + 1;
        assertStatus(r, 200, 'login');
        return r.data;
      } catch (error) {
        if (!loginAttempts.some((a) => a.user === index))
          loginAttempts.push({
            user: index,
            started: start,
            finished: performance.now(),
            error: 'login failed',
          });
        throw error;
      }
    }),
  );
  if (login.some((r) => r.status === 'rejected'))
    throw Error(`login failures: ${login.filter((r) => r.status === 'rejected').length}`);
  users.push(...login.map((r) => r.value));
  for (let g = 0; g < groupsCount; g++) {
    const members = users.slice(g * 5, g * 5 + 5);
    const response = await request('/api/chat/conversations', {
      method: 'POST',
      token: members[0].accessToken,
      body: {
        type: 'group',
        name: `Load test ${g}`,
        participantIds: members.map((u) => u.user.id),
      },
    });
    assertStatus(response, 201, 'group');
    if (
      new Set(response.data.participantIds).size !== 5 ||
      members.some((u) => !response.data.participantIds.includes(u.user.id))
    )
      throw Error('group membership mismatch');
    groups.push({ ...response.data, users: members });
  }
  for (let wave = 0; wave < waves; wave++) {
    plan.push(
      users.map((user, i) => {
        const group = groups[Math.floor(i / 5)];
        const entry = {
          senderId: user.user.id,
          clientMessageId: randomUUID(),
          conversationId: group.id,
          content: payload,
          members: group.users.map((u) => u.user.id),
        };
        account.plan(entry);
        return entry;
      }),
    );
  }
  stage = 'disable registration';
  await run('bash', [process.env.LOAD_DISABLE_REGISTRATION], { timeout: 90000, env: process.env });
  await sleep(12000);
  writeFileSync(process.env.LOAD_STATS_MARKER, 'start');
  await sleep(10000);
  stage = 'connect';
  const connect = (user, index) =>
    new Promise((resolve, reject) => {
      const socket = io(base, {
        autoConnect: false,
        transports: ['websocket'],
        auth: { token: user.accessToken },
        reconnection: false,
        timeout: 15000,
      });
      sockets.push(socket);
      socket.on('message:new', (message) => {
        if (acceptingPush && !(negative && index === 1)) account.event(user.user.id, message);
      });
      socket.on('disconnect', (reason) => {
        disconnects.push({ user: index, elapsed: performance.now(), reason });
        if (stage === 'load') policy.health(false, { reason: 'disconnect', user: index });
      });
      socket.once('connect', resolve);
      socket.once('connect_error', reject);
      socket.connect();
    });
  await Promise.all(users.map(connect));
  const readDiagnostics = async () => {
    const responses = await Promise.all(
      process.env.LOAD_CHAT_PORTS.split(',').map(async (port) => {
        const r = await fetch(`http://127.0.0.1:${port}/diagnostics/sockets`, {
          signal: AbortSignal.timeout(3000),
        });
        if (!r.ok) throw Error('diagnostic HTTP error');
        return r.json();
      }),
    );
    diagnostics.push({ elapsed: performance.now(), instances: responses });
    return responses;
  };
  const barrierEnd = performance.now() + 90000;
  while ((await readDiagnostics()).reduce((n, d) => n + d.current, 0) !== users.length) {
    if (performance.now() > barrierEnd) throw Error('diagnostic barrier timeout');
    await sleep(1000);
  }
  stage = 'load';
  eventLoop.reset();
  const t0 = performance.now();
  const windowStartUtc = new Date().toISOString();
  const windowEndUtc = new Date(Date.parse(windowStartUtc) + duration).toISOString();
  Object.assign(result, { windowStartUtc, windowEndUtc, windowStartMonotonicMs: t0 });
  monitor = setInterval(() => {
    policy.checkHealth();
    writeFileSync(
      `${output}.partial`,
      JSON.stringify({
        stage,
        parameters: result.parameters,
        accounting: account.summary(t0 + duration),
        inFlight,
        maxInFlight,
        diagnostics,
        errors: result.errors,
      }) + '\n',
      { mode: 0o600 },
    );
    generatorResources.push({
      elapsed: performance.now(),
      rssBytes: process.memoryUsage().rss,
      cpu: process.cpuUsage(),
    });
    if (monitorTask) {
      result.errors.push('diagnostic sample overlap');
      policy.health(false, { reason: 'diagnostic sample overlap' });
      return;
    }
    monitorTask = readDiagnostics()
      .then((instances) => {
        const connected = sockets.filter((socket) => socket.connected).length;
        const total = instances.reduce((sum, item) => sum + item.current, 0);
        policy.health(connected === users.length && total === users.length, { connected, total });
      })
      .catch(() => {
        result.errors.push('diagnostic sample failed');
        policy.health(false, { reason: 'diagnostic sample failed' });
      })
      .finally(() => {
        monitorTask = undefined;
      });
  }, 1000);
  await schedule({
    waves,
    users: users.length,
    interval,
    origin: t0,
    now: () => performance.now(),
    sleep,
    cancelled: () => !!policy.abort,
    startWave: (wave) => {
      currentWave = wave;
      policy.startWave(wave);
    },
    endWave: (wave) => policy.seal(wave),
    send: (wave, i, scheduled) => {
      const user = users[i],
        group = groups[Math.floor(i / 5)],
        { clientMessageId } = plan[wave][i];
      delays.push(performance.now() - scheduled);
      account.emit(user.user.id, clientMessageId);
      policy.emitted(wave);
      if (abortControl && wave === 0 && i === 0)
        account.event('synthetic-outsider', {
          senderId: user.user.id,
          clientMessageId,
          conversationId: group.id,
          content: 'synthetic mismatch',
        });
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      const sentAt = performance.now();
      const completion = settlement({
        account,
        policy,
        wave,
        senderId: user.user.id,
        clientMessageId,
        now: () => performance.now(),
        sentAt,
        onSettle: () => inFlight--,
      });
      const timer = setTimeout(() => {
        completion.timeout();
        ackTimers.delete(timer);
      }, 5000);
      ackTimers.add(timer);
      socketEmit(
        sockets[i],
        { conversationId: group.id, clientMessageId, content: payload },
        (response) => {
          clearTimeout(timer);
          ackTimers.delete(timer);
          if (acceptingPush) completion.ack(response);
        },
      );
    },
  });
  if (!policy.abort) await sleep(t0 + duration - performance.now());
  result.emissionEndMonotonicMs = performance.now();
  result.emissionEndUtc = new Date().toISOString();
  await sleep(drain);
  clearInterval(monitor);
  monitor = undefined;
  acceptingPush = false;
  eventLoop.disable();
  ackTimers.forEach(clearTimeout);
  ackTimers.clear();
  if (monitorTask) await monitorTask;
  const push = account.summary(t0 + duration);
  Object.assign(result, {
    push,
    pushFreezeMonotonicMs: performance.now(),
    pushFreezeUtc: new Date().toISOString(),
    inFlightAtClose: inFlight,
    maxInFlight,
    eventLoopDelayMs: { max: eventLoop.max / 1e6, p95: eventLoop.percentile(95) / 1e6 },
  });
  stage = 'history';
  const auditDeadline = performance.now() + 60000;
  await audit(result, async () => {
    for (const group of groups) {
      let cursor;
      let expectedPosition = 1n;
      do {
        const remaining = auditDeadline - performance.now();
        if (remaining <= 0) throw Error('audit timeout');
        const response = await request(
          `/api/chat/conversations/${group.id}/messages?limit=100${cursor ? `&after=${encodeURIComponent(cursor)}` : ''}`,
          { token: group.users[0].accessToken, timeout: Math.ceil(remaining) },
        );
        assertStatus(response, 200, 'history');
        for (const message of response.data.items) {
          if (
            !/^\d+$/.test(String(message.position)) ||
            BigInt(message.position) !== expectedPosition
          )
            result.errors.push('history position mismatch');
          expectedPosition++;
          account.history(message);
        }
        cursor = response.data.nextCursor;
      } while (cursor);
    }
  });
  const audited = account.summary(t0 + duration);
  const confirmedMissing = [...account.attempts.values()].filter(
    (a) => a.ack !== undefined && !a.persisted,
  ).length;
  const integrityFailure =
    policy.abort ||
    Object.keys(authInstances).length !== 2 ||
    diagnostics[0]?.instances.some((instance) => instance.current === 0) ||
    audited.unknown ||
    diagnostics.some(
      (sample) => sample.instances.reduce((sum, item) => sum + item.current, 0) !== users.length,
    ) ||
    audited.unauthorized ||
    audited.inconsistent ||
    audited.historyDuplicates ||
    confirmedMissing ||
    audited.emitted !== audited.planned ||
    audited.ackOk !== audited.emitted ||
    audited.ackTimeout ||
    audited.lateAck ||
    Object.keys(audited.errors).length ||
    audited.persisted !== audited.planned ||
    disconnects.length ||
    result.errors.length;
  if (
    integrityFailure ||
    (negative ? audited.missing !== waves * 5 : audited.missing !== 0) ||
    audited.duplicates
  ) {
    result.errors.push('integrity criteria failed');
    process.exitCode = 1;
  }
  result = {
    ...result,
    confirmedMissing,
    windowStartUtc,
    windowEndUtc,
    windowStartMonotonicMs: t0,
    inFlightAtClose: inFlight,
    maxInFlight,
    loginAttempts,
    loginLatency: percentiles(loginTimes),
    authInstances,
    scheduleDelay: percentiles(delays),
    push,
    audited,
    diagnostics,
    generatorResources,
    eventLoopDelayMs: { max: eventLoop.max / 1e6, p95: eventLoop.percentile(95) / 1e6 },
    disconnects,
    offeredPerSecond: push.emittedWithinWindow / (duration / 1000),
    ackPerSecondDuringWindow: push.ackWithinWindow / (duration / 1000),
    pushPairsPerSecondDuringWindow: push.pushWithinWindow / (duration / 1000),
  };
} catch (error) {
  result.errors.push(`${stage}: ${error.message}`);
  result.partial = account.summary();
  result.loginAttempts = loginAttempts;
  result.loginLatency = percentiles(loginTimes);
  result.authInstances = authInstances;
  result.diagnostics = diagnostics;
  result.scheduleDelay = percentiles(delays);
  process.exitCode = 1;
} finally {
  result.attempts = plan.flatMap((wave, waveIndex) =>
    wave.map((entry, index) => {
      const attempt = account.attempts.get(`${entry.senderId}:${entry.clientMessageId}`);
      return {
        attempt: `a${waveIndex}-${index}`,
        message: attempt.messageId ? `m${waveIndex}-${index}` : null,
        user: index,
        group: Math.floor(index / 5),
        wave: waveIndex,
        sent: attempt.sent ?? null,
        ackMs: attempt.ack ?? null,
        timeout: !!attempt.timedOut,
        lateAck: !!attempt.lateAck,
        error: attempt.error ?? null,
        persisted: !!attempt.persisted,
        events: [...attempt.events].map(([recipient, latencyMs]) => ({
          user: users.findIndex((u) => u.user.id === recipient),
          latencyMs,
        })),
      };
    }),
  );
  result.abort = policy.abort;
  result.closedWaves = policy.closed;
  result.generatorResources = generatorResources;
  result.disconnects = disconnects;
  result.maxInFlight = maxInFlight;
  if (monitor) clearInterval(monitor);
  eventLoop.disable();
  ackTimers.forEach(clearTimeout);
  sockets.forEach((s) => {
    s.removeAllListeners('disconnect');
    s.close();
  });
  await writeFile(output, JSON.stringify(result, null, 2) + '\n', { mode: 0o600 });
}
function socketEmit(socket, input, callback) {
  socket.emit('message:send', input, callback);
}
