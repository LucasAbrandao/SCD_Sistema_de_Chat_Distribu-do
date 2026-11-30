import { test } from 'node:test';
import assert from 'node:assert/strict';
import { schedule } from '../scripts/load-test-schedule.mjs';

test('absolute waves do not wait for acknowledgements and retain all planned sends', async () => {
  let clock = 0;
  const sends = [];
  await schedule({
    waves: 3,
    users: 2,
    interval: 5,
    origin: 0,
    now: () => clock,
    sleep: async (ms) => {
      clock += ms;
    },
    send: (wave, user, scheduled) => {
      sends.push([wave, user, clock, scheduled]);
      return new Promise(() => {});
    },
  });
  assert.deepEqual(sends, [
    [0, 0, 0, 0],
    [0, 1, 0, 0],
    [1, 0, 5, 5],
    [1, 1, 5, 5],
    [2, 0, 10, 10],
    [2, 1, 10, 10],
  ]);
});
