/**
 * Chinese statutory-holiday calendar with an offline baseline and optional online refresh.
 * Data source: https://github.com/NateScarlet/holiday-cn (auto-crawled from State Council notices).
 * This plugin's pricing rule is Monday-Friday excluding statutory holiday dates; weekends are off-peak.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';

import { beijingParts } from './pricing.js';

/** Offline baseline from the State Council notices published on gov.cn. */
export const BUNDLED_HOLIDAYS = Object.freeze({
  2026: Object.freeze({
    papers: Object.freeze(['https://www.gov.cn/zhengce/zhengceku/202511/content_7047091.htm']),
    offDays: Object.freeze([
      '2026-01-01', '2026-01-02', '2026-01-03',
      '2026-02-15', '2026-02-16', '2026-02-17', '2026-02-18', '2026-02-19', '2026-02-20', '2026-02-21', '2026-02-22', '2026-02-23',
      '2026-04-04', '2026-04-05', '2026-04-06',
      '2026-05-01', '2026-05-02', '2026-05-03', '2026-05-04', '2026-05-05',
      '2026-06-19', '2026-06-20', '2026-06-21',
      '2026-09-25', '2026-09-26', '2026-09-27',
      '2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04', '2026-10-05', '2026-10-06', '2026-10-07',
    ]),
  }),
  2027: Object.freeze({
    papers: Object.freeze(['https://www.gov.cn/zhengce/zhengceku/202611/content_7085102.htm']),
    offDays: Object.freeze([
      '2027-01-01', '2027-01-02', '2027-01-03',
      '2027-02-05', '2027-02-06', '2027-02-07', '2027-02-08', '2027-02-09', '2027-02-10', '2027-02-11', '2027-02-12', '2027-02-13',
      '2027-04-03', '2027-04-04', '2027-04-05',
      '2027-05-01', '2027-05-02', '2027-05-03', '2027-05-04', '2027-05-05',
      '2027-06-09',
      '2027-09-15',
      '2027-10-01', '2027-10-02', '2027-10-03', '2027-10-04', '2027-10-05', '2027-10-06', '2027-10-07',
    ]),
  }),
});

export const HOLIDAY_DATA_SOURCES = Object.freeze([
  'https://raw.githubusercontent.com/NateScarlet/holiday-cn/master/',
  'https://cdn.jsdelivr.net/gh/NateScarlet/holiday-cn@master/',
]);
export const HOLIDAY_REFRESH_INTERVAL_MS = 24 * 60 * 60 * 1000;
export const HOLIDAY_RETRY_INTERVAL_MS = 6 * 60 * 60 * 1000;

/** Validate a YYYY-MM-DD calendar date. */
function isIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function normalizeYear(year, data) {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new Error(`invalid holiday year: ${year}`);
  const seen = new Set();
  const offDays = [];
  for (const date of data?.offDays ?? []) {
    if (!isIsoDate(date) || !date.startsWith(`${year}-`) || seen.has(date)) continue;
    seen.add(date);
    offDays.push(date);
  }
  if (offDays.length === 0) throw new Error(`holiday data for ${year} has no off-days`);
  const papers = Array.isArray(data?.papers)
    ? data.papers.filter(url => typeof url === 'string' && /^https?:\/\//.test(url))
    : [];
  return { offDays: offDays.sort(), papers };
}

/** Parse and validate one holiday-cn JSON document. */
export function parseHolidayPayload(payload, expectedYear) {
  if (!payload || typeof payload !== 'object' || payload.year !== expectedYear || !Array.isArray(payload.days)) {
    throw new Error(`invalid holiday payload for ${expectedYear}`);
  }
  const offDays = [];
  for (const day of payload.days) {
    if (!day || typeof day !== 'object' || day.isOffDay !== true || typeof day.date !== 'string') continue;
    if (!day.date.startsWith(`${expectedYear}-`) || !isIsoDate(day.date)) continue;
    offDays.push(day.date);
  }
  const papers = Array.isArray(payload.papers) ? payload.papers : [];
  return normalizeYear(expectedYear, { offDays, papers });
}

/** In-memory holiday calendar covering only years whose schedule is known. */
export class HolidayCalendar {
  constructor(initial = BUNDLED_HOLIDAYS) {
    /** @type {Map<number, { offDays: Set<string>, papers: string[], source: string, fetchedAt: string | null }>} */
    this.years = new Map();
    for (const [year, data] of Object.entries(initial)) {
      this.addYear(Number(year), data, { source: 'bundled' });
    }
  }

  /**
   * Replace one year with validated holiday data.
   * @param {number} year full year.
   * @param {{ offDays: Iterable<string>, papers?: string[] }} data validated data.
   * @param {{ source?: string, fetchedAt?: string | null }} meta provenance.
   */
  addYear(year, data, meta = {}) {
    const normalized = normalizeYear(year, { offDays: data?.offDays ?? [], papers: data?.papers });
    this.years.set(year, {
      offDays: new Set(normalized.offDays),
      papers: normalized.papers,
      source: meta.source ?? 'unknown',
      fetchedAt: meta.fetchedAt ?? null,
    });
  }

  hasYear(year) {
    return this.years.has(year);
  }

  coverageYears() {
    return [...this.years.keys()].sort((a, b) => a - b);
  }

  isHolidayDate(date) {
    const year = Number(date.slice(0, 4));
    return this.years.get(year)?.offDays.has(date) === true;
  }

  /** Serializable snapshot for the profile cache. */
  snapshot() {
    return {
      version: 1,
      years: Object.fromEntries([...this.years.entries()]
        .sort(([a], [b]) => a - b)
        .map(([year, info]) => [String(year), {
          offDays: [...info.offDays].sort(),
          papers: info.papers,
          source: info.source,
          fetchedAt: info.fetchedAt,
        }])),
    };
  }
}

/** Fetch one year from holiday-cn, trying the primary host then jsDelivr. */
export async function fetchHolidayYear(year, options = {}) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== 'function') throw new Error('fetch-unavailable');
  const sources = options.sources ?? HOLIDAY_DATA_SOURCES;
  const timeoutMs = options.timeoutMs ?? 15000;
  let lastError;
  for (const base of sources) {
    const url = `${String(base).replace(/\/?$/, '/')}${year}.json`;
    try {
      const response = await fetchImpl(url, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        const error = new Error(`HTTP ${response.status} for ${url}`);
        error.status = response.status;
        throw error;
      }
      const payload = await response.json();
      const parsed = parseHolidayPayload(payload, year);
      return {
        year,
        ...parsed,
        source: url,
        fetchedAt: new Date(options.now ?? Date.now()).toISOString(),
      };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError ?? new Error(`holiday fetch failed for ${year}`);
}

/** Fetch the current Beijing year and the next year, merging successful results. */
export async function refreshHolidayCalendar(calendar, options = {}) {
  const now = options.now ?? Date.now();
  const currentYear = beijingParts(now).year;
  const years = [currentYear, currentYear + 1];
  const results = [];
  let changed = false;
  for (const year of years) {
    try {
      const data = await fetchHolidayYear(year, { ...options, now });
      calendar.addYear(year, data, { source: data.source, fetchedAt: data.fetchedAt });
      results.push({ year, ok: true, source: data.source });
      changed = true;
    } catch (error) {
      results.push({
        year,
        ok: false,
        error: error?.message ?? String(error),
        status: error?.status,
      });
    }
  }
  return { changed, results, years, currentYear };
}

/** Profile-local cache path; never writes into the plugin package directory. */
export function holidayCachePath() {
  const profileDir = process.env.DSH_PROFILE_DIR;
  if (profileDir) return path.join(profileDir, 'cache', 'dsh-meter-holidays.json');
  return path.join(homedir(), '.dsh', 'cache', 'dsh-meter-holidays.json');
}

/** Load cached years into a calendar; malformed entries are ignored. */
export async function loadHolidayCache(filePath, calendar) {
  try {
    const snapshot = JSON.parse(await readFile(filePath, 'utf8'));
    if (!snapshot || snapshot.version !== 1 || !snapshot.years || typeof snapshot.years !== 'object') return false;
    let loaded = false;
    for (const [yearKey, data] of Object.entries(snapshot.years)) {
      const year = Number(yearKey);
      if (!Number.isInteger(year) || !data || typeof data !== 'object') continue;
      try {
        calendar.addYear(year, data, { source: data.source ?? 'cache', fetchedAt: data.fetchedAt ?? null });
        loaded = true;
      } catch { /* ignore invalid cached year */ }
    }
    return loaded;
  } catch {
    return false;
  }
}

/** Persist calendar data atomically in the profile cache directory. */
export async function saveHolidayCache(filePath, calendar) {
  await mkdir(path.dirname(filePath), { recursive: true });
  const temporary = `${filePath}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(calendar.snapshot(), null, 2)}\n`, 'utf8');
  await rename(temporary, filePath);
}

/** Keep the pricing check independent from how the calendar obtains its data. */
export function isHolidayScheduleCovered(calendar, ms) {
  return calendar.hasYear(beijingParts(ms).year);
}
