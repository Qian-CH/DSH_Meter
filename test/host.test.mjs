import test from 'node:test';
import assert from 'node:assert/strict';

import { beijingDayWindow } from '../index.js';

test('the usage day is a Beijing natural day, not a UTC or local host day', () => {
  const justAfterMidnight = beijingDayWindow(Date.parse('2026-12-20T00:30:00+08:00'));

  assert.equal(new Date(justAfterMidnight.dayStart).toISOString(), '2026-12-19T16:00:00.000Z');
  assert.equal(new Date(justAfterMidnight.dayEnd).toISOString(), '2026-12-20T16:00:00.000Z');
  assert.equal(justAfterMidnight.dayEnd - justAfterMidnight.dayStart, 24 * 60 * 60 * 1000);
});

test('the window stays on the same Beijing day one second before midnight', () => {
  const window = beijingDayWindow(Date.parse('2026-12-20T23:59:59+08:00'));

  assert.equal(window.dayStart, Date.parse('2026-12-20T00:00:00+08:00'));
  assert.equal(window.dayEnd, Date.parse('2026-12-21T00:00:00+08:00'));
});
