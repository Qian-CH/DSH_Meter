import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
  BUNDLED_HOLIDAYS,
  HolidayCalendar,
  fetchHolidayYear,
  holidayCachePath,
  loadHolidayCache,
  parseHolidayPayload,
  refreshHolidayCalendar,
  saveHolidayCache,
} from '../holidays.js';
import { isPeakTime } from '../pricing.js';

test('bundled calendar covers 2026 and 2027 with official holiday dates', () => {
  const calendar = new HolidayCalendar();
  assert.deepEqual(calendar.coverageYears(), [2026, 2027]);
  assert.deepEqual(BUNDLED_HOLIDAYS[2027].papers, ['https://www.gov.cn/zhengce/zhengceku/202611/content_7085102.htm']);
  assert.equal(calendar.isHolidayDate('2027-02-08'), true);
  assert.equal(calendar.isHolidayDate('2027-02-05'), true);
  assert.equal(calendar.isHolidayDate('2027-03-01'), false);
  assert.equal(isPeakTime(Date.parse('2027-02-08T10:00:00+08:00'), calendar), false);
  assert.equal(isPeakTime(Date.parse('2027-03-01T10:00:00+08:00'), calendar), true);
  assert.equal(isPeakTime(Date.parse('2027-03-06T10:00:00+08:00'), calendar), false);
});

test('holiday payload validation rejects mismatched years, invalid dates, and empty schedules', () => {
  const payload = {
    year: 2028,
    papers: ['https://www.gov.cn/example-notice'],
    days: [
      { name: '测试', date: '2028-01-01', isOffDay: true },
      { name: '测试', date: '2028-01-02', isOffDay: false },
      { name: '坏数据', date: '2028-02-30', isOffDay: true },
      { name: '错年', date: '2027-10-01', isOffDay: true },
    ],
  };
  const parsed = parseHolidayPayload(payload, 2028);
  assert.deepEqual(parsed.offDays, ['2028-01-01']);
  assert.deepEqual(parsed.papers, ['https://www.gov.cn/example-notice']);
  assert.throws(() => parseHolidayPayload(payload, 2027));
  assert.throws(() => parseHolidayPayload({ year: 2028, days: [] }, 2028));
});

test('fetch falls back to the next JSON source', async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    if (url.startsWith('https://primary.test/')) {
      return { ok: false, status: 503, async json() { return {}; } };
    }
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          year: 2028,
          papers: ['https://www.gov.cn/example-notice'],
          days: [{ name: '测试', date: '2028-01-01', isOffDay: true }],
        };
      },
    };
  };
  const data = await fetchHolidayYear(2028, {
    fetchImpl,
    sources: ['https://primary.test/', 'https://fallback.test/'],
    timeoutMs: 1000,
  });
  assert.equal(data.source, 'https://fallback.test/2028.json');
  assert.deepEqual(calls, ['https://primary.test/2028.json', 'https://fallback.test/2028.json']);
});

test('refresh fetches the current and next Beijing years and updates coverage', async () => {
  const calendar = new HolidayCalendar({});
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    const year = Number(url.match(/(\d{4})\.json$/)[1]);
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          year,
          papers: [`https://www.gov.cn/${year}`],
          days: [{ name: '测试', date: `${year}-01-01`, isOffDay: true }],
        };
      },
    };
  };
  const result = await refreshHolidayCalendar(calendar, {
    now: Date.parse('2027-12-01T10:00:00+08:00'),
    fetchImpl,
    sources: ['https://primary.test/'],
    timeoutMs: 1000,
  });
  assert.equal(result.changed, true);
  assert.deepEqual(result.years, [2027, 2028]);
  assert.deepEqual(calls, ['https://primary.test/2027.json', 'https://primary.test/2028.json']);
  assert.equal(calendar.isHolidayDate('2028-01-01'), true);
  assert.deepEqual(calendar.coverageYears(), [2027, 2028]);
});

test('refresh keeps existing coverage when a year cannot be fetched', async () => {
  const calendar = new HolidayCalendar();
  const fetchImpl = async (url) => {
    if (url.endsWith('/2028.json')) return { ok: false, status: 404, async json() { return {}; } };
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          year: 2027,
          papers: ['https://www.gov.cn/example-notice'],
          days: [{ name: '测试', date: '2027-10-01', isOffDay: true }],
        };
      },
    };
  };
  const result = await refreshHolidayCalendar(calendar, {
    now: Date.parse('2027-12-01T10:00:00+08:00'),
    fetchImpl,
    sources: ['https://primary.test/'],
    timeoutMs: 1000,
  });
  assert.equal(result.changed, true);
  assert.equal(result.results.find(item => item.year === 2028).ok, false);
  assert.equal(calendar.isHolidayDate('2027-02-08'), false);
  assert.deepEqual(calendar.coverageYears(), [2026, 2027]);
});

test('holiday cache round-trips fetched years and ignores corrupt files', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'dsh-meter-holidays-'));
  try {
    const file = path.join(directory, 'holidays.json');
    const calendar = new HolidayCalendar();
    calendar.addYear(2028, {
      offDays: ['2028-01-01'],
      papers: ['https://www.gov.cn/example-notice'],
    }, {
      source: 'https://example.test/2028.json',
      fetchedAt: '2027-12-01T00:00:00.000Z',
    });
    await saveHolidayCache(file, calendar);

    const restored = new HolidayCalendar();
    assert.equal(await loadHolidayCache(file, restored), true);
    assert.deepEqual(restored.coverageYears(), [2026, 2027, 2028]);
    assert.equal(restored.isHolidayDate('2028-01-01'), true);
    assert.equal(restored.snapshot().years['2028'].source, 'https://example.test/2028.json');

    await writeFile(file, '{broken json', 'utf8');
    const unreadable = new HolidayCalendar({});
    assert.equal(await loadHolidayCache(file, unreadable), false);
    assert.deepEqual(unreadable.coverageYears(), []);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('refresh keeps bundled coverage when network requests fail', async () => {
  const calendar = new HolidayCalendar();
  const result = await refreshHolidayCalendar(calendar, {
    now: Date.parse('2027-12-01T10:00:00+08:00'),
    fetchImpl: async () => { throw new Error('offline'); },
    sources: ['https://primary.test/'],
    timeoutMs: 10,
  });
  assert.equal(result.changed, false);
  assert.ok(result.results.every(item => !item.ok));
  assert.deepEqual(calendar.coverageYears(), [2026, 2027]);
  assert.equal(calendar.isHolidayDate('2027-02-08'), true);
});

test('holiday cache path honors DSH_PROFILE_DIR and falls back to the user home', () => {
  const original = process.env.DSH_PROFILE_DIR;
  try {
    const profile = path.join(tmpdir(), 'dsh-meter-profile-cache-test');
    process.env.DSH_PROFILE_DIR = profile;
    assert.equal(holidayCachePath(), path.join(profile, 'cache', 'dsh-meter-holidays.json'));
    delete process.env.DSH_PROFILE_DIR;
    assert.ok(holidayCachePath().endsWith(path.join('cache', 'dsh-meter-holidays.json')));
  } finally {
    if (original === undefined) delete process.env.DSH_PROFILE_DIR;
    else process.env.DSH_PROFILE_DIR = original;
  }
});
