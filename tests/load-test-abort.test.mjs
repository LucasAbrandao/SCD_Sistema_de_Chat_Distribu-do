import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AbortPolicy } from '../scripts/load-test-abort.mjs';
import { Accounting } from '../scripts/load-test-accounting.mjs';
import { schedule } from '../scripts/load-test-schedule.mjs';

test('closed waves use the strict threshold and exclude open waves', () => {
  const p = new AbortPolicy({ now: () => 0 });
  p.startWave(0);
  for (let i = 0; i < 10; i++) p.emitted(0);
  p.seal(0);
  for (let i = 0; i < 9; i++) p.complete(0, i === 0);
  assert.equal(p.closed.length, 0);
  p.complete(0, false);
  assert.equal(p.abort, null);
  p.startWave(1);
  p.emitted(1);
  p.seal(1);
  p.complete(1, true);
  assert.deepEqual([p.abort.numerator, p.abort.denominator], [2, 11]);
});

test('availability needs 15 seconds and recovery resets it', () => {
  let clock = 0;
  const p = new AbortPolicy({ now: () => clock });
  p.health(false, 'lost');
  clock = 14999;
  p.health(false, 'sample failed');
  assert.equal(p.abort, null);
  p.health(true, 'recovered');
  clock = 20000;
  p.health(false, 'lost again');
  clock = 34999;
  p.checkHealth();
  assert.equal(p.abort, null);
  clock++;
  p.checkHealth();
  assert.equal(p.abort.reason, 'availability');
});

test('unauthorized identifiable event aborts even with inconsistent payload before ack', async () => {
  let clock = 0;
  const p = new AbortPolicy({ now: () => clock });
  const a = new Accounting({ now: () => clock, onUnauthorized: () => p.stop('unauthorized') });
  a.plan({
    senderId: 'a',
    clientMessageId: 'x',
    conversationId: 'c',
    content: 'ok',
    members: ['a'],
  });
  a.emit('a', 'x');
  a.event('other', { senderId: 'a', clientMessageId: 'x', content: 'wrong' });
  assert.equal(a.unauthorized, 1);
  assert.equal(a.inconsistent, 1);
  const sent = [];
  await schedule({
    waves: 2,
    users: 1,
    interval: 1,
    origin: 0,
    now: () => clock,
    sleep: async (ms) => {
      clock += ms;
    },
    cancelled: () => !!p.abort,
    send: (w) => sent.push(w),
  });
  assert.deepEqual(sent, []);
});

test('cancellation during wait stops next wave', async () => {
  let clock = 0;
  let cancelled = false;
  const sent = [];
  await schedule({
    waves: 2,
    users: 1,
    interval: 10,
    origin: 0,
    now: () => clock,
    sleep: async (ms) => {
      clock += ms;
      if (clock === 10) cancelled = true;
    },
    cancelled: () => cancelled,
    send: (w) => sent.push(w),
  });
  assert.deepEqual(sent, [0]);
});

test('same settlement counts timeout and late error only once', async () => {
  const { settlement } = await import('../scripts/load-test-lifecycle.mjs');
  let clock = 0;
  const p = new AbortPolicy({ now: () => clock });
  const a = new Accounting({ now: () => clock });
  a.plan({
    senderId: 'a',
    clientMessageId: 'x',
    conversationId: 'c',
    content: 'ok',
    members: ['a'],
  });
  a.emit('a', 'x');
  p.startWave(0);
  p.emitted(0);
  p.seal(0);
  let completed = 0;
  const c = settlement({
    account: a,
    policy: p,
    wave: 0,
    senderId: 'a',
    clientMessageId: 'x',
    now: () => clock,
    sentAt: 0,
    onSettle: () => completed++,
  });
  clock = 5000;
  c.timeout();
  c.ack({ ok: false, error: { code: 'FAILED' } });
  c.timeout();
  assert.equal(completed, 1);
  assert.deepEqual(p.closed, [{ wave: 0, emitted: 1, failures: 1 }]);
  assert.equal(a.summary().ackTimeout, 1);
  assert.equal(a.summary().errors.FAILED, 1);
});

test('audit failure preserves frozen window and push with original abort', async () => {
  const { audit } = await import('../scripts/load-test-lifecycle.mjs');
  const result = {
    windowStartUtc: 'start',
    windowEndUtc: 'end',
    windowStartMonotonicMs: 42,
    push: { emitted: 1 },
    abort: { reason: 'unauthorized' },
  };
  await assert.rejects(
    audit(result, async () => {
      throw Error('audit timeout');
    }),
    /audit timeout/,
  );
  assert.equal(result.windowStartMonotonicMs, 42);
  assert.equal(result.push.emitted, 1);
  assert.equal(result.abort.reason, 'unauthorized');
  assert.deepEqual(result.audit, { status: 'failed', error: 'audit timeout' });
});
