window.__ModuleLoader__.load({
  id: '@local/dsh-meter',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const NS = 'account.usageBar';
    const USAGE_PATH = '/api/dsh-meter/usage';
    const USAGE_FETCH_TIMEOUT_MS = 12000;
    const PANEL_ID = 'dsh-usage-bar-panel';
    const ZERO_TOKENS = Object.freeze({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0, uncachedInput: 0, total: 0 });
    const OFFICIAL_TOP_UP = 'https://platform.deepseek.com/top_up';
    const CYCLE_STORAGE_PREFIX = 'dsh.usageBar.cycle.v1:';
    /** Central policy thresholds. CNY amounts apply only to CNY; ratio limits apply to every currency. */
    const BALANCE_POLICY = Object.freeze({
      redBalanceCny: '1', orangeBalanceCny: '5', redRatio: '0.10', orangeRatio: '0.30',
      recheckDelayMs: 1200, topUpFollowUpDelaysMs: Object.freeze([2500, 6000, 12000]),
    });

    const DICTS = {
      en: {
        accountBalance: 'Account balance', todaySpend: "Today's spend", todayToken: 'Today Token', input: 'Input', output: 'Output',
        justUpdated: 'Just updated', minutesAgo: 'Updated {n} min ago', hoursAgo: 'Updated {n} hr ago', notSynced: 'Not synced yet',
        stalePrefix: 'Sync failed · ', refresh: 'Refresh', details: 'Usage details',
        topUp: 'Top up', topUpAccessible: 'Go to DeepSeek official top-up', limit: 'Cycle limit', remaining: '{p}% left', remainingUnknown: '— left',
        provisional: 'Temporary limit — available to calibrate', confirming: 'Confirming top-up…', calibrate: 'Calibrate limit',
        calibrateTitle: 'Calibrate cycle limit', calibrateHint: 'Set current balance as 100%, or enter the actual total after top-up.',
        useCurrent: 'Use current {amount} as 100%', manualLabel: 'Actual total after top-up', manualPlaceholder: 'Positive amount', confirm: 'Confirm', cancel: 'Cancel', invalidLimit: 'Enter a valid amount greater than 0.',
      },
      zh: {
        accountBalance: '账户余额', todaySpend: '今日花费', todayToken: '今日 Token', input: '输入', output: '输出',
        justUpdated: '刚刚更新', minutesAgo: '{n} 分钟前更新', hoursAgo: '{n} 小时前更新', notSynced: '尚未同步',
        stalePrefix: '同步失败 · ', refresh: '刷新', details: '用量详情',
        topUp: '去充值', topUpAccessible: '前往 DeepSeek 官方充值', limit: '本期上限', remaining: '剩余 {p}%', remainingUnknown: '剩余 —',
        provisional: '临时上限，可校准', confirming: '正在确认入账…', calibrate: '校准上限',
        calibrateTitle: '校准本期上限', calibrateHint: '可将当前余额设为100%，或填写实际充值后的总余额。',
        useCurrent: '将当前余额 {amount} 设为上限', manualLabel: '充值后的总余额', manualPlaceholder: '输入正数金额', confirm: '确认', cancel: '取消', invalidLimit: '请输入大于0的有效金额。',
      },
      ja: {
        accountBalance: 'アカウント残高', todaySpend: '本日の利用額', todayToken: '本日の Token', input: '入力', output: '出力',
        justUpdated: 'たった今更新', minutesAgo: '{n} 分前に更新', hoursAgo: '{n} 時間前に更新', notSynced: '未同期',
        stalePrefix: '同期失敗 · ', refresh: '更新', details: '利用明細',
      },
      es: {
        accountBalance: 'Saldo de la cuenta', todaySpend: 'Gasto de hoy', todayToken: 'Tokens de hoy', input: 'Entrada', output: 'Salida',
        justUpdated: 'Actualizado ahora', minutesAgo: 'Actualizado hace {n} min', hoursAgo: 'Actualizado hace {n} h', notSynced: 'Sin sincronizar',
        stalePrefix: 'Error de sincronización · ', refresh: 'Actualizar', details: 'Detalles de uso',
      },
      fr: {
        accountBalance: 'Solde du compte', todaySpend: "Dépense du jour", todayToken: "Tokens du jour", input: 'Entrée', output: 'Sortie',
        justUpdated: 'À jour', minutesAgo: 'Mis à jour il y a {n} min', hoursAgo: 'Mis à jour il y a {n} h', notSynced: 'Non synchronisé',
        stalePrefix: 'Échec de synchronisation · ', refresh: 'Actualiser', details: "Détails d'utilisation",
      },
      de: {
        accountBalance: 'Kontostand', todaySpend: 'Heutige Ausgaben', todayToken: 'Heutige Tokens', input: 'Eingabe', output: 'Ausgabe',
        justUpdated: 'Gerade aktualisiert', minutesAgo: 'Vor {n} Min. aktualisiert', hoursAgo: 'Vor {n} Std. aktualisiert', notSynced: 'Noch nicht synchronisiert',
        stalePrefix: 'Synchronisierung fehlgeschlagen · ', refresh: 'Aktualisieren', details: 'Nutzungsdetails',
      },
      ru: {
        accountBalance: 'Баланс аккаунта', todaySpend: 'Расход за сегодня', todayToken: 'Токены сегодня', input: 'Вход', output: 'Выход',
        justUpdated: 'Только что обновлено', minutesAgo: 'Обновлено {n} мин назад', hoursAgo: 'Обновлено {n} ч назад', notSynced: 'Ещё не синхронизировано',
        stalePrefix: 'Ошибка синхронизации · ', refresh: 'Обновить', details: 'Детали использования',
      },
      pt: {
        accountBalance: 'Saldo da conta', todaySpend: 'Gasto de hoje', todayToken: 'Tokens de hoje', input: 'Entrada', output: 'Saída',
        justUpdated: 'Atualizado agora', minutesAgo: 'Atualizado há {n} min', hoursAgo: 'Atualizado há {n} h', notSynced: 'Ainda não sincronizado',
        stalePrefix: 'Falha na sincronização · ', refresh: 'Atualizar', details: 'Detalhes de uso',
      },
    };

    /** Normalize a Platform decimal string into exact sign/digits/point parts. */
    function parseDecimal(text) {
      const raw = String(text).trim();
      const match = /^([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:[eE]([+-]?\d+))?$/.exec(raw);
      if (match === null) return null;
      const negative = match[1] === '-';
      const integer = match[2] !== undefined ? match[2] : '';
      const fraction = match[3] !== undefined ? match[3] : (match[4] !== undefined ? match[4] : '');
      const exponent = match[5] !== undefined ? Number(match[5]) : 0;
      if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > 10000) return null;
      const rawDigits = integer + fraction;
      const withoutLeading = rawDigits.replace(/^0+/, '');
      if (withoutLeading === '') return { negative: false, digits: '', point: 0 };
      const leadingZeros = rawDigits.length - withoutLeading.length;
      return { negative, digits: withoutLeading.replace(/0+$/, ''), point: integer.length - leadingZeros + exponent };
    }

    function groupDigits(digits) {
      return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    }

    function formatCents(cents, symbol) {
      const padded = cents.toString().padStart(3, '0');
      return symbol + groupDigits(padded.slice(0, -2)) + '.' + padded.slice(-2);
    }

    /** Match the currency presentation used by DSH Settings. */
    function formatBalance(amount, symbol) {
      const parsed = parseDecimal(amount);
      if (parsed === null) return symbol + '—';
      if (parsed.digits === '') return symbol + '0.00';
      const { digits, point, negative } = parsed;
      const shift = point - digits.length + 2;
      const magnitudeAtLeastCent = shift >= 0 || digits.length + shift >= 1;
      if (negative) {
        if (!magnitudeAtLeastCent) return '-' + symbol + '0.01';
        const whole = BigInt(digits);
        let cents;
        if (shift >= 0) cents = whole * (10n ** BigInt(shift));
        else {
          const divisor = 10n ** BigInt(-shift);
          cents = whole / divisor;
          if ((whole % divisor) * 2n >= divisor) cents += 1n;
        }
        return '-' + formatCents(cents, symbol);
      }
      if (!magnitudeAtLeastCent) return '<' + symbol + '0.01';
      const whole = BigInt(digits);
      const cents = shift >= 0 ? whole * (10n ** BigInt(shift)) : whole / (10n ** BigInt(-shift));
      return formatCents(cents, symbol);
    }

    function isPositiveBalance(amount) {
      const parsed = parseDecimal(amount);
      return parsed !== null && !parsed.negative && parsed.digits !== '';
    }

    /** Exact decimal comparison. Invalid values compare as equal. */
    function compareDecimal(left, right) {
      const a = parseDecimal(left);
      const b = parseDecimal(right);
      if (a === null || b === null) return 0;
      const ea = a.digits === '' ? 0 : a.point - a.digits.length;
      const eb = b.digits === '' ? 0 : b.point - b.digits.length;
      const min = Math.min(ea, eb);
      const signed = part => part.digits === ''
        ? 0n
        : (part.negative ? -1n : 1n) * BigInt(part.digits) * (10n ** BigInt((part.point - part.digits.length) - min));
      const av = signed(a);
      const bv = signed(b);
      return av < bv ? -1 : av > bv ? 1 : 0;
    }

    function maxDecimal(a, b) { return compareDecimal(a, b) >= 0 ? a : b; }

    /** Human-editable plain decimal for calibration input. */
    function plainDecimal(value) {
      const p = parseDecimal(value);
      if (p === null || p.digits === '') return '0';
      const sign = p.negative ? '-' : '';
      if (p.point <= 0) return sign + '0.' + '0'.repeat(-p.point) + p.digits;
      if (p.point >= p.digits.length) return sign + p.digits + '0'.repeat(p.point - p.digits.length);
      return sign + p.digits.slice(0, p.point) + '.' + p.digits.slice(p.point);
    }

    function currencySymbol(currency) {
      return currency === 'CNY' ? '¥' : '$';
    }

    /** Exact sum returned as an exponent decimal accepted by parseDecimal/formatBalance. */
    function addDecimals(values) {
      const parts = [];
      for (const value of values) {
        const parsed = parseDecimal(value);
        if (parsed === null) continue;
        if (parsed.digits === '') { parts.push({ n: 0n, e: 0 }); continue; }
        parts.push({
          n: (parsed.negative ? -1n : 1n) * BigInt(parsed.digits),
          e: parsed.point - parsed.digits.length,
        });
      }
      if (parts.length === 0) return '0e0';
      const min = Math.min(...parts.map(part => part.e));
      let sum = 0n;
      for (const part of parts) sum += part.n * (10n ** BigInt(part.e - min));
      return sum.toString() + 'e' + min;
    }

    /** Total usable balance for one currency: recharge wallet(s) plus positive granted funds. */
    function totalForCurrency(wallets, bonusWallets, currency) {
      const values = [
        ...wallets.filter(wallet => wallet.currency === currency).map(wallet => wallet.balance),
        ...bonusWallets.filter(wallet => wallet.currency === currency && isPositiveBalance(wallet.balance)).map(wallet => wallet.balance),
      ];
      if (values.length === 0) return null;
      return { currency, value: addDecimals(values), symbol: currencySymbol(currency) };
    }

    /** Available total in the primary wallet currency (CNY preferred, then USD, then first present). */
    function totalUsable(wallets, bonusWallets) {
      const currencies = [...new Set([
        ...wallets.map(wallet => wallet.currency),
        ...bonusWallets.filter(wallet => isPositiveBalance(wallet.balance)).map(wallet => wallet.currency),
      ])];
      if (currencies.length === 0) return null;
      const currency = currencies.includes('CNY') ? 'CNY' : currencies.includes('USD') ? 'USD' : currencies[0];
      return totalForCurrency(wallets, bonusWallets, currency === undefined ? '' : currency);
    }

    /** Recharge (non-granted) wallet total for one currency. */
    function rechargeForCurrency(wallets, currency) {
      const values = wallets.filter(wallet => wallet.currency === currency).map(wallet => wallet.balance);
      return values.length === 0 ? null : addDecimals(values);
    }

    /** Only official HTTPS top-up URLs are opened; anything else falls back to the official page. */
    function safeTopUpUrl(candidate) {
      if (typeof candidate === 'string' && candidate.length > 0) {
        try {
          const url = new URL(candidate);
          if (url.protocol === 'https:' && url.hostname === 'platform.deepseek.com' && (url.pathname === '/top_up' || url.pathname.startsWith('/top_up/'))) return url.href;
        } catch (_error) { /* fall through */ }
      }
      return OFFICIAL_TOP_UP;
    }

    /**
     * Balance-ring state. Raw precision is used; unknown never triggers a warning.
     * @returns {{tone:'good'|'warn'|'danger'|'neutral', ratio:number|null, percent:number|null, topUp:boolean}}
     */
    function balanceState(total, limit, fresh) {
      if (total === null || total === undefined) return { tone: 'neutral', ratio: null, percent: null, topUp: false };
      const current = parseDecimal(total.value);
      if (current === null) return { tone: 'neutral', ratio: null, percent: null, topUp: false };
      const zeroOrLess = compareDecimal(total.value, '0') <= 0;
      if (limit === null || limit === undefined) {
        let tone = 'neutral';
        if (zeroOrLess || (total.currency === 'CNY' && compareDecimal(total.value, BALANCE_POLICY.redBalanceCny) < 0)) tone = 'danger';
        else if (total.currency === 'CNY' && compareDecimal(total.value, BALANCE_POLICY.orangeBalanceCny) < 0) tone = 'warn';
        else tone = 'good';
        return { tone, ratio: null, percent: null, topUp: fresh && tone !== 'good' };
      }
      const cap = parseDecimal(limit);
      if (current === null || cap === null || cap.digits === '') return { tone: 'neutral', ratio: null, percent: null, topUp: false };
      let ratio = Number(total.value) / Number(limit);
      if (!Number.isFinite(ratio) || ratio < 0) ratio = 0;
      const capped = Math.min(1, ratio);
      let tone = 'good';
      if (zeroOrLess || (total.currency === 'CNY' && compareDecimal(total.value, BALANCE_POLICY.redBalanceCny) < 0) || ratio < Number(BALANCE_POLICY.redRatio)) tone = 'danger';
      else if ((total.currency === 'CNY' && compareDecimal(total.value, BALANCE_POLICY.orangeBalanceCny) < 0) || ratio < Number(BALANCE_POLICY.orangeRatio)) tone = 'warn';
      return { tone, ratio: capped, percent: Math.round(capped * 10000) / 100, topUp: fresh && tone !== 'good' };
    }

    /** Read a persisted limit cycle; invalid records are ignored. */
    function readCycleRecord(storage, accountId, currency) {
      if (accountId === null || typeof storage === 'undefined') return null;
      try {
        const raw = storage.getItem(CYCLE_STORAGE_PREFIX + encodeURIComponent(accountId) + ':' + currency);
        if (!raw) return null;
        const value = JSON.parse(raw);
        const limit = parseDecimal(value.limit);
        const recharge = parseDecimal(value.lastRecharge);
        if (limit === null || limit.digits === '' || limit.negative || recharge === null || recharge.negative) return null;
        if (value.accountId !== accountId || value.currency !== currency) return null;
        return {
          accountId, currency, limit: value.limit, lastRecharge: value.lastRecharge,
          updatedAt: Number.isFinite(value.updatedAt) ? value.updatedAt : 0,
          source: ['initial', 'auto', 'manual'].includes(value.source) ? value.source : 'initial',
        };
      } catch (_error) { return null; }
    }

    function writeCycleRecord(storage, record) {
      if (record.accountId === null || typeof storage === 'undefined') return;
      try { storage.setItem(CYCLE_STORAGE_PREFIX + encodeURIComponent(record.accountId) + ':' + record.currency, JSON.stringify(record)); }
      catch (_error) { /* Storage unavailable: keep the in-memory cycle for this session. */ }
    }

    /**
     * Compact K/M/B notation for token counts. Trims trailing zeros: 1280000 → 1.28M, 960000 → 960K.
     * @param {number} count token count.
     */
    function compactTokens(count) {
      if (!Number.isFinite(count) || count <= 0) return '0';
      const units = [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
      for (const [base, suffix] of units) {
        if (count >= base) {
          const scaled = count / base;
          const digits = scaled >= 100 ? 0 : scaled >= 10 ? 1 : 2;
          const fixed = scaled.toFixed(digits);
          // Trim only fractional trailing zeros; integer zeros are significant (960K, 100M).
          return (fixed.includes('.') ? fixed.replace(/\.?0+$/, '') : fixed) + suffix;
        }
      }
      return String(Math.round(count));
    }

    function fullInteger(count) {
      if (!Number.isFinite(count) || count < 0) return '—';
      return Math.round(count).toLocaleString('en-US');
    }

    /** Cost estimate shown with ≈, rounded only at display time. */
    function formatEstimatedCost(costYuan) {
      if (typeof costYuan !== 'number' || !Number.isFinite(costYuan) || costYuan < 0) return '—';
      if (costYuan > 0 && costYuan < 0.005) return '≈<¥0.01';
      return '≈¥' + costYuan.toFixed(2);
    }

    function relativeSync(t, timestamp, now) {
      if (!timestamp) return t('notSynced');
      const diff = Math.max(0, now - timestamp);
      if (diff < 60000) return t('justUpdated');
      const minutes = Math.floor(diff / 60000);
      if (minutes < 60) return t('minutesAgo').replace('{n}', String(minutes));
      return t('hoursAgo').replace('{n}', String(Math.floor(minutes / 60)));
    }

    const STYLE = `
.dsh-ub-root {
  --ub-accent: #2b6bff;
  --ub-accent-soft: #9bc2ff;
  --ub-track: var(--dsw-alias-border-l2);
  --ub-good: var(--dsw-alias-state-success-primary, #16a36a);
  --ub-warn: var(--dsw-alias-state-warn-primary, #e59a1a);
  --ub-danger: var(--dsw-alias-state-error-primary, #e5484d);
  position: relative;
  display: flex;
  flex: none;
  width: 100%;
  min-width: 0;
  height: 28px;
  box-sizing: border-box;
  font-family: inherit;
}
.dsh-ub-root::after {
  content: '';
  position: absolute;
  left: 20px;
  right: 20px;
  bottom: 0;
  height: 1px;
  background: var(--dsw-alias-border-l1);
  pointer-events: none;
}
.dsh-ub-root[data-rail='true'] {
  width: 36px;
  height: 36px;
}
.dsh-ub-root[data-rail='true']::after {
  left: 3px;
  right: 3px;
}
.dsh-ub-trigger {
  display: flex;
  align-items: center;
  box-sizing: border-box;
  width: 100%;
  height: 28px;
  margin: 0;
  padding: 0 20px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 13px;
  font-weight: 400;
  line-height: 20px;
  text-align: left;
  white-space: nowrap;
  cursor: pointer;
  user-select: none;
}
.dsh-ub-root[data-rail='true'] .dsh-ub-trigger {
  justify-content: center;
  width: 36px;
  height: 36px;
  padding: 0;
}
.dsh-ub-trigger:focus-visible {
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-brand-primary, #2b6bff));
  outline-offset: -2px;
}
@media (hover: hover) {
  .dsh-ub-trigger:hover { background: var(--dsw-alias-interactive-bg-hover); }
}
.dsh-ub-wallet { flex: none; display: block; color: var(--dsw-alias-label-secondary); }
.dsh-ub-balance-ring { flex: none; display: block; width: 16px; height: 16px; overflow: visible; transform: rotate(-90deg); }
.dsh-ub-balance-track { fill: none; stroke: var(--ub-track); stroke-width: 2.1; opacity: 0.58; }
.dsh-ub-balance-progress { fill: none; stroke-width: 2.2; stroke-linecap: round; transition: stroke-dasharray 700ms cubic-bezier(0.22, 1, 0.36, 1), stroke 260ms ease; }
.dsh-ub-balance-progress.dsh-ub-tone-good { stroke: var(--ub-good); }
.dsh-ub-balance-progress.dsh-ub-tone-warn { stroke: var(--ub-warn); }
.dsh-ub-balance-progress.dsh-ub-tone-danger { stroke: var(--ub-danger); }
.dsh-ub-balance-track.dsh-ub-tone-good { stroke: var(--ub-good); opacity: 0.5; }
.dsh-ub-balance-track.dsh-ub-tone-warn { stroke: var(--ub-warn); opacity: 0.62; }
.dsh-ub-balance-track.dsh-ub-tone-danger { stroke: var(--ub-danger); opacity: 0.72; }
.dsh-ub-amount {
  margin-left: 7px;
  color: var(--dsw-alias-label-secondary);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0;
}
.dsh-ub-ring {
  flex: none;
  display: block;
  width: 16px;
  height: 16px;
  margin-left: 20px;
  overflow: visible;
  transform: rotate(-90deg);
}
.dsh-ub-ring-track { fill: none; stroke: var(--ub-track); stroke-width: 2.2; opacity: 0.55; }
.dsh-ub-ring-input { fill: none; stroke: var(--ub-accent); stroke-width: 2.2; stroke-linecap: round; transition: stroke-dasharray 700ms cubic-bezier(0.22, 1, 0.36, 1); }
.dsh-ub-ring-output { fill: none; stroke: var(--ub-accent-soft); stroke-width: 2.2; stroke-linecap: round; transition: stroke-dasharray 700ms cubic-bezier(0.22, 1, 0.36, 1); }
.dsh-ub-token {
  margin-left: 6px;
  color: var(--dsw-alias-label-secondary);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0;
}
.dsh-ub-chevron { flex: none; display: block; margin-left: auto; color: var(--dsw-alias-label-secondary); opacity: 0.82; }
.dsh-ub-root[data-stale='true'] .dsh-ub-amount,
.dsh-ub-root[data-stale='true'] .dsh-ub-token { color: var(--dsw-alias-state-warn-primary); }
.dsh-ub-panel {
  position: absolute;
  left: 16px;
  right: 16px;
  bottom: calc(100% + 7px);
  z-index: 100;
  box-sizing: border-box;
  min-width: 0;
  padding: 14px 16px 12px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 12px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  box-shadow: 0 14px 34px -14px rgba(0, 0, 0, 0.28), 0 3px 10px -4px rgba(0, 0, 0, 0.10);
  font-family: inherit;
  animation: dsh-ub-pop 170ms cubic-bezier(0.22, 1, 0.36, 1);
  transform-origin: bottom center;
  white-space: normal;
  user-select: text;
}
.dsh-ub-root[data-rail='true'] .dsh-ub-panel {
  left: 8px;
  right: auto;
  width: 248px;
  max-width: calc(100vw - 24px);
}
.dsh-ub-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  min-width: 0;
  color: var(--dsw-alias-label-primary);
  font-size: 14px;
  line-height: 22px;
}
.dsh-ub-balance-block { display: flex; flex-direction: column; gap: 3px; }
.dsh-ub-metrics { display: flex; flex-direction: column; gap: 8px; margin-top: 10px; }
.dsh-ub-label { flex: none; white-space: nowrap; }
.dsh-ub-label-group { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-width: 0; }
.dsh-ub-topup-link {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  color: var(--ub-accent);
  font-size: 12px;
  line-height: 18px;
  font-weight: 500;
  white-space: nowrap;
  text-decoration: none;
}
.dsh-ub-topup-link:hover { text-decoration: underline; text-underline-offset: 2px; }
.dsh-ub-topup-link:focus-visible { outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--ub-accent)); outline-offset: 2px; border-radius: 3px; }
.dsh-ub-topup-link svg { display: block; }
.dsh-ub-value {
  min-width: 0;
  margin-left: auto;
  overflow: hidden;
  color: var(--dsw-alias-label-primary);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-ub-subrow {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
  font-variant-numeric: tabular-nums;
}
.dsh-ub-subrow > span { white-space: nowrap; }
.dsh-ub-rem-good { color: var(--ub-good); font-weight: 500; }
.dsh-ub-rem-warn { color: var(--ub-warn); font-weight: 500; }
.dsh-ub-rem-danger { color: var(--ub-danger); font-weight: 500; }
.dsh-ub-hint { color: var(--ub-accent); font-size: 11.5px; line-height: 17px; }
.dsh-ub-legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 34px;
  margin-top: 8px;
  color: var(--dsw-alias-label-secondary);
  font-size: 13px;
  line-height: 18px;
  font-variant-numeric: tabular-nums;
}
.dsh-ub-legend-item { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
.dsh-ub-dot { flex: none; display: block; width: 8px; height: 8px; border-radius: 50%; }
.dsh-ub-dot[data-series='input'] { background: var(--ub-accent); }
.dsh-ub-dot[data-series='output'] { background: var(--ub-accent-soft); }
.dsh-ub-legend[data-ready='false'] .dsh-ub-dot { opacity: 0.45; }
.dsh-ub-divider { height: 1px; margin: 12px 0 6px; background: var(--dsw-alias-border-l1); }
.dsh-ub-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 24px; }
.dsh-ub-foot-actions { flex: none; display: inline-flex; align-items: center; gap: 6px; }
.dsh-ub-calibrate-trigger {
  margin: 0;
  padding: 3px 4px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  white-space: nowrap;
  cursor: pointer;
}
.dsh-ub-calibrate-trigger:hover:not(:disabled) { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-interactive-bg-hover); }
.dsh-ub-calibrate-trigger:disabled { opacity: 0.45; cursor: default; }
.dsh-ub-calibrate-trigger:focus-visible { outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--ub-accent)); outline-offset: 0; }
.dsh-ub-sync {
  min-width: 0;
  overflow: hidden;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  line-height: 18px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.dsh-ub-sync[data-stale='true'] { color: var(--dsw-alias-state-warn-primary); }
.dsh-ub-refresh {
  flex: none;
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  margin: 0 -2px 0 0;
  padding: 0;
  border: 0;
  border-radius: var(--dsw-radius-sm, 6px);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  cursor: pointer;
}
.dsh-ub-refresh svg { display: block; }
.dsh-ub-refresh:focus-visible { outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-brand-primary, #2b6bff)); outline-offset: -2px; }
@media (hover: hover) {
  .dsh-ub-refresh:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
}
.dsh-ub-refresh:active { transform: scale(0.94); }
.dsh-ub-refresh[data-busy='true'] { cursor: default; opacity: 0.72; }
.dsh-ub-refresh[data-busy='true'] svg { animation: dsh-ub-spin 850ms linear infinite; }
.dsh-ub-calibration {
  display: flex;
  flex-direction: column;
  gap: 7px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--dsw-alias-border-l1);
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-primary);
}
.dsh-ub-cal-title { font-weight: 600; }
.dsh-ub-cal-hint { color: var(--dsw-alias-label-secondary); }
.dsh-ub-cal-preset {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 30px;
  padding: 4px 9px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  cursor: pointer;
}
.dsh-ub-cal-preset:hover:not(:disabled) { border-color: var(--dsw-alias-border-l2); }
.dsh-ub-cal-preset:disabled { opacity: 0.45; cursor: default; }
.dsh-ub-cal-form { display: flex; align-items: center; gap: 6px; }
.dsh-ub-cal-input {
  flex: 1;
  min-width: 0;
  height: 30px;
  box-sizing: border-box;
  padding: 4px 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  outline: none;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font: inherit;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.dsh-ub-cal-input:focus { border-color: var(--ub-accent); box-shadow: 0 0 0 1px var(--ub-accent); }
.dsh-ub-cal-input::placeholder { color: var(--dsw-alias-label-secondary); opacity: 0.75; }
.dsh-ub-cal-submit, .dsh-ub-cal-cancel {
  height: 30px;
  box-sizing: border-box;
  padding: 4px 10px;
  border-radius: 8px;
  font: inherit;
  font-size: 12px;
  line-height: 18px;
  cursor: pointer;
  white-space: nowrap;
}
.dsh-ub-cal-submit { border: 1px solid var(--dsw-alias-label-primary); background: var(--dsw-alias-label-primary); color: var(--dsw-alias-bg-base); }
.dsh-ub-cal-submit:disabled { opacity: 0.4; cursor: default; }
.dsh-ub-cal-cancel { align-self: flex-start; border: 0; padding: 2px 0; background: transparent; color: var(--dsw-alias-label-secondary); }
.dsh-ub-cal-cancel:hover { color: var(--dsw-alias-label-primary); }
.dsh-ub-cal-submit:focus-visible, .dsh-ub-cal-cancel:focus-visible, .dsh-ub-cal-preset:focus-visible { outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--ub-accent)); outline-offset: 1px; }
.dsh-ub-cal-error { color: var(--ub-danger); }
@keyframes dsh-ub-pop {
  from { opacity: 0; transform: translateY(3px) scale(0.985); }
  to { opacity: 1; transform: none; }
}
@keyframes dsh-ub-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .dsh-ub-panel { animation: none; }
  .dsh-ub-ring-input, .dsh-ub-ring-output { transition: none; }
  .dsh-ub-balance-progress { transition: none; }
  .dsh-ub-refresh[data-busy='true'] svg { animation: none; }
}
`;

    function WalletGlyph({ size = 16 }) {
      return h('svg', { className: 'dsh-ub-wallet', width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true, focusable: 'false' },
        h('rect', { x: 1.6, y: 3.9, width: 12.8, height: 9, rx: 1.9, stroke: 'currentColor', strokeWidth: 1.25 }),
        h('path', { d: 'M4.05 3.9V2.95c0-.5.4-.9.9-.9h7.1', stroke: 'currentColor', strokeWidth: 1.25, strokeLinecap: 'round' }),
        h('path', { d: 'M10.1 6.75h4.3v3.35h-4.3a1.68 1.68 0 0 1 0-3.35Z', stroke: 'currentColor', strokeWidth: 1.25, strokeLinejoin: 'round' }),
        h('circle', { cx: 10.2, cy: 8.425, r: 0.72, fill: 'currentColor' }),
      );
    }

    function ChevronUp() {
      return h('svg', { className: 'dsh-ub-chevron', width: 12, height: 12, viewBox: '0 0 12 12', fill: 'none', 'aria-hidden': true, focusable: 'false' },
        h('path', { d: 'M2.35 7.55 6 3.9l3.65 3.65', stroke: 'currentColor', strokeWidth: 1.35, strokeLinecap: 'round', strokeLinejoin: 'round' }),
      );
    }

    function RefreshGlyph() {
      return h('svg', { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true, focusable: 'false' },
        h('path', { d: 'M13.25 5.45A5.55 5.55 0 1 0 13.55 8', stroke: 'currentColor', strokeWidth: 1.35, strokeLinecap: 'round', strokeLinejoin: 'round' }),
        h('path', { d: 'M13.45 2.55v3.1h-3.1', stroke: 'currentColor', strokeWidth: 1.35, strokeLinecap: 'round', strokeLinejoin: 'round' }),
      );
    }

    /** Donut: deep-blue input share followed by light-blue output share; neutral empty when unknown/zero. */
    function TokenRing({ inputRatio, outputRatio, active }) {
      const inputPct = active ? Math.max(0, Math.min(1, inputRatio)) * 100 : 0;
      const outputPct = active ? Math.max(0, Math.min(1, outputRatio)) * 100 : 0;
      return h('svg', { className: 'dsh-ub-ring', viewBox: '0 0 16 16', 'aria-hidden': true, focusable: 'false' },
        h('circle', { className: 'dsh-ub-ring-track', cx: 8, cy: 8, r: 6 }),
        inputPct > 0 && h('circle', {
          className: 'dsh-ub-ring-input', cx: 8, cy: 8, r: 6, pathLength: 100,
          strokeDasharray: inputPct.toFixed(3) + ' ' + (100 - inputPct).toFixed(3), strokeDashoffset: 0,
        }),
        outputPct > 0 && h('circle', {
          className: 'dsh-ub-ring-output', cx: 8, cy: 8, r: 6, pathLength: 100,
          strokeDasharray: outputPct.toFixed(3) + ' ' + (100 - outputPct).toFixed(3), strokeDashoffset: (-inputPct).toString(),
        }),
      );
    }

    function BalanceRing({ ratio, tone, zero }) {
      const pct = ratio === null ? 0 : Math.max(0, Math.min(1, ratio)) * 100;
      return h('svg', { className: 'dsh-ub-balance-ring', viewBox: '0 0 16 16', 'aria-hidden': true, focusable: 'false' },
        h('circle', { className: 'dsh-ub-balance-track' + (zero && tone !== 'neutral' ? ' dsh-ub-tone-' + tone : ''), cx: 8, cy: 8, r: 6 }),
        pct > 0 && h('circle', {
          className: 'dsh-ub-balance-progress dsh-ub-tone-' + tone, cx: 8, cy: 8, r: 6, pathLength: 100,
          strokeDasharray: pct.toFixed(3) + ' ' + (100 - pct).toFixed(3), strokeDashoffset: 0,
        }),
      );
    }

    function ArrowUpRight() {
      return h('svg', { width: 11, height: 11, viewBox: '0 0 12 12', fill: 'none', 'aria-hidden': true, focusable: 'false' },
        h('path', { d: 'M3.25 8.75 8.75 3.25M4.4 3.25h4.35v4.35', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }),
      );
    }

    function UsageBar({ t, useBalance, useUsage, wake, refreshNow, calibrateLimit, followTopUp, wide = true }) {
      const state = useBalance(value => value);
      const usage = useUsage(value => value);
      const [open, setOpen] = React.useState(false);
      const [busy, setBusy] = React.useState(false);
      const [calibrating, setCalibrating] = React.useState(false);
      const [draft, setDraft] = React.useState('');
      const [calibrationError, setCalibrationError] = React.useState('');
      const [, rerender] = React.useState(0);
      const rootRef = React.useRef(null);
      const triggerRef = React.useRef(null);
      React.useEffect(() => { wake(); }, [wake]);
      React.useEffect(() => { setCalibrating(false); setCalibrationError(''); setDraft(''); }, [state.status === 'ready' ? state.cycleKey : state.status]);
      React.useEffect(() => {
        if (!open) return undefined;
        const onKeyDown = (event) => {
          if (event.key !== 'Escape') return;
          event.preventDefault();
          setOpen(false);
          setCalibrating(false);
          if (triggerRef.current) triggerRef.current.focus();
        };
        const onPointerDown = (event) => {
          if (rootRef.current && !rootRef.current.contains(event.target)) { setOpen(false); setCalibrating(false); }
        };
        document.addEventListener('keydown', onKeyDown);
        document.addEventListener('pointerdown', onPointerDown, true);
        return () => {
          document.removeEventListener('keydown', onKeyDown);
          document.removeEventListener('pointerdown', onPointerDown, true);
        };
      }, [open]);
      React.useEffect(() => {
        if (!open) return undefined;
        const timer = setInterval(() => { rerender(value => value + 1); }, 15000);
        return () => clearInterval(timer);
      }, [open]);
      if (state.status === 'hidden') return null;

      const balanceReady = state.status === 'ready';
      const amount = balanceReady && state.total ? formatBalance(state.total.value, state.total.symbol) : '—';
      const fresh = balanceReady && state.stale !== true;
      const cycle = balanceReady ? state.cycle : null;
      const limit = cycle && cycle.limit ? cycle.limit : null;
      const limitText = limit !== null && state.total ? formatBalance(limit, state.total.symbol) : '—';
      const bs = balanceState(balanceReady ? state.total : null, limit, fresh);
      const balanceZero = balanceReady && state.total !== null && state.total !== undefined && compareDecimal(state.total.value, '0') <= 0;
      const remainingText = bs.percent === null ? t('remainingUnknown') : t('remaining').replace('{p}', String(bs.percent));
      const positiveCurrent = fresh && state.total !== null && state.total !== undefined && compareDecimal(state.total.value, '0') > 0;
      const canCalibrate = fresh && state.total !== null && state.total !== undefined && limit !== null;
      const topUpHref = safeTopUpUrl(state.topUpUrl);
      const usageReady = usage.status === 'ready';
      const totalTokens = usageReady ? usage.tokens.total : null;
      const inputTokens = usageReady ? usage.tokens.input : null;
      const outputTokens = usageReady ? usage.tokens.output : null;
      const activeRing = usageReady && totalTokens > 0;
      const inputRatio = activeRing ? inputTokens / totalTokens : 0;
      const outputRatio = activeRing ? outputTokens / totalTokens : 0;
      const tokenCompact = usageReady ? compactTokens(totalTokens) : '—';
      const tokenFull = usageReady ? fullInteger(totalTokens) : '—';
      const inputCompact = usageReady ? compactTokens(inputTokens) : '—';
      const outputCompact = usageReady ? compactTokens(outputTokens) : '—';
      const spend = usageReady ? formatEstimatedCost(usage.costYuan) : '—';
      const balanceStale = balanceReady && state.stale === true;
      const usageStale = usageReady && usage.stale === true;
      const stale = balanceStale || usageStale || (!balanceReady && state.status === 'unavailable') || (!usageReady && usage.status === 'unavailable');
      const lastSynced = Math.max(balanceReady ? state.syncedAt || 0 : 0, usageReady ? usage.generatedAt || 0 : 0);
      let syncText = relativeSync(t, lastSynced, Date.now());
      if (stale && lastSynced > 0) syncText = t('stalePrefix') + syncText;
      const label = t('accountBalance') + ' ' + amount + '，' + t('todayToken') + ' ' + (usageReady ? tokenFull : '—');

      const manualRefresh = () => {
        if (busy) return;
        setBusy(true);
        Promise.resolve(refreshNow()).catch(() => {}).then(() => { setBusy(false); });
      };
      const toggle = () => { setOpen(value => { if (value) setCalibrating(false); return !value; }); };

      const ring = h(TokenRing, { inputRatio, outputRatio, active: activeRing });
      const balanceRing = h(BalanceRing, { ratio: bs.ratio, tone: bs.tone, zero: balanceZero });
      const trigger = h('button', {
        ref: triggerRef, type: 'button', className: 'dsh-ub-trigger',
        onClick: toggle, 'aria-expanded': open, 'aria-haspopup': 'dialog', 'aria-controls': PANEL_ID,
        'aria-label': label, title: wide ? undefined : amount + ' · ' + (usageReady ? tokenCompact : '—'),
      },
        balanceRing,
        wide && h('span', { className: 'dsh-ub-amount' }, amount),
        wide && ring,
        wide && h('span', { className: 'dsh-ub-token' }, tokenCompact),
        wide && h(ChevronUp),
      );

      const openCalibration = () => {
        setDraft(positiveCurrent ? plainDecimal(state.total.value) : '');
        setCalibrationError('');
        setCalibrating(true);
      };
      const submitCalibration = (value) => {
        const trimmed = value.trim();
        const parsed = parseDecimal(trimmed);
        if (parsed === null || parsed.negative || parsed.digits === '') { setCalibrationError(t('invalidLimit')); return; }
        if (calibrateLimit(trimmed) === true) { setCalibrating(false); setCalibrationError(''); }
        else setCalibrationError(t('invalidLimit'));
      };

      const panel = open && h('div', { id: PANEL_ID, className: 'dsh-ub-panel', role: 'dialog', 'aria-label': t('details'), 'aria-modal': false },
        h('div', { className: 'dsh-ub-balance-block' },
          h('div', { className: 'dsh-ub-row' },
            h('span', { className: 'dsh-ub-label-group' },
              h('span', { className: 'dsh-ub-label' }, t('accountBalance')),
              bs.topUp && h('a', {
                className: 'dsh-ub-topup-link', href: topUpHref, target: '_blank', rel: 'noopener noreferrer', 'aria-label': t('topUpAccessible'),
                onClick: () => { followTopUp(); },
              }, t('topUp'), h(ArrowUpRight)),
            ),
            h('span', { className: 'dsh-ub-value', 'data-field': 'balance' }, amount),
          ),
          h('div', { className: 'dsh-ub-subrow', 'data-tone': bs.tone },
            h('span', { className: 'dsh-ub-limit', 'data-field': 'limit' }, t('limit') + ' ' + limitText),
            h('span', { className: 'dsh-ub-remaining dsh-ub-rem-' + bs.tone, 'data-field': 'remaining' }, remainingText),
          ),
          cycle && cycle.pending && h('div', { className: 'dsh-ub-hint', role: 'status' }, t('confirming')),
          cycle && !cycle.pending && cycle.source === 'initial' && h('div', { className: 'dsh-ub-hint' }, t('provisional')),
        ),
        h('div', { className: 'dsh-ub-metrics' },
          h('div', { className: 'dsh-ub-row' }, h('span', { className: 'dsh-ub-label' }, t('todaySpend')), h('span', { className: 'dsh-ub-value', 'data-field': 'spend' }, spend)),
          h('div', { className: 'dsh-ub-row' }, h('span', { className: 'dsh-ub-label' }, t('todayToken')), h('span', { className: 'dsh-ub-value', 'data-field': 'tokens' }, tokenFull)),
        ),
        h('div', { className: 'dsh-ub-legend', 'data-ready': usageReady ? 'true' : 'false' },
          h('span', { className: 'dsh-ub-legend-item' }, h('i', { className: 'dsh-ub-dot', 'data-series': 'input' }), t('input') + ' ' + inputCompact),
          h('span', { className: 'dsh-ub-legend-item' }, h('i', { className: 'dsh-ub-dot', 'data-series': 'output' }), t('output') + ' ' + outputCompact),
        ),
        h('div', { className: 'dsh-ub-divider' }),
        h('div', { className: 'dsh-ub-foot' },
          h('span', { className: 'dsh-ub-sync', 'data-stale': stale ? 'true' : 'false' }, syncText),
          h('span', { className: 'dsh-ub-foot-actions' },
            h('button', {
              type: 'button', className: 'dsh-ub-calibrate-trigger', disabled: !canCalibrate, 'aria-expanded': calibrating,
              onClick: () => { if (calibrating) setCalibrating(false); else openCalibration(); },
            }, t('calibrate')),
            h('button', {
              type: 'button', className: 'dsh-ub-refresh', 'aria-label': t('refresh'), title: t('refresh'),
              'data-busy': busy ? 'true' : 'false', disabled: busy, onClick: manualRefresh,
            }, h(RefreshGlyph)),
          ),
        ),
        calibrating && h('div', { className: 'dsh-ub-calibration' },
          h('div', { className: 'dsh-ub-cal-title' }, t('calibrateTitle')),
          h('div', { className: 'dsh-ub-cal-hint' }, t('calibrateHint')),
          h('button', {
            type: 'button', className: 'dsh-ub-cal-preset', disabled: !positiveCurrent,
            onClick: () => submitCalibration(plainDecimal(state.total.value)),
          }, t('useCurrent').replace('{amount}', positiveCurrent ? amount : '—')),
          h('form', { className: 'dsh-ub-cal-form', onSubmit: (event) => { event.preventDefault(); submitCalibration(draft); } },
            h('input', {
              className: 'dsh-ub-cal-input', type: 'text', inputMode: 'decimal', autoComplete: 'off', spellCheck: false,
              value: draft, placeholder: t('manualPlaceholder'), 'aria-label': t('manualLabel'),
              onChange: (event) => { setDraft(event.target.value); setCalibrationError(''); },
            }),
            h('button', { type: 'submit', className: 'dsh-ub-cal-submit', disabled: draft.trim() === '' }, t('confirm')),
          ),
          calibrationError !== '' && h('div', { className: 'dsh-ub-cal-error', role: 'alert' }, calibrationError),
          h('button', { type: 'button', className: 'dsh-ub-cal-cancel', onClick: () => { setCalibrating(false); setCalibrationError(''); } }, t('cancel')),
        ),
      );

      return h(React.Fragment, null,
        h('style', { key: 'style' }, STYLE),
        h('div', {
          key: 'root', ref: rootRef, className: 'dsh-ub-root', 'data-rail': wide === false ? 'true' : 'false',
          'data-stale': stale ? 'true' : 'false', 'data-state': state.status, 'data-usage-state': usage.status, 'data-open': open ? 'true' : 'false',
        }, trigger, panel),
      );
    }

    return {
      inject: ['slots', 'locale', 'remote', 'remote.account', 'accountUi'],
      apply(ctx) {
        const localized = Object.fromEntries(Object.entries(DICTS).map(([code, dict]) => [code, code === 'zh' ? dict : { ...DICTS.en, ...dict }]));
        ctx.effect(() => ctx.locale.register(NS, localized), 'dsh-meter: dictionaries');

        let balanceSnapshot = { status: 'hidden' };
        let usageSnapshot = { status: 'loading', tokens: ZERO_TOKENS, costYuan: null, generatedAt: 0 };
        const balanceListeners = new Set();
        const usageListeners = new Set();
        let disposed = false;
        let signedIn = false;
        let revision = 0;
        let refreshing;
        let usageRefreshing;
        let knownAccountId = null;
        let pendingTopUp = null;
        let pendingSeq = 0;
        let ephemeralCycles = new Map();
        const followTimers = new Set();
        let storage;
        try { storage = globalThis.localStorage; } catch (_error) { storage = undefined; }

        const publishBalance = (next) => {
          if (disposed) return;
          balanceSnapshot = next;
          for (const listener of [...balanceListeners]) listener();
        };
        const publishUsage = (next) => {
          if (disposed) return;
          usageSnapshot = next;
          for (const listener of [...usageListeners]) listener();
        };
        const balanceStore = {
          getSnapshot: () => balanceSnapshot,
          subscribe: (listener) => { balanceListeners.add(listener); return () => { balanceListeners.delete(listener); }; },
        };
        const usageStore = {
          getSnapshot: () => usageSnapshot,
          subscribe: (listener) => { usageListeners.add(listener); return () => { usageListeners.delete(listener); }; },
        };

        const cycleKeyOf = (accountId, currency, generation) => (accountId === null ? 'g' + generation : 'a:' + encodeURIComponent(accountId)) + ':' + currency;
        const pendingKeyOf = (cycleKey, generation) => `${generation}|${cycleKey}`;
        let pendingOwnerKey = null;

        function readStoredCycle(accountId, currency, generation) {
          if (accountId === null) return ephemeralCycles.get(generation + ':' + currency) || null;
          return readCycleRecord(storage, accountId, currency);
        }
        function writeStoredCycle(accountId, currency, generation, record) {
          if (accountId === null) ephemeralCycles.set(generation + ':' + currency, record);
          else writeCycleRecord(storage, record);
        }
        function viewCycle(record, pending) {
          return {
            limit: record.limit ?? null, lastRecharge: record.lastRecharge, updatedAt: record.updatedAt,
            source: record.source ?? null, pending,
          };
        }
        /**
         * Separate recharge-wallet and total-balance accounting.
         * - normal consumption / bonus-only changes never reset the limit;
         * - a rise in the recharge wallet opens one pending top-up, rechecked with a fresh network read;
         * - only a higher recharge wallet on that recheck commits a new cycle limit and resets once.
         */
        function observeCycle({ accountId, currency, total, recharge, generation }) {
          const now = Date.now();
          const cycleKey = cycleKeyOf(accountId, currency, generation);
          const ownerKey = pendingKeyOf(cycleKey, generation);
          let record = readStoredCycle(accountId, currency, generation);
          if (record === null) {
            if (total === null || compareDecimal(total.value, '0') <= 0) {
              return { cycleKey, record: { accountId, currency, limit: null, lastRecharge: recharge ?? '0e0', updatedAt: now, source: null }, pending: false };
            }
            record = { accountId, currency, limit: total.value, lastRecharge: recharge ?? '0e0', updatedAt: now, source: 'initial' };
            writeStoredCycle(accountId, currency, generation, record);
            return { cycleKey, record, pending: false };
          }
          if (pendingTopUp !== null && pendingTopUp.ownerKey === ownerKey) {
            if (total !== null) pendingTopUp.firstTotal = maxDecimal(pendingTopUp.firstTotal, total.value);
            return { cycleKey, record: pendingTopUp.record, pending: true };
          }
          if (recharge !== null && total !== null && compareDecimal(total.value, '0') > 0 && compareDecimal(recharge, record.lastRecharge) > 0) {
            const pending = {
              seq: ++pendingSeq, generation, currency, accountId, cycleKey, ownerKey, preRecharge: record.lastRecharge,
              firstTotal: total.value, record: { ...record },
            };
            pendingTopUp = pending;
            pendingOwnerKey = ownerKey;
            scheduleTopUpRecheck(pending);
            return { cycleKey, record, pending: true };
          }
          if (recharge !== null && recharge !== record.lastRecharge) {
            record = { ...record, lastRecharge: recharge, updatedAt: now };
            writeStoredCycle(accountId, currency, generation, record);
          }
          return { cycleKey, record, pending: false };
        }

        function scheduleTopUpRecheck(pending) {
          setTimeout(async () => {
            if (disposed || revision !== pending.generation || pendingTopUp !== pending || pendingSeq !== pending.seq) return;
            let result = null;
            try {
              const metadata = ctx.accountUi.clientMetadata(ctx.locale.getSnapshot().active);
              result = await ctx.remote.account.getBalance(metadata);
            } catch (_error) { result = null; }
            if (disposed || revision !== pending.generation || pendingTopUp !== pending || pendingSeq !== pending.seq) return;
            const clearPending = (record) => {
              pendingTopUp = null;
              pendingOwnerKey = null;
              if (balanceSnapshot.status === 'ready' && balanceSnapshot.cycleKey === pending.cycleKey) {
                publishBalance({ ...balanceSnapshot, cycle: viewCycle(record, false) });
              }
            };
            if (result === null || !result.ok || result.value === null || result.value.status !== 'ready') {
              // Never confirm from cache. The next independent valid observation starts a fresh check.
              clearPending(pending.record);
              return;
            }
            let wallets;
            let bonusWallets;
            try {
              wallets = result.value.value.map(wallet => ({ currency: wallet.currency, balance: wallet.balance }));
              bonusWallets = result.value.bonusWallets.map(wallet => ({ currency: wallet.currency, balance: wallet.balance }));
            } catch (_error) { clearPending(pending.record); return; }
            const currentRecharge = rechargeForCurrency(wallets, pending.currency);
            const currentTotal = totalForCurrency(wallets, bonusWallets, pending.currency);
            if (currentRecharge === null || currentTotal === null) { clearPending(pending.record); return; }
            let next;
            if (compareDecimal(currentRecharge, pending.preRecharge) > 0 && compareDecimal(currentTotal.value, '0') > 0) {
              const limit = maxDecimal(pending.firstTotal, currentTotal.value);
              next = { ...pending.record, limit, lastRecharge: currentRecharge, updatedAt: Date.now(), source: 'auto' };
            } else {
              next = { ...pending.record, lastRecharge: currentRecharge, updatedAt: Date.now() };
            }
            writeStoredCycle(pending.accountId, pending.currency, pending.generation, next);
            clearPending(next);
          }, BALANCE_POLICY.recheckDelayMs);
        }

        const calibrateLimit = (value) => {
          if (balanceSnapshot.status !== 'ready' || balanceSnapshot.stale === true || !balanceSnapshot.total || balanceSnapshot.cycleKey === null) return false;
          const parsed = parseDecimal(value);
          if (parsed === null || parsed.negative || parsed.digits === '') return false;
          const record = {
            accountId: balanceSnapshot.accountId, currency: balanceSnapshot.total.currency,
            limit: value, lastRecharge: balanceSnapshot.recharge ?? balanceSnapshot.cycle.lastRecharge,
            updatedAt: Date.now(), source: 'manual',
          };
          pendingTopUp = null;
          pendingOwnerKey = null;
          pendingSeq += 1;
          writeStoredCycle(record.accountId, record.currency, revision, record);
          publishBalance({ ...balanceSnapshot, cycle: viewCycle(record, false) });
          return true;
        };

        const followTopUp = () => {
          for (const delay of BALANCE_POLICY.topUpFollowUpDelaysMs) {
            const timer = setTimeout(() => {
              followTimers.delete(timer);
              if (!disposed && signedIn && (typeof document === 'undefined' || document.visibilityState !== 'hidden')) void refresh();
            }, delay);
            followTimers.add(timer);
          }
        };

        const balanceFailed = () => {
          if (balanceSnapshot.status === 'ready') publishBalance({ ...balanceSnapshot, stale: true });
          else publishBalance({ status: 'unavailable' });
        };

        const refresh = () => {
          if (disposed || !signedIn) return Promise.resolve();
          if (refreshing !== undefined) return refreshing;
          const generation = revision;
          if (balanceSnapshot.status === 'unavailable') publishBalance({ status: 'loading' });
          const request = (async () => {
            try {
              const metadata = ctx.accountUi.clientMetadata(ctx.locale.getSnapshot().active);
              let profileResult = null;
              try { profileResult = await ctx.remote.account.getProfile(metadata); } catch (_error) { profileResult = null; }
              const result = await ctx.remote.account.getBalance(metadata);
              if (disposed || generation !== revision) return;
              if (profileResult !== null && profileResult.ok && profileResult.value && profileResult.value.status === 'ready' && profileResult.value.value && profileResult.value.value.id) {
                knownAccountId = String(profileResult.value.value.id);
              }
              if (!result.ok) { balanceFailed(); return; }
              const value = result.value;
              if (value === null) { publishBalance({ status: 'hidden' }); return; }
              if (value.status !== 'ready') { balanceFailed(); return; }
              const wallets = value.value.map(wallet => ({ currency: wallet.currency, balance: wallet.balance }));
              const bonusWallets = value.bonusWallets.map(wallet => ({ currency: wallet.currency, balance: wallet.balance }));
              const total = totalUsable(wallets, bonusWallets);
              const currency = total === null ? null : total.currency;
              const recharge = currency === null ? null : rechargeForCurrency(wallets, currency);
              const observed = currency === null ? null : observeCycle({
                accountId: knownAccountId, currency, total, recharge, generation,
              });
              const view = ctx.accountUi.getSnapshot().view;
              publishBalance({
                status: 'ready', wallets, bonusWallets, total,
                topUpUrl: view?.links?.topUpUrl, syncedAt: Date.now(), stale: false,
                accountId: knownAccountId, recharge, cycleKey: observed === null ? null : observed.cycleKey,
                cycle: observed === null ? null : viewCycle(observed.record, observed.pending),
              });
            } catch (error) {
              if (disposed || generation !== revision) return;
              console.error('[dsh-meter] account balance read failed', error);
              balanceFailed();
            }
          })();
          refreshing = request;
          void request.finally(() => { if (refreshing === request) refreshing = undefined; });
          return request;
        };

        const refreshUsage = () => {
          if (disposed || !signedIn) return Promise.resolve();
          if (usageRefreshing !== undefined) return usageRefreshing;
          const previous = usageSnapshot;
          const generation = revision;
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), USAGE_FETCH_TIMEOUT_MS);
          const request = (async () => {
            try {
              const response = await fetch(USAGE_PATH, {
                method: 'GET', cache: 'no-store', credentials: 'same-origin',
                headers: { accept: 'application/json' }, signal: controller.signal,
              });
              if (!response.ok) throw new Error('usage route returned ' + response.status);
              const value = await response.json();
              if (disposed || generation !== revision) return;
              if (!value || value.ok !== true || !value.tokens) throw new Error('usage route returned an invalid payload');
              const tokens = {
                input: Number(value.tokens.input) || 0,
                output: Number(value.tokens.output) || 0,
                cacheRead: Number(value.tokens.cacheRead) || 0,
                cacheWrite: Number(value.tokens.cacheWrite) || 0,
                uncachedInput: Number(value.tokens.uncachedInput) || 0,
                total: Number(value.tokens.total) || 0,
              };
              publishUsage({
                status: 'ready', tokens, costYuan: typeof value.costYuan === 'number' ? value.costYuan : null,
                generatedAt: Number(value.generatedAt) || Date.now(), stale: false, requests: Number(value.requests) || 0,
              });
              // A completed model request raises the persisted total: calibrate balance immediately.
              if (previous.status === 'ready' && tokens.total > previous.tokens.total) void refresh();
            } catch (error) {
              if (disposed || generation !== revision) return;
              console.error('[dsh-meter] daily usage read failed', error);
              if (usageSnapshot.status === 'ready') publishUsage({ ...usageSnapshot, stale: true });
              else publishUsage({ status: 'unavailable', tokens: ZERO_TOKENS, costYuan: null, generatedAt: 0 });
            } finally {
              clearTimeout(timeout);
            }
          })();
          usageRefreshing = request;
          void request.finally(() => { if (usageRefreshing === request) usageRefreshing = undefined; });
          return request;
        };

        const refreshNow = () => Promise.all([refresh(), refreshUsage()]).then(() => undefined);
        const wake = () => {
          if (disposed || !signedIn) return;
          if (balanceSnapshot.status === 'unavailable') void refresh();
          if (usageSnapshot.status === 'unavailable' || usageSnapshot.status === 'ready') void refreshUsage();
        };

        const sync = (state, reset) => {
          if (disposed) return;
          const active = state.view !== undefined && state.view.status === 'credential-stored' && !state.failed;
          if (!active) {
            signedIn = false;
            revision += 1;
            refreshing = undefined;
            usageRefreshing = undefined;
            knownAccountId = null;
            pendingTopUp = null;
            pendingOwnerKey = null;
            pendingSeq += 1;
            ephemeralCycles = new Map();
            publishBalance({ status: 'hidden' });
            publishUsage({ status: 'loading', tokens: ZERO_TOKENS, costYuan: null, generatedAt: 0 });
            return;
          }
          if (!signedIn || reset) {
            signedIn = true;
            revision += 1;
            refreshing = undefined;
            usageRefreshing = undefined;
            knownAccountId = null;
            pendingTopUp = null;
            pendingOwnerKey = null;
            pendingSeq += 1;
            ephemeralCycles = new Map();
            // Account isolation: never show the previous account's values while the new grant loads.
            publishBalance({ status: 'loading' });
            publishUsage({ status: 'loading', tokens: ZERO_TOKENS, costYuan: null, generatedAt: 0 });
            void refresh();
            void refreshUsage();
          }
        };

        ctx.effect(() => {
          const offChange = ctx.on('account-ui/change', sync);
          const offRefresh = ctx.on('account-ui/refresh', () => { return refreshNow(); });
          const visible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden';
          const balanceTimer = setInterval(() => { if (signedIn && visible()) void refresh(); }, 30000);
          const usageTimer = setInterval(() => { if (signedIn && visible()) void refreshUsage(); }, 5000);
          const onVisibility = () => { if (signedIn && visible()) void refreshNow(); };
          const onFocus = () => { if (signedIn) void refreshNow(); };
          if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
          if (typeof window !== 'undefined') window.addEventListener('focus', onFocus);
          sync(ctx.accountUi.getSnapshot(), true);
          return () => {
            disposed = true;
            revision += 1;
            refreshing = undefined;
            usageRefreshing = undefined;
            pendingTopUp = null;
            pendingOwnerKey = null;
            pendingSeq += 1;
            for (const timer of followTimers) clearTimeout(timer);
            followTimers.clear();
            clearInterval(balanceTimer);
            clearInterval(usageTimer);
            if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
            if (typeof window !== 'undefined') window.removeEventListener('focus', onFocus);
            offChange();
            offRefresh();
          };
        }, 'dsh-meter: account lifetime');

        ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
          name: 'sidebar.footer.action', id: 'account-usage-bar', order: 10, locale: NS,
          inject: () => ({ hooks: { balance: balanceStore, usage: usageStore }, wake, refreshNow, calibrateLimit, followTopUp }),
        }, UsageBar));
      },
    };
  },
});
