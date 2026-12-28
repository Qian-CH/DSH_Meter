/**
 * Official DeepSeek API list prices, in CNY per million tokens.
 * Source: https://api-docs.deepseek.com/zh-cn/quick_start/pricing/
 * Retrieved 2026-12-19. Update this file when the official price page changes.
 *
 * Peak hours are Beijing time, Monday–Friday excluding statutory holidays from the holiday calendar:
 * 09:00–12:00 and 14:00–18:00. All other times (nights, weekends, holidays) are off-peak.
 */
export const PRICING_INFO = Object.freeze({
  currency: 'CNY',
  unitTokens: 1_000_000,
  source: 'https://api-docs.deepseek.com/zh-cn/quick_start/pricing/',
  retrievedAt: '2026-12-19',
  timeZone: 'Asia/Shanghai',
});

export const MODEL_PRICES = Object.freeze({
  'deepseek-flash': Object.freeze({
    currency: 'CNY',
    peak: Object.freeze({ cacheHit: 0.04, cacheMiss: 2, output: 8 }),
    offPeak: Object.freeze({ cacheHit: 0.02, cacheMiss: 1, output: 4 }),
  }),
  'deepseek-v4-pro': Object.freeze({
    currency: 'CNY',
    peak: Object.freeze({ cacheHit: 0.30, cacheMiss: 9, output: 27 }),
    offPeak: Object.freeze({ cacheHit: 0.15, cacheMiss: 4.5, output: 13.5 }),
  }),
});

/**
 * Beijing wall-clock parts for one epoch millisecond value. China has no daylight saving time.
 * @param {number} ms epoch milliseconds.
 */
export function beijingParts(ms) {
  const d = new Date(ms + 8 * 60 * 60 * 1000);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    weekday: d.getUTCDay(),
  };
}

/** Local Beijing calendar-day key, e.g. 2026-12-19. */
export function beijingDayKey(ms) {
  const p = beijingParts(ms);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/**
 * Whether a request completion time falls in DeepSeek's peak-price window.
 * @param {number} ms epoch milliseconds.
 * @param {{ isHolidayDate(date: string): boolean }} calendar holiday calendar for the timestamp's year.
 */
export function isPeakTime(ms, calendar) {
  if (!calendar || typeof calendar.isHolidayDate !== 'function') {
    throw new TypeError('isPeakTime requires a holiday calendar');
  }
  const p = beijingParts(ms);
  if (p.weekday === 0 || p.weekday === 6) return false;
  if (calendar.isHolidayDate(beijingDayKey(ms))) return false;
  return (p.hour >= 9 && p.hour < 12) || (p.hour >= 14 && p.hour < 18);
}
