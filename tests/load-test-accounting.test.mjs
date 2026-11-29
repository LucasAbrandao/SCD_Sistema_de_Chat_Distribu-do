import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Accounting, percentiles } from '../scripts/load-test-accounting.mjs';

test('reconciles events before ack, duplicates, timeouts, late delivery and history', () => {
  let clock = 0;
  const a = new Accounting({ now: () => clock });
  const input = {
    senderId: 's',
    clientMessageId: 'c',
    conversationId: 'g',
    content: 'x',
    members: ['s', 'r', 'missing'],
  };
  const message = { ...input, id: 'm', position: '1' };
  a.plan(input);
  a.emit('s', 'c');
  clock = 10;
  a.event('s', message);
  a.event('r', message);
  a.event('r', message);
  a.event('outsider', message);
  clock = 5001;
  a.timeout('s', 'c');
  a.ack('s', 'c', { ok: true, message });
  a.history(message);
  const s = a.summary();
  assert.equal(s.observedPairs, 2);
  assert.equal(s.missing, 1);
  assert.equal(s.missingPersisted, 1);
  assert.equal(s.duplicates, 1);
  assert.equal(s.unauthorized, 1);
  assert.equal(s.ackTimeout, 1);
  assert.equal(s.lateAck, 1);
  assert.equal(s.deliveryLatency.p95, 10);
  assert.equal(s.echoLatency.p95, 10);
});

test('detects inconsistencies, late push, missing emission and duplicate persistence', () => {
  let clock = 0;
  const a = new Accounting({ now: () => clock });
  const input = {
    senderId: 's',
    clientMessageId: 'c',
    conversationId: 'g',
    content: 'x',
    members: ['s', 'r'],
  };
  const message = { ...input, id: 'm', position: '1' };
  a.plan(input);
  a.plan({ ...input, clientMessageId: 'unemitted' });
  a.emit('s', 'c');
  clock = 6000;
  a.event('r', message);
  a.ack('s', 'c', { ok: true, message: { ...message, id: 'different' } });
  a.history(message);
  a.history(message);
  const s = a.summary();
  assert.equal(s.planned, 2);
  assert.equal(s.emitted, 1);
  assert.equal(s.late, 1);
  assert.equal(s.missing, 3);
  assert.equal(s.inconsistent, 1);
  assert.equal(s.historyDuplicates, 1);
});

test('nearest-rank percentiles', () => {
  assert.equal(percentiles([]).p95, null);
  assert.equal(percentiles([7]).p99, 7);
  assert.equal(percentiles([4, 1, 3, 2]).p50, 2);
  assert.equal(percentiles([4, 1, 3, 2]).p95, 4);
});

test('history recovery does not credit push and an ack does not imply delivery', () => {
  let clock = 0;
  const a = new Accounting({ now: () => clock });
  const first = {
    senderId: 's',
    clientMessageId: 'a',
    conversationId: 'g',
    content: 'x',
    members: ['s', 'r'],
  };
  const second = { ...first, clientMessageId: 'b' };
  const m1 = { ...first, id: '1', position: '1' };
  const m2 = { ...second, id: '2', position: '2' };
  a.plan(first);
  a.plan(second);
  a.emit('s', 'a');
  a.emit('s', 'b');
  clock = 100;
  a.event('s', m1);
  a.event('r', m1);
  a.ack('s', 'b', { ok: true, message: m2 });
  clock = 5000;
  a.timeout('s', 'a');
  a.history(m1);
  a.history(m2);
  const s = a.summary(50);
  assert.equal(s.persisted, 2);
  assert.equal(s.ackOk, 1);
  assert.equal(s.ackTimeout, 1);
  assert.equal(s.observedPairs, 2);
  assert.equal(s.missingPersisted, 2);
  assert.equal(s.expectedPersistedPairs, 4);
  assert.equal(s.pushWithinWindow, 0);
  assert.equal(s.ackWithinWindow, 0);
});

test('wrong payload and duplicate position are rejected as integrity errors', () => {
  const a = new Accounting({ now: () => 1 });
  const first = {
    senderId: 's',
    clientMessageId: 'a',
    conversationId: 'g',
    content: 'x',
    members: ['s', 'r'],
  };
  const second = { ...first, clientMessageId: 'b' };
  a.plan(first);
  a.plan(second);
  a.emit('s', 'a');
  a.emit('s', 'b');
  a.event('r', { ...first, content: 'wrong', id: '1', position: '1' });
  a.event('r', { ...first, id: '1', position: '1' });
  a.event('r', { ...second, id: '2', position: '1' });
  assert.equal(a.summary().inconsistent, 2);
});
