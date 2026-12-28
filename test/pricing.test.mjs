import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MODEL_PRICES,
  PRICING_INFO,
  beijingDayKey,
  beijingParts,
  isPeakTime,
} from '../pricing.js';
import { HolidayCalendar } from '../holidays.js';

const calendar = new HolidayCalendar();

test('Beijing calendar parts and day key use UTC+8', () => {
  assert.equal(beijingDayKey(Date.parse('2026-12-19T15:59:59Z')), '2026-12-19');
  assert.equal(beijingDayKey(Date.parse('2026-12-19T16:00:00Z')), '2026-12-20');
  assert.deepEqual(beijingParts(Date.parse('2026-12-19T16:00:00Z')), {
    year: 2026,
    month: 12,
    day: 20,
    hour: 0,
    weekday: 0,
  });
});

test('a normal weekday is peak only in the two published windows', () => {
  const peak = (hhmm) => isPeakTime(Date.parse(`2026-12-21T${hhmm}:00+08:00`), calendar);

  assert.equal(peak('08:59'), false);
  assert.equal(peak('09:00'), true);
  assert.equal(peak('11:59'), true);
  assert.equal(peak('12:00'), false);
  assert.equal(peak('13:59'), false);
  assert.equal(peak('14:00'), true);
  assert.equal(peak('17:59'), true);
  assert.equal(peak('18:00'), false);
});

test('weekends and listed statutory holidays are off-peak', () => {
  assert.equal(isPeakTime(Date.parse('2026-12-19T10:00:00+08:00'), calendar), false);
  assert.equal(isPeakTime(Date.parse('2026-12-20T15:00:00+08:00'), calendar), false);
  assert.equal(isPeakTime(Date.parse('2026-10-01T10:00:00+08:00'), calendar), false);
});

test('price metadata is complete for every listed model tier', () => {
  assert.equal(PRICING_INFO.currency, 'CNY');
  assert.equal(PRICING_INFO.unitTokens, 1_000_000);
  assert.equal(PRICING_INFO.timeZone, 'Asia/Shanghai');
  assert.deepEqual(Object.keys(MODEL_PRICES).sort(), ['deepseek-flash', 'deepseek-v4-pro']);

  for (const model of Object.values(MODEL_PRICES)) {
    assert.equal(model.currency, 'CNY');
    for (const tier of [model.peak, model.offPeak]) {
      for (const key of ['cacheHit', 'cacheMiss', 'output']) {
        assert.equal(typeof tier[key], 'number');
        assert.ok(tier[key] > 0);
      }
    }
  }
});
