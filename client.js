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
        accountBalance: 'Account balance', todaySpend: "Est. spend today", todayToken: 'Today Token', input: 'Input', output: 'Output',
        justUpdated: 'Just updated', minutesAgo: 'Updated {n} min ago', hoursAgo: 'Updated {n} hr ago', notSynced: 'Not synced yet',
        stalePrefix: 'Sync failed · ', refresh: 'Refresh', details: 'Usage details',
        topUp: 'Top up', topUpAccessible: 'Go to DeepSeek official top-up', limit: 'Cycle limit', remaining: '{p}% left', remainingUnknown: '— left',
        provisional: 'Temporary limit — available to calibrate', confirming: 'Confirming top-up…', calibrate: 'Calibrate limit',
        calibrateTitle: 'Calibrate cycle limit', calibrateHint: 'Set current balance as 100%, or enter the actual total after top-up.',
        useCurrent: 'Use current {amount} as 100%', manualLabel: 'Actual total after top-up', manualPlaceholder: 'Positive amount', confirm: 'Confirm', cancel: 'Cancel', invalidLimit: 'Enter a valid amount greater than 0.',
        setupTitle: 'Set your initial cycle limit', setupHint: 'DSH cannot read recharge history. Use the current balance as the starting limit, or enter the total after your last top-up.',
        setupUseCurrent: 'Use current {amount} as initial limit', setupManualLabel: 'Initial limit after top-up', setupConfirm: 'Start tracking',
      },
      zh: {
        accountBalance: '账户余额', todaySpend: '今日预估花费', todayToken: '今日 Token', input: '输入', output: '输出',
        justUpdated: '刚刚更新', minutesAgo: '{n} 分钟前更新', hoursAgo: '{n} 小时前更新', notSynced: '尚未同步',
        stalePrefix: '同步失败 · ', refresh: '刷新', details: '用量详情',
        topUp: '去充值', topUpAccessible: '前往 DeepSeek 官方充值', limit: '本期上限', remaining: '剩余 {p}%', remainingUnknown: '剩余 —',
        provisional: '临时上限，可校准', confirming: '正在确认入账…', calibrate: '校准上限',
        calibrateTitle: '校准本期上限', calibrateHint: '可将当前余额设为100%，或填写实际充值后的总余额。',
        useCurrent: '将当前余额 {amount} 设为上限', manualLabel: '充值后的总余额', manualPlaceholder: '输入正数金额', confirm: '确认', cancel: '取消', invalidLimit: '请输入大于0的有效金额。',
        setupTitle: '设置期初额度', setupHint: 'DSH 无法读取充值记录。你可以用当前余额作为初始额度，或填写最近一次充值后的总余额。',
        setupUseCurrent: '用当前余额 {amount} 作为初始额度', setupManualLabel: '充值后的初始总额', setupConfirm: '开始统计',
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
        const limit = typeof value.limit === 'string' ? parseDecimal(value.limit) : null;
        const recharge = parseDecimal(value.lastRecharge);
        const validLimit = value.limit === null || (typeof value.limit === 'string' && limit !== null && limit.digits !== '' && !limit.negative);
        if (!validLimit || recharge === null || recharge.negative) return null;
        if (value.accountId !== accountId || value.currency !== currency) return null;
        return {
          accountId, currency, limit: value.limit, lastRecharge: value.lastRecharge,
          updatedAt: Number.isFinite(value.updatedAt) ? value.updatedAt : 0,
          source: ['pending', 'initial', 'auto', 'manual'].includes(value.source)
            ? value.source
            : (value.limit === null ? 'pending' : 'initial'),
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
  --ub-accent: #005CAF;
  --ub-accent-soft: #7DB9DE;
  --ub-track: var(--dsw-alias-border-l2);
  --ub-good: var(--green, #00A361);
  --ub-warn: var(--warn, #EA6A00);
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
  outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-brand-primary, #005CAF));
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
.dsh-ub-root[data-stale='true'] .dsh-ub-token { color: var(--warn-ink); }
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
.dsh-ub-rem-good { color: var(--green-ink); font-weight: 500; }
.dsh-ub-rem-warn { color: var(--warn-ink); font-weight: 500; }
.dsh-ub-rem-danger { color: var(--red-ink); font-weight: 500; }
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
.dsh-ub-sync[data-stale='true'] { color: var(--warn-ink); }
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
.dsh-ub-refresh:focus-visible { outline: var(--dsw-focus-ring-width, 2px) solid var(--dsw-focus-ring-color, var(--dsw-alias-brand-primary, #005CAF)); outline-offset: -2px; }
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
.dsh-ub-cal-error { color: var(--red-ink); }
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

    // Map the exact DSH provider ID, never an individual model name or API URL.
    const PROVIDERS = new Map([
      ['deepseek-account', 'ds'], ['deepseek-official', 'ds'],
      ['opencode-go','go'], ['opencode_go','go'], ['deepseek','ds'],
      ['qoder', 'intl'], ['qodercn', 'cn'], ['qoder-cn', 'cn'],
    ]);
    const MODES = ['ds', 'go', 'intl', 'cn'];
    const GO_WINDOWS = ['rolling', 'weekly', 'monthly'];
    const GO_WINDOW_STORE = 'dsh.meter.goWindow.v1';
    function createModes(onSwitch) {
      let state = { mode: 'ds', proposal: null, detected: null, pinned: false, goWindow: null };
      let manualKey;
      const listeners = new Set();
      const publish = next => {
        const changed = next.mode !== state.mode;
        state = next;
        for (const fn of [...listeners]) fn();
        // Reload account data only when actually switching meters.
        if (changed) onSwitch(next.mode);
      };
      const prefix = 'dsh.meter.provider.v1:';
      const pinKey = 'dsh.meter.pin.v1';
      try {
        const saved = globalThis.localStorage.getItem(pinKey);
        if (MODES.includes(saved)) state = { ...state, mode: saved, pinned: true };
        const period = globalThis.localStorage.getItem(GO_WINDOW_STORE);
        if (GO_WINDOWS.includes(period)) state = { ...state, goWindow: period };
      } catch {}
      function pin(mode) {
        if (!MODES.includes(mode)) return;
        manualKey = undefined;
        try { globalThis.localStorage.setItem(pinKey, mode); } catch {}
        publish({ ...state, mode, pinned: true, proposal: null });
      }
      function unpin() {
        if (!state.pinned) return;
        try { globalThis.localStorage.removeItem(pinKey); } catch {}
        publish({ ...state, pinned: false, mode: state.detected?.target ?? state.mode, proposal: null });
      }
      function mapped(id) {
        if (PROVIDERS.has(id)) return PROVIDERS.get(id);
        try {
          const value = globalThis.localStorage.getItem(prefix + encodeURIComponent(id));
          if (['intl','cn','go'].includes(value)) return value;
        } catch {}
      }
      return {
        subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
        getSnapshot: () => state,
        chooseWindow(goWindow) {
          if (goWindow === state.goWindow || (goWindow !== null && !GO_WINDOWS.includes(goWindow))) return;
          try {
            if (goWindow) globalThis.localStorage.setItem(GO_WINDOW_STORE, goWindow);
            else globalThis.localStorage.removeItem(GO_WINDOW_STORE);
          } catch {}
          publish({ ...state, goWindow });
        },
        detect(session, provider, defer) {
          const key = provider ? JSON.stringify([session, provider]) : undefined;
          // A model change can briefly clear the directory within the same session.
          if (!session || (key && key !== manualKey)) manualKey = undefined;
          if (key === state.detected?.key) return;
          const target = provider ? mapped(provider) : undefined;
          const detected = provider ? { target, provider, key } : null;
          const next = { ...state, detected, proposal: null };
          if (!target || target === state.mode || state.pinned || key === manualKey) return publish(next);
          if (!defer) return publish({ ...next, mode: target });
          // Unpin and provider linking need the latest selection immediately.
          // Debounce only the automatic change to the visible meter.
          publish(next);
          defer(() => {
            if (state.detected === detected && !state.pinned && manualKey !== key) {
              publish({ ...state, mode: target });
            }
          });
        },
        forget() {
          const d = state.detected;
          if (!d || PROVIDERS.has(d.provider)) return;
          try { globalThis.localStorage.removeItem(prefix + encodeURIComponent(d.provider)); } catch {}
          publish({ ...state, detected: { ...d, target: undefined }, proposal: null });
        },
        bind(target) {
          const d = state.detected;
          if (!d || PROVIDERS.has(d.provider) || !['intl','cn','go'].includes(target)) return;
          publish({ ...state, proposal: { target, provider: d.provider, bind: true } });
        },
        pin,
        unpin,
        togglePin() {
          if (state.pinned) unpin();
          else pin(state.mode);
        },
        ask(target) {
          if (!MODES.includes(target) || target === state.mode) return;
          manualKey = state.detected?.key;
          if (state.pinned) {
            try { globalThis.localStorage.removeItem(pinKey); } catch {}
          }
          publish({ ...state, mode: target, proposal: null, pinned: false });
        },
        answer(proposal, yes) {
          if (!proposal || proposal !== state.proposal) return;
          if (yes !== true || !proposal.bind || state.detected?.provider !== proposal.provider) {
            publish({ ...state, proposal: null });
            return;
          }
          const { provider, target } = proposal;
          manualKey = undefined;
          try { globalThis.localStorage.setItem(prefix + encodeURIComponent(provider), target); } catch {}
          const detected = { ...state.detected, target };
          publish({ ...state, detected, mode: state.pinned ? state.mode : target, proposal: null });
        },
      };
    }

    function watchSelection(scope, modes) {
      let unsubscribe, timer, selected, owner;
      const defer = switchMode => {
        clearTimeout(timer);
        timer = setTimeout(switchMode, 450);
      };
      function resolve() {
        const entry = Object.values(scope.sessions.list.getSnapshot().byId)
          .find(row => row.retainedBy?.mainView > 0);
        const id = entry?.id;
        let store;
        try { if (id) store = scope.modelDirectories.directoryFor(id).store; } catch {}
        if (selected !== store || owner !== id) {
          unsubscribe?.();
          selected = store;
          owner = id;
          unsubscribe = store?.subscribe(resolve);
        }
        const row = store?.getSnapshot();
        const provider = row?.status === 'ready' && row.routable && !row.pending ? row.current?.provider : undefined;
        modes.detect(id, typeof provider === 'string' ? provider : null, defer);
      }
      const off = scope.sessions.list.subscribe(resolve);
      resolve();
      return () => { clearTimeout(timer); unsubscribe?.(); off(); modes.detect(null, null); };
    }

    // Lobe Icons, MIT. See NOTICE.md.
    const DS_PATHS = [["M23.748 4.482c-.254-.124-.364.113-.512.234-.051.039-.094.09-.137.136-.372.397-.806.657-1.373.626-.829-.046-1.537.214-2.163.848-.133-.782-.575-1.248-1.247-1.548-.352-.156-.708-.311-.955-.65-.172-.241-.219-.51-.305-.774-.055-.16-.11-.323-.293-.35-.2-.031-.278.136-.356.276-.313.572-.434 1.202-.422 1.84.027 1.436.633 2.58 1.838 3.393.137.093.172.187.129.323-.082.28-.18.552-.266.833-.055.179-.137.217-.329.14a5.526 5.526 0 01-1.736-1.18c-.857-.828-1.631-1.742-2.597-2.458a11.365 11.365 0 00-.689-.471c-.985-.957.13-1.743.388-1.836.27-.098.093-.432-.779-.428-.872.004-1.67.295-2.687.684a3.055 3.055 0 01-.465.137 9.597 9.597 0 00-2.883-.102c-1.885.21-3.39 1.102-4.497 2.623C.082 8.606-.231 10.684.152 12.85c.403 2.284 1.569 4.175 3.36 5.653 1.858 1.533 3.997 2.284 6.438 2.14 1.482-.085 3.133-.284 4.994-1.86.47.234.962.327 1.78.397.63.059 1.236-.03 1.705-.128.735-.156.684-.837.419-.961-2.155-1.004-1.682-.595-2.113-.926 1.096-1.296 2.746-2.642 3.392-7.003.05-.347.007-.565 0-.845-.004-.17.035-.237.23-.256a4.173 4.173 0 001.545-.475c1.396-.763 1.96-2.015 2.093-3.517.02-.23-.004-.467-.247-.588zM11.581 18c-2.089-1.642-3.102-2.183-3.52-2.16-.392.024-.321.471-.235.763.09.288.207.486.371.739.114.167.192.416-.113.603-.673.416-1.842-.14-1.897-.167-1.361-.802-2.5-1.86-3.301-3.307-.774-1.393-1.224-2.887-1.298-4.482-.02-.386.093-.522.477-.592a4.696 4.696 0 011.529-.039c2.132.312 3.946 1.265 5.468 2.774.868.86 1.525 1.887 2.202 2.891.72 1.066 1.494 2.082 2.48 2.914.348.292.625.514.891.677-.802.09-2.14.11-3.054-.614zm1-6.44a.306.306 0 01.415-.287.302.302 0 01.2.288.306.306 0 01-.31.307.303.303 0 01-.304-.308zm3.11 1.596c-.2.081-.399.151-.59.16a1.245 1.245 0 01-.798-.254c-.274-.23-.47-.358-.552-.758a1.73 1.73 0 01.016-.588c.07-.327-.008-.537-.239-.727-.187-.156-.426-.199-.688-.199a.559.559 0 01-.254-.078c-.11-.054-.2-.19-.114-.358.028-.054.16-.186.192-.21.356-.202.767-.136 1.146.016.352.144.618.408 1.001.782.391.451.462.576.685.914.176.265.336.537.445.848.067.195-.019.354-.25.452z","#4D6BFE"]];
    const Q_PATHS = [["M23.376 14.458v-4.056c0-2.304-1.003-4.154-2.748-5.075L11.612.574l-.046.086-.045.086c1.68.886 2.644 2.673 2.644 4.902v4.056a7.928 7.928 0 01-.014.454l-.005.061c-.005.081-.01.164-.018.245a4.897 4.897 0 01-.011.1l-.01.076c-.008.068-.015.135-.025.203l-.018.113-.01.058a9.99 9.99 0 01-.098.513l-.007.03a7.209 7.209 0 01-.074.294l-.024.086c-.027.099-.056.197-.087.296l-.027.085a9.592 9.592 0 01-.111.323l-.033.085-.018.046c-.032.082-.064.166-.098.248-.019.048-.04.096-.061.145l-.007.017a6 6 0 01-.084.187c-.024.056-.05.11-.077.165-.03.061-.058.122-.089.182a9.423 9.423 0 01-.176.332c-.03.056-.062.111-.094.167-.031.053-.062.108-.095.16-.033.055-.066.11-.101.164-.033.053-.065.104-.1.155-.034.055-.07.107-.111.169l-.099.144a15.193 15.193 0 01-.34.457c-.04.05-.08.102-.121.151l-.107.128-.007.008a6.987 6.987 0 01-.262.298l-.149.16-.116.12a9.562 9.562 0 01-.204.198l-.03.03-.072.069a9.05 9.05 0 01-.263.235l-.025.022-.029.026-.042.035a11.7 11.7 0 01-.22.18l-.07.055-.018.013a8.904 8.904 0 01-.194.146c-.029.02-.057.042-.086.063a7.7 7.7 0 01-.22.152l-.057.04a8.865 8.865 0 01-.293.185l-.062.037a10.424 10.424 0 01-.307.173l-.037.02-.196.103-.108.052-.012.006a6.196 6.196 0 01-.315.143c-.065.028-.13.054-.196.08l-.035.014-.086.034c-.07.026-.143.05-.215.075l-.039.014-.064.023a8.056 8.056 0 01-.323.097l-.63.173a7.285 7.285 0 01-.33.08l-.07.015c-.053.012-.104.023-.157.032l-.065.011-.085.015a2.332 2.332 0 01-.194.027l-.085.01a4.715 4.715 0 01-.16.018l-.034.003a4.861 4.861 0 01-.246.016h-.033a2.714 2.714 0 01-.155.005h-.106a3.384 3.384 0 01-.225-.007H4.86l-.15-.012-.066-.006a5.586 5.586 0 01-.187-.02l-.04-.005a5.14 5.14 0 01-.219-.035l-.054-.01a6.943 6.943 0 01-.347-.082l-.03-.008-.038-.01a5.034 5.034 0 01-.269-.086l-.063-.023a4.216 4.216 0 01-.188-.073l-.071-.031-.016-.007a4.959 4.959 0 01-.16-.074l-.026-.013a.164.164 0 00-.014-.007l-.671-.351.486.486h.016l8.995 4.742.093.048.03.014.02.01c.056.026.111.052.169.076l.016.008.073.032.195.076.022.008a.718.718 0 01.03.012l.014.004a4.693 4.693 0 00.323.1l.027.007c.073.02.147.038.22.055l.018.004.027.006.066.013.088.016c.075.014.15.026.226.038l.042.004c.064.009.128.016.193.022l.126.012.06.003.05.002.098.005c.046.002.094.002.14.003h.12c.05 0 .1-.002.161-.005h.033l.07-.004a6.17 6.17 0 00.184-.014l.033-.003a.753.753 0 00.058-.005l.108-.012.081-.01.08-.01.129-.021.082-.014.071-.012c.054-.01.107-.021.16-.033l.066-.013.059-.013c.096-.022.192-.046.287-.073l.63-.172a7.354 7.354 0 00.397-.122l.04-.015c.075-.025.149-.051.222-.078.032-.011.062-.024.093-.037l.03-.012c.067-.027.135-.054.2-.082l.128-.056.195-.09.021-.01.102-.05c.068-.034.135-.069.202-.105l.037-.02.073-.038c.08-.044.16-.092.24-.139l.026-.015a8.086 8.086 0 00.322-.2l.065-.045 1.98.902a1.748 1.748 0 002.472-1.59v-7.33l.004.004z","#2ADB5C"],["M11.617.576a3.904 3.904 0 00-.093-.047c-.016-.009-.033-.016-.05-.024a5.854 5.854 0 00-.166-.077l-.09-.04a4.094 4.094 0 00-.194-.074c-.017-.006-.035-.015-.053-.02l-.013-.005a5.18 5.18 0 00-.277-.088l-.07-.019a4.034 4.034 0 00-.219-.053c-.015-.003-.03-.008-.044-.012L10.253.1l-.057-.011a5.177 5.177 0 00-.225-.036L9.928.047a5.972 5.972 0 00-.191-.022L9.669.02a1.33 1.33 0 00-.058-.005L9.515.009a4.058 4.058 0 00-.111-.005C9.354 0 9.304 0 9.254 0h-.109c-.052 0-.106.004-.16.004L8.884.01A5.32 5.32 0 008.7.022l-.083.006h-.008c-.05.005-.1.013-.15.019l-.12.014c-.056.008-.112.018-.169.028-.037.006-.074.011-.11.018a7.054 7.054 0 00-.572.133l-.63.172c-.111.031-.22.064-.33.1-.037.011-.072.025-.108.037a12.91 12.91 0 00-.345.126c-.067.027-.133.054-.2.083l-.128.055a11.916 11.916 0 00-.318.15 7.376 7.376 0 00-.311.163c-.082.045-.16.092-.24.14a9.424 9.424 0 00-.35.218l-.016.01-.06.04a9.242 9.242 0 00-.51.37 12.54 12.54 0 00-.315.254l-.043.034-.01.007-.045.041c-.09.078-.18.158-.268.24l-.106.101c-.07.067-.139.135-.207.204l-.056.054-.063.067-.153.164-.12.133-.148.17c-.024.03-.049.057-.073.086l-.043.053a5.96 5.96 0 00-.123.155l-.118.151c-.04.053-.08.106-.118.16l-.075.101-.038.056-.107.155-.11.164a9.91 9.91 0 00-.168.265c-.012.02-.023.043-.037.063a12.43 12.43 0 00-.192.335l-.09.168c-.019.034-.04.07-.057.105-.011.022-.02.043-.032.065l-.092.188-.08.167a19.15 19.15 0 00-.083.192c-.017.038-.035.076-.05.115-.008.016-.014.034-.021.051-.035.083-.067.167-.1.253l-.051.134c-.04.11-.077.22-.113.33l-.02.057c0 .002 0 .005-.002.007l-.008.026c-.032.1-.06.2-.09.301l-.023.089c-.027.1-.052.2-.075.301l-.007.03a7.63 7.63 0 00-.057.267l-.008.048c-.015.074-.026.148-.038.223L.082 8.4c-.011.078-.02.156-.029.234-.006.051-.013.103-.017.154a6.57 6.57 0 00-.02.26c-.003.044-.007.086-.009.13-.004.128-.007.257-.007.386v4.056c0 1.478.42 2.741 1.138 3.692A4.75 4.75 0 002.73 18.67l9.015 4.753c-1.656-.874-2.728-2.685-2.73-5.051v-4.056c0-.13.004-.26.01-.39.002-.043.006-.085.01-.128.005-.088.01-.174.019-.261l.017-.155c.01-.077.018-.155.029-.234l.026-.164c.013-.074.025-.15.039-.223.02-.105.04-.21.064-.313l.008-.031c.023-.1.048-.201.075-.301l.023-.088c.028-.1.058-.202.09-.302l.008-.025.021-.063c.036-.11.073-.22.113-.33l.052-.134c.031-.085.065-.169.1-.253.022-.056.047-.111.07-.166a13.856 13.856 0 01.164-.358c.03-.063.06-.126.092-.188l.088-.172a9.22 9.22 0 01.187-.338l.096-.164c.034-.057.069-.112.104-.168l.1-.159a10.49 10.49 0 01.567-.786l.123-.155.116-.139c.05-.057.098-.115.148-.171a14.092 14.092 0 01.272-.297 9.706 9.706 0 01.432-.425c.088-.083.177-.163.268-.241l.054-.048a10.08 10.08 0 01.553-.435l.092-.068c.075-.053.15-.105.226-.156.019-.013.038-.028.06-.04a9.18 9.18 0 01.362-.227c.08-.047.16-.094.241-.139l.11-.058a7.643 7.643 0 01.521-.256l.126-.056a7.509 7.509 0 01.546-.208l.107-.037c.11-.036.22-.069.33-.1l.63-.172c.095-.026.191-.05.287-.072l.097-.02c.062-.014.125-.029.187-.04l.114-.018c.055-.01.11-.02.166-.028.04-.006.08-.01.12-.014.053-.007.105-.014.157-.019l.083-.006c.061-.005.123-.01.184-.013.034-.003.067-.003.101-.004l.16-.006h.11a3.187 3.187 0 01.261.008l.153.01.067.007c.064.006.128.013.192.022l.043.005a5.232 5.232 0 01.281.047l.141.03c.073.016.146.035.218.053l.07.019c.094.026.187.055.278.087l.067.025a4.326 4.326 0 01.449.19l.143.072L11.617.576z","currentColor"]];
    const MODE_CSS = `
.dsm-wrap {
  --ink:var(--dsw-alias-label-primary,CanvasText);
  --muted:var(--dsw-alias-label-secondary,color-mix(in srgb,var(--ink) 74%,Canvas));
  --line:var(--dsw-alias-border-l1,color-mix(in srgb,var(--ink) 15%,transparent));
  --paper:var(--dsw-alias-bg-layer-1,Canvas);
  --hover:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,var(--ink) 7%,transparent));
  /* Saturated strokes and high-contrast small text use separate colors. */
  --blue:#005CAF;
  --blue-soft:#7DB9DE;
  --accent:var(--blue);
  --green:#00A361;
  --green-ink:#007647;
  --warn:#EA6A00;
  --warn-ink:#AC4800;
  --red:#DE3846;
  --red-ink:#BF2234;
  --on-blue:#FFFFFF;
  display:flex;align-items:center;box-sizing:border-box;width:100%;min-width:0;
  color:var(--ink);padding:2px 10px;gap:2px;position:relative;
  font-family:inherit;font-size:13px;line-height:20px;font-weight:400;
  font-variant-numeric:tabular-nums;letter-spacing:normal;
}
/* DSH sets the resolved theme on body, including manual overrides. */
body[data-ds-dark-theme] .dsm-wrap {
  --blue:#7AB9FF;
  --blue-soft:#BBE6FF;
  --green:#45DE98;
  --green-ink:#63E6AB;
  --warn:#FFAA36;
  --warn-ink:#FFBF62;
  --red:#FF687B;
  --red-ink:#FF8995;
  --on-blue:#0A213C;
}
.dsm-wrap[data-mode=q] {--accent:var(--green)}
.dsm-wrap[data-rail=true]{width:36px;padding:0;justify-content:center}
.dsm-wrap *, .dsm-wrap *::before,.dsm-wrap *::after{box-sizing:border-box}
.dsm-wrap :is(button,input,dialog){font:inherit;font-variant-numeric:tabular-nums}
.dsm-wrap button{cursor:pointer}
.dsm-wrap button:disabled{cursor:default}
.dsm-wrap :is(button,a,input):focus-visible{outline:2px solid var(--blue);outline-offset:-2px;border-radius:7px}
.dsm-wrap .dsh-ub-root{
  --ub-track:color-mix(in srgb,var(--ink) 21%,transparent);
  --ub-good:var(--green);--ub-danger:var(--red);--ub-warn:var(--warn);--ub-accent:var(--blue);
  --ub-accent-soft:var(--blue-soft);
  height:34px;flex:1;position:static;min-width:0;container-type:inline-size;
}
.dsm-wrap .dsh-ub-root::after{display:none}
.dsm-wrap .dsh-ub-trigger,.dsm-wrap .dsm-icon,.dsm-wrap .dsm-action,.dsm-wrap .dsm-choice {
  display:flex;align-items:center;gap:7px;padding:0 6px;height:34px;margin:0;background:transparent;
  color:var(--ink);border:none;border-radius:8px;font-size:13px;line-height:20px;font-weight:500;
}
.dsm-wrap .dsm-icon{flex:none;justify-content:center;width:34px;padding:0}
.dsm-wrap .dsm-row{display:flex;align-items:center;gap:2px;min-width:0;position:relative}
.dsm-wrap .dsm-brand{display:block;flex:none;color:var(--ink)}
.dsm-wrap .dsm-action{height:30px;padding:0 9px;color:var(--muted);white-space:nowrap}
.dsm-wrap .dsm-icon:hover,.dsm-wrap .dsm-choice:hover,.dsm-wrap .dsm-action:hover,.dsm-wrap .dsh-ub-trigger:hover,
.dsm-wrap [data-open=true]>.dsh-ub-trigger{background:var(--hover)}
.dsm-wrap .dsh-ub-amount,.dsm-wrap .dsh-ub-token,.dsm-cut{color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;margin:0}
.dsm-wrap .dsh-ub-amount{flex-shrink:0;max-width:51%}
.dsm-wrap .dsh-ub-ring{margin-left:auto}
.dsm-wrap .dsh-ub-chevron{transition:transform .15s}
.dsm-wrap [data-open=true] .dsh-ub-chevron{transform:rotate(180deg)}
.dsm-wrap .dsm-weak{color:var(--muted);font-weight:400}
.dsm-wrap .dsm-warn,.dsm-wrap [data-stale=true] :is(.dsh-ub-token,.dsh-ub-amount),.dsm-wrap .dsh-ub-sync[data-stale=true]{color:var(--warn-ink)}
.dsm-wrap .dsm-fail{color:var(--red-ink)}
.dsm-wrap .dsh-ub-root[data-rail=true] .dsh-ub-trigger{height:36px;width:36px;justify-content:center;padding:0}
.dsm-wrap .dsh-ub-root[data-rail=true]{width:36px;height:36px}
@container (max-width:162px){.dsm-wrap .dsh-ub-trigger{gap:4px;padding:0 3px}.dsm-wrap .dsh-ub-chevron{display:none}}
@container (max-width:131px){.dsm-wrap .dsh-ub-trigger :is(.dsh-ub-ring,.dsh-ub-token,.dsm-pct){display:none}.dsm-wrap .dsh-ub-amount{max-width:80%}}
.dsm-wrap .dsh-ub-root .dsh-ub-panel,.dsm-wrap .dsm-dialog {
  position:fixed;inset:auto;box-sizing:border-box;width:min(310px,calc(100vw - 20px));margin:0;
  max-height:calc(100dvh - 20px);overflow:auto;overscroll-behavior:contain;
  background:var(--paper);color:var(--ink);border:1px solid var(--line);border-radius:15px;
  padding:14px 16px 12px;box-shadow:0 12px 38px #0002,0 2px 6px #0001;
  font-family:inherit;font-size:13px;line-height:20px;white-space:normal;text-align:left;overflow-wrap:anywhere;
  font-variant-numeric:tabular-nums;animation:none;
}
.dsm-wrap .dsm-dialog{inset:0;margin:auto;width:min(348px,calc(100vw - 24px));padding:18px}
.dsm-dialog::backdrop{background:#0c15294d}
.dsm-wrap .dsm-head,.dsm-wrap .dsm-between,.dsm-wrap .dsm-actions,.dsm-wrap .dsm-inline{display:flex;align-items:center;gap:8px}
.dsm-wrap .dsm-head,.dsm-wrap .dsm-between{justify-content:space-between}
.dsm-wrap .dsm-head{padding-bottom:10px;border-bottom:1px solid var(--line);margin-bottom:12px;gap:4px}
.dsm-wrap .dsm-title{font-size:14px;line-height:22px;font-weight:600}
.dsm-wrap .dsm-actions{justify-content:flex-end;margin-top:18px;flex-wrap:wrap}
.dsm-wrap .dsm-actions button{height:34px;padding:0 12px;border:1px solid var(--line);color:var(--ink)}
.dsm-wrap .dsm-actions .dsm-primary{background:var(--blue);color:var(--on-blue);border-color:transparent}
.dsm-wrap .dsm-primary:hover{filter:brightness(.92)}
.dsm-wrap :is(.dsm-primary,.dsh-ub-cal-submit):focus-visible{outline-color:var(--on-blue);outline-offset:-4px}
.dsm-dialog p{margin:10px 0 0;color:var(--muted)}
.dsm-wrap .dsm-choice{width:100%;height:auto;min-height:42px;text-align:left;padding:9px;gap:10px;margin-top:3px}
.dsm-wrap .dsm-choice-row{display:flex;align-items:center;gap:2px;margin-top:3px}
.dsm-wrap .dsm-choice-row .dsm-choice{flex:1;width:auto;min-width:0;margin-top:0}
.dsm-wrap .dsm-menu-pin,.dsm-wrap .dsm-menu-pin-slot{width:22px;height:34px;flex:none}
.dsm-choice:disabled{background:var(--hover);opacity:1}
.dsm-wrap .dsm-rule{border-top:1px solid var(--line);padding-top:12px;margin-top:12px}
.dsm-wrap .dsm-pinflag { display:inline-flex; align-items:center; justify-content:center; padding:0; border:0; background:transparent; color:var(--muted); cursor:pointer; border-radius:5px; }
.dsm-wrap .dsm-pinflag:hover { background:var(--hover); }
.dsm-wrap .dsm-pinflag[data-on='true'] { color:var(--blue); }
.dsm-wrap .dsm-pinflag[data-on='false'] { color:color-mix(in srgb,var(--ink) 36%,transparent); opacity:1; }
.dsm-wrap .dsm-pin-corner { position:absolute; top:-2px; right:-4px; z-index:2; width:14px; height:14px; border-radius:0; background:transparent; box-shadow:none; }
.dsm-wrap .dsm-head-actions { display:flex; align-items:center; gap:2px; margin-left:auto; }
.dsm-wrap .dsm-head-pin { width:28px; height:28px; }
.dsm-wrap .dsm-choice-id { display:inline-flex; align-items:center; gap:4px; }
.dsm-wrap .dsm-go-window { display:flex; flex-wrap:wrap; gap:2px; margin-left:auto; }
.dsm-wrap .dsm-go-option { font:inherit; font-size:11px; line-height:16px; padding:2px 5px; border:1px solid var(--line); border-radius:999px; background:transparent; color:var(--muted); cursor:pointer; white-space:nowrap; }
.dsm-wrap .dsm-go-option[data-active='true'] { background:var(--blue); color:var(--on-blue); border-color:transparent; }
.dsm-wrap :is(.dsm-go-option,.dsm-go-period):disabled { opacity:.55; cursor:default; }
.dsm-wrap .dsm-go-period { font:inherit; font-weight:inherit; color:inherit; background:transparent; border:0; padding:0; cursor:pointer; text-align:left; }
.dsm-wrap .dsm-go-period[data-shown='true'] { color:var(--blue); font-weight:600; }
.dsm-wrap tr[data-shown='true'] th { color:var(--blue); }
.dsm-wrap .dsm-end{margin-left:auto}
.dsm-wrap .dsm-sub{font-size:12px;line-height:18px;color:var(--muted)}
.dsm-wrap .dsm-strong,.dsm-wrap .dsh-ub-value{color:var(--ink);font-weight:600;overflow-wrap:anywhere;white-space:normal}
.dsm-wrap .dsm-meter{background:var(--hover);height:6px;border-radius:8px;overflow:hidden;margin:7px 0 5px}
.dsm-meter>i{display:block;height:100%;border-radius:inherit;background:var(--accent)}
.dsm-wrap [data-level=warn] .dsm-meter>i{background:var(--warn)}
.dsm-wrap [data-level=danger] .dsm-meter>i{background:var(--red)}
.dsm-wrap .dsm-bucket+.dsm-bucket{margin-top:15px}
.dsm-wrap .dsh-ub-row,.dsm-wrap .dsh-ub-legend,.dsm-wrap .dsh-ub-cal-title,.dsm-wrap .dsh-ub-cal-input,.dsm-wrap .dsh-ub-cal-submit{font-size:13px;line-height:20px;color:var(--ink)}
.dsm-wrap .dsh-ub-subrow,.dsm-wrap .dsh-ub-sync,.dsm-wrap .dsh-ub-hint,.dsm-wrap .dsh-ub-cal-hint,.dsm-wrap .dsh-ub-cal-error,.dsm-wrap .dsh-ub-cal-preset,.dsm-wrap .dsh-ub-cal-cancel,.dsm-wrap .dsh-ub-calibrate-trigger{font-size:12px;line-height:18px}
.dsm-wrap .dsh-ub-subrow,.dsm-wrap .dsh-ub-legend,.dsm-wrap .dsh-ub-label-group,.dsm-wrap .dsh-ub-foot{gap:4px 8px;flex-wrap:wrap}
.dsm-wrap .dsh-ub-subrow>span,.dsm-wrap .dsh-ub-label,.dsm-wrap .dsh-ub-sync{white-space:normal;overflow-wrap:anywhere;min-width:0;flex-shrink:1}
.dsm-wrap .dsh-ub-legend{justify-content:space-between;font-size:12px;color:var(--muted)}
.dsm-wrap .dsh-ub-refresh{width:30px;height:30px;color:var(--muted)}
.dsm-wrap .dsh-ub-divider{background:var(--line)}
.dsm-wrap .dsh-ub-cal-submit{color:var(--on-blue);background:var(--blue);border-color:transparent}
.dsm-wrap .dsh-ub-calibration.dsh-ub-onboarding{border-top:0;padding-top:0;margin-top:0}
@media(prefers-reduced-motion:reduce){.dsm-wrap *{animation:none!important;transition:none!important}}


.dsm-wrap .dsh-ub-panel:focus{outline:none}
.dsm-wrap .dsh-ub-cal-input{min-height:32px;color:var(--ink);background:var(--paper);border:1px solid var(--line)}
.dsm-wrap .dsh-ub-cal-form{flex-wrap:wrap}
.dsm-wrap .dsh-ub-cal-submit{min-height:32px}
.dsm-wrap .dsh-ub-cal-error{color:var(--red-ink)}
.dsm-wrap .dsh-ub-panel .dsh-ub-topup-link,.dsm-wrap .dsh-ub-cal-preset{color:var(--blue)}
.dsm-wrap .dsh-ub-panel .dsh-ub-rem-good{color:var(--green-ink)}
.dsm-wrap .dsm-bucket .dsm-between{flex-wrap:wrap}
.dsm-wrap .dsh-ub-balance-block[data-level=warn] .dsm-meter>i{background:var(--warn)}
.dsm-wrap .dsh-ub-balance-block[data-level=danger] .dsm-meter>i{background:var(--red)}
.dsm-wrap .dsh-ub-balance-block[data-level=good] .dsm-meter>i{background:var(--green)}
.dsm-wrap .dsm-low{font-weight:600;color:var(--ink)}
.dsm-wrap .dsm-flag{display:inline-flex;align-items:center;gap:5px}
.dsm-wrap .dsm-flag:before{content:'';display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--red)}
.dsm-wrap .dsm-bucket[data-level=warn] .dsm-flag:before{background:var(--warn)}

/* Go uses a single aligned table, keeping all three limits visible together. */
.dsm-wrap .dsh-ub-root .dsm-go {
  width:min(306px,calc(100vw - 20px)); padding:9px 14px 6px;
  scrollbar-width:thin;overscroll-behavior:contain;scroll-padding:6px;
}
.dsm-wrap .dsm-go .dsm-head {margin-bottom:7px;padding-bottom:6px}
.dsm-wrap .dsm-go .dsm-action {padding:0 4px}
.dsm-go table {border:0;border-collapse:collapse;width:100%;font:inherit;color:inherit;table-layout:auto;text-align:left}
.dsm-go :is(td,th){border:none;line-height:20px;vertical-align:middle;padding:4px 0;background:transparent;font-weight:400}
.dsm-go thead th {font-size:12px;line-height:18px;padding:0 0 2px;color:var(--muted)}
.dsm-go th:first-child {white-space:nowrap;width:1%;padding-right:10px}
.dsm-go :is(td,th):last-child {text-align:right;white-space:nowrap;width:1%;padding-left:14px;font-size:12px;color:var(--muted)}
.dsm-go .dsm-go-quota {display:grid;grid-template-columns:minmax(0,1fr) 43px;align-items:center;gap:5px;text-align:right}
.dsm-go .dsm-go-quota .dsm-meter {margin:0;height:5px;background:color-mix(in srgb,var(--ink) 11%,transparent)}
.dsm-go [data-level=warn] .dsm-go-left {color:var(--warn-ink)}
.dsm-go [data-level=danger] .dsm-go-left,.dsm-go .dsm-go-stop {color:var(--red-ink)}
.dsm-go .dsm-go-stop {font-size:12px;text-align:right;display:block;font-weight:600}
.dsm-go .dsm-go-left {white-space:nowrap;font-weight:600}
.dsm-go .dsm-go-day {border-block:1px solid var(--line);margin:7px 0 2px}
.dsm-go .dsm-go-day summary {display:flex;align-items:center;gap:6px;list-style:none;min-height:36px;padding:6px 0;cursor:pointer;user-select:none}
.dsm-go .dsm-go-day summary::-webkit-details-marker {display:none}
.dsm-go .dsm-go-day summary:focus-visible {outline:2px solid var(--blue);outline-offset:0;border-radius:5px}
.dsm-go .dsm-go-day summary:hover {color:var(--blue)}
.dsm-go .dsm-go-day summary .dsh-ub-chevron {margin-left:1px;transform:rotate(180deg)}
.dsm-go .dsm-go-day[open] summary .dsh-ub-chevron {transform:none}
.dsm-go .dsm-go-extra {display:grid;gap:4px;padding:0 0 9px}
.dsm-go .dsm-go-extra .dsm-between {flex-wrap:wrap}
.dsm-go .dsm-go-extra strong {font-weight:500;color:var(--ink)}
.dsm-go .dsm-go-footer {min-height:28px; gap:4px}
.dsm-go .dsm-go-footer>.dsm-sub {font-size:11px; white-space:nowrap}
.dsm-go .dsm-go-footer .dsh-ub-refresh {flex:none}
@media(max-width:300px){
  .dsm-go .dsm-go-footer:has(.dsm-go-window)>.dsm-sub {flex-basis:100%}
  .dsm-go .dsm-go-footer .dsm-go-window {margin-left:0}
}
.dsm-go .dsm-go-value {margin-left:auto;text-align:right;min-width:0;font-weight:600;overflow-wrap:anywhere}
@media(max-width:255px){
  .dsm-wrap .dsh-ub-root .dsm-go{padding-inline:10px}
  .dsm-go :is(td,th):last-child {padding-left:6px;white-space:normal;min-width:83px}
  .dsm-go th:first-child {padding-right:4px;white-space:normal;min-width:38px}
  .dsm-go .dsm-go-quota {display:block;text-align:left}
  .dsm-go .dsm-go-quota .dsm-meter {display:none}
  .dsm-go .dsm-go-stop {text-align:left}
}
@media(max-height:380px){
  .dsm-wrap .dsh-ub-root .dsm-go {padding-block:4px}
  .dsm-go :is(td,th){padding-block:2px}
  .dsm-wrap .dsm-go .dsm-head {margin-bottom:4px;padding-bottom:3px}
  .dsm-go .dsm-go-day {margin:4px 0 0}
  .dsm-go .dsm-go-day summary {min-height:30px;padding:4px 0}
}


@media(min-width:256px) and (max-width:310px){
  .dsm-wrap .dsh-ub-root .dsm-go{padding-inline:11px}
  .dsm-go th:first-child{padding-right:7px}
  .dsm-go :is(td,th):last-child{padding-left:9px}
  .dsm-go .dsm-go-quota{grid-template-columns:minmax(0,1fr) 38px}
}
.dsm-wrap .dsm-go .dsm-go-day summary .dsh-ub-chevron{display:block}
@media(max-width:255px){
 .dsm-go th:first-child{white-space:nowrap;min-width:43px}
 .dsm-go :is(td,th):last-child{min-width:72px}
}


.dsm-wrap .dsm-unified table th[colspan]{width:auto;white-space:normal}
.dsm-wrap .dsm-unified table td.dsm-money{color:var(--ink);font-weight:600;font-size:13px;width:30%;min-width:78px;white-space:normal;max-width:112px;overflow-wrap:anywhere}
.dsm-wrap .dsm-unified .dsm-go-quota{grid-template-columns:minmax(0,1fr) minmax(36px,auto)}
.dsm-wrap .dsm-unified .dsm-go-left{grid-column:2}
.dsm-wrap .dsm-unified .dsh-ub-foot{gap:3px}
.dsm-wrap .dsm-unified .dsh-ub-calibration{font-size:12px}
@media(max-width:310px){.dsm-wrap .dsm-unified table td.dsm-money{max-width:86px;padding-left:5px}.dsm-wrap .dsm-unified table th:first-child{white-space:normal;min-width:55px}}
`;
    function Brand({ mode, size = 20 }) {
      if (mode==='go') return h('svg',{width:size,height:size,viewBox:'0 0 24 24',className:'dsm-brand','aria-hidden':true},h('path',{d:'M16 6H8v12h8V6zm4 16H4V2h16v20z',fill:'currentColor',fillRule:'evenodd'}));
      const paths = mode === 'ds' ? DS_PATHS : Q_PATHS;
      return h('svg', { width:size,height:size,viewBox:'0 0 24 24',className:'dsm-brand','aria-hidden':true,focusable:false },
        paths.map(([d,fill],key)=>h('path',{d,fill,key})));
    }
    function Glyph({ type, size = 15 }) {
      if (type === 'pin') return h('svg',{width:size,height:size,viewBox:'0 0 24 24',fill:'none','aria-hidden':true},
        h('g',{transform:'translate(24 0) scale(-1 1)'},
          h('g',{transform:'rotate(-45 12 12)'},
            h('path',{d:'M16 9V4h1c.55 0 1-.45 1-1s-.45-1-1-1H7c-.55 0-1 .45-1 1s.45 1 1 1h1v5c0 1.66-1.34 3-3 3v2h5.97v7l1 1 1-1v-7H19v-2c-1.66 0-3-1.34-3-3z',fill:'currentColor',stroke:'currentColor',strokeWidth:.7,strokeLinejoin:'round'}))));
      const d = { switch:'M2 5h12l-3-3M14 11H2l3 3', close:'M3 3l10 10M13 3L3 13', tick:'M2 8l4 4 8-8', right:'M6 3l5 5-5 5' }[type];
      return h('svg',{width:size,height:size,viewBox:'0 0 16 16',fill:'none',stroke:'currentColor',strokeWidth:1.5,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},h('path',{d}));
    }
    function usePanel(open, root, trigger, close) {
      const latest = React.useRef(close);
      latest.current = close;
      React.useLayoutEffect(()=>{
        if (!open) return;
        const el = root.current?.querySelector('.dsh-ub-panel');
        const button = trigger.current;
        if (!el || !button) return;
        if (el.showPopover) el.showPopover();
        const place = () => {
          const rect = button.closest('.dsm-wrap').getBoundingClientRect();
          const view = window.visualViewport;
          const x = view?.offsetLeft || 0, y = view?.offsetTop || 0;
          const w = view?.width || innerWidth, height = view?.height || innerHeight;
          const edge = 10, gap = 8;
          const above = rect.top-y-edge-gap, below = y+height-rect.bottom-edge-gap;
          const room = Math.max(above,below);
          // Only cap height when space is constrained. Native scrolling keeps all controls reachable.
          const cap = Math.max(1,Math.floor(Math.min(height-2*edge,room)));
          el.style.maxWidth = Math.max(1,Math.floor(w-2*edge))+'px';
          el.style.maxHeight = cap+'px';
          const h = el.offsetHeight;
          const top = above >= h || above >= below ? rect.top-gap-h : rect.bottom+gap;
          el.style.top = Math.round(Math.max(y+edge,Math.min(top,y+height-edge-h)))+'px';
          el.style.left = Math.round(Math.max(x+edge,Math.min(rect.left+8,x+w-edge-el.offsetWidth)))+'px';
        };
        place();
        const resize = new ResizeObserver(place);
        resize.observe(el);resize.observe(button);
        const escape = e => {
          if (e.key==='Escape' && !document.querySelector('dialog:modal')) {
            e.preventDefault();latest.current();button.focus();
          }
        };
        const outside = e => { if (!root.current?.contains(e.target)) latest.current(); };
        const reposition = event => { if (!el.contains(event.target instanceof Node ? event.target : null)) place(); };
        window.addEventListener('resize',place);
        window.addEventListener('scroll',reposition,true);
        window.visualViewport?.addEventListener('resize',place);
        window.visualViewport?.addEventListener('scroll',place);
        document.addEventListener('keydown',escape);
        document.addEventListener('pointerdown',outside,true);
        document.addEventListener('focusin',outside,true);
        if (button === document.activeElement) el.focus({preventScroll:true});
        return ()=>{
          resize.disconnect();window.removeEventListener('resize',place);
          window.removeEventListener('scroll',reposition,true);
          window.visualViewport?.removeEventListener('resize',place);
          window.visualViewport?.removeEventListener('scroll',place);
          document.removeEventListener('keydown',escape);
          document.removeEventListener('pointerdown',outside,true);
          document.removeEventListener('focusin',outside,true);
          if (el.matches(':popover-open')) el.hidePopover();
        };
      },[open]);
    }
    const nameOf=(key,zh)=>key==='go'?'OpenCode Go':key==='ds'?'DeepSeek':key==='cn'?(zh?'Qoder 中国版':'Qoder China'):(zh?'Qoder 国际版':'Qoder Global');
    function Head({mode,zh,menu,pinned,onPin}) {
      return h('div',{className:'dsm-head'},
        h('span',{className:'dsm-inline dsm-title'},h(Brand,{mode}),nameOf(mode,zh)),
        h('span',{className:'dsm-head-actions'},
          onPin&&h('button',{type:'button',className:'dsm-pinflag dsm-head-pin','data-on':pinned?'true':'false','aria-pressed':pinned?'true':'false','aria-label':pinned?(zh?'取消固定显示':'Unpin meter'):(zh?'固定当前显示':'Pin current meter'),title:pinned?(zh?'已固定 · 点击取消':'Pinned · click to unpin'):(zh?'固定当前显示':'Pin current meter'),onClick:onPin},h(Glyph,{type:'pin',size:15})),
          h('button',{className:'dsm-action',type:'button',onClick:menu},h(Glyph,{type:'switch'}),zh?'切换':'Switch')));
    }
    function Bar({ratio,label}) {
      if (!Number.isFinite(ratio)) return null;
      const pct = Math.min(100,Math.max(0,100*ratio));
      return h('div',{className:'dsm-meter',role:'meter','aria-label':label,'aria-valuemin':0,'aria-valuemax':100,'aria-valuenow':+pct.toFixed(2)},
        h('i',{style:{width:pct+'%'}}));
    }
    function Modal({title,dismiss,children}) {
      const ref=React.useRef(null);
      React.useLayoutEffect(()=>{
        const el=ref.current;
        el.showModal();
        return ()=>el.close();
      },[]);
      return h('dialog',{ref,className:'dsm-dialog','aria-label':title,onCancel:e=>{e.preventDefault();dismiss();}},
        h('div',{className:'dsm-between'},h('span',{className:'dsm-title'},title),
          h('button',{type:'button',className:'dsm-icon','aria-label':/[^\x00-\x7F]/.test(title)?'关闭':'Close',onClick:dismiss},h(Glyph,{type:'close'}))), children);
    }
    function Quota({ region, zh, wide, menu, t, pinned, onPin }) {
      const [value,setValue]=React.useState(null);
      const [open,setOpen]=React.useState(false);
      const [busy,setBusy]=React.useState(true);
      const [tick,retry]=React.useState(0);
      const root=React.useRef(null),trigger=React.useRef(null);
      usePanel(open,root,trigger,()=>setOpen(false));
      React.useEffect(()=>{
        let closed=false,controller;
        const run=async()=>{
          if(closed||controller||document.visibilityState==='hidden')return;
          controller=new AbortController();
          setBusy(true);
          const timer=setTimeout(()=>controller.abort(),18000);
          try{
            const res=await fetch('/api/dsh-meter/qoder',{cache:'no-store',credentials:'same-origin',signal:controller.signal,headers:{'x-dsh-meter-region':region}});
            const data=await res.json();
            if(!closed)setValue({...data,at:Date.now()});
          }catch{if(!closed)setValue({error:'unavailable'});}
          finally{clearTimeout(timer);controller=undefined;if(!closed)setBusy(false);}
        };
        void run();
        const interval=setInterval(run,120000);
        document.addEventListener('visibilitychange',run);
        return ()=>{closed=true;controller?.abort();clearInterval(interval);document.removeEventListener('visibilitychange',run);};
      },[region,tick]);
      const fmt = x => x > 0 && x < .01 ? '<0.01' : x.toLocaleString(zh?'zh-CN':'en-US',{maximumFractionDigits:2});
      const percent = x => x>0 && x<.01 ? '<1%' : x<1 && x>.99 ? '>99%' : Math.round(x*100)+'%';
      const items=[[zh?'套餐':'Plan',value?.plan],[zh?'加购包':'Add-on',value?.extra],[zh?'组织共享':'Organization',value?.org]].filter(([,b])=>b);
      const [name,bucket]=items[0]||[];
      const ratio=bucket?.total?bucket.remaining/bucket.total:null;
      const error=!items.length && value;
      const note=!value?(zh?'查询中…':'Loading…'):value.error==='sdk'?(zh?'SDK 未就绪':'SDK unavailable'):
        value.error==='timeout'?(zh?'查询超时':'Timed out'):(zh?'额度暂不可用':'Unavailable');
      const label=nameOf(region,zh)+' · '+(bucket?name+' '+(zh?'剩余 ':'left ')+fmt(bucket.remaining)+' Credits':note);
      const level=x=>x===null?'neutral':x<=.1?'danger':x<=.25?'warn':'good';
      return h('div',{className:'dsh-ub-root',ref:root,'data-rail':!wide,'data-open':open},
        h('button',{ref:trigger,type:'button',className:'dsh-ub-trigger',title:label,'aria-label':label,'aria-haspopup':'dialog','aria-expanded':open,onClick:()=>setOpen(!open)},
          !wide?h(Brand,{mode:region,size:22}):bucket?h(React.Fragment,null,
            h(BalanceRing,{ratio,tone:level(ratio),zero:ratio===0}),
            h('span',{className:'dsm-cut'},fmt(bucket.remaining)+' Cr'),
            ratio!==null&&h('span',{className:'dsm-pct dsm-sub dsm-end'},percent(ratio))):
            h('span',{className:'dsm-cut '+(error?'dsm-warn':'dsm-weak')},note),
          wide&&h(ChevronUp)),
        open&&h('div',{className:'dsh-ub-panel dsm-go dsm-unified',role:'dialog',popover:'manual',tabIndex:-1,'aria-label':label},
          h(Head,{mode:region,zh,menu:()=>{setOpen(false);menu();},pinned,onPin}),
          !bucket&&h('div',{role:'status'},
            h('div',{className:'dsm-strong'},note),
            error&&h('div',{className:'dsm-weak',style:{marginTop:5}},value.error==='sdk'?
              (zh?'请安装对应地区的 SDK，然后重启 DSH。':'Install the regional SDK and restart DSH.'):
              (zh?'请检查对应地区的 CLI 登录状态和网络，然后重试。':'Check the regional CLI sign-in and network, then retry.'))),
          bucket&&h('table',{'aria-label':'Qoder Credits'},
            h('thead',null,h('tr',null,h('th',null,zh?'类型':'Type'),h('th',null,zh?'剩余比例':'Remaining'),h('th',null,zh?'剩余 Cr':'Credits left'))),
            h('tbody',null,items.map(([key,b])=>{
              const r=b.total?b.remaining/b.total:null;
              return h('tr',{key,'data-level':level(r)},h('th',{scope:'row'},key),
                h('td',null,h('div',{className:'dsm-go-quota'},h(Bar,{ratio:r,label:key}),h('span',{className:'dsm-go-left'},r===null?'—':percent(r)))),
                h('td',{className:'dsm-money'},fmt(b.remaining)));
            }))),
          bucket?h('details',{className:'dsm-go-day'},
            h('summary',null,h('span',null,zh?'额度明细':'Credit details'),h('span',{className:'dsm-go-value dsm-sub'},zh?'已用 / 总额':'Used / Total'),h(ChevronUp)),
            h('div',{className:'dsm-go-extra dsm-sub'},items.map(([key,b])=>h('div',{key,className:'dsm-between'},h('span',null,key),h('strong',null,b.total===null?'—':(b.remaining>b.total?'—':fmt(b.total-b.remaining))+' / '+fmt(b.total)))))):
            h('div',{className:'dsh-ub-divider'}),







          h('div',{className:'dsh-ub-foot'},
            h('span',{className:'dsm-sub',role:'status'},busy?(zh?'正在更新…':'Updating…'):error?t('notSynced'):
              (zh?'更新于 ':'Updated ')+new Date(value.at).toLocaleTimeString(zh?'zh-CN':'en-GB',{hour:'2-digit',minute:'2-digit'})),
            h('button',{type:'button',className:'dsh-ub-refresh','aria-label':t('refresh'),title:t('refresh'),'data-busy':busy,disabled:busy,onClick:()=>retry(n=>n+1)},h(RefreshGlyph)))));
    }
    // Subscription data and local message statistics succeed or fail independently.
    function GoMeter({ zh, wide, menu, t, custom, pinned, onPin, goWindow, chooseWindow }) {
      const [account,setAccount]=React.useState(null);
      const [daily,setDaily]=React.useState(null);
      const [busy,setBusy]=React.useState(false);
      const [open,setOpen]=React.useState(false);
      const root=React.useRef(null),trigger=React.useRef(null),reload=React.useRef(null);
      usePanel(open,root,trigger,()=>setOpen(false));
      React.useEffect(()=>{
        let disposed=false, last=0;
        const active=new Map();
        setDaily(null);
        const read=async kind=>{
          if (disposed || active.has(kind) || document.visibilityState==='hidden') return;
          const remote=kind==='quota';
          const controller=new AbortController();
          active.set(kind,controller);
          if (remote) { last=Date.now();setBusy(true); }
          const timer=setTimeout(()=>controller.abort(),13000);
          try {
            const headers={'x-dsh-meter-go':kind};
            if (!remote && custom) headers['x-dsh-meter-provider']=encodeURIComponent(custom);
            const response=await fetch(remote?'/api/dsh-meter/opencode-go':USAGE_PATH,
              {cache:'no-store',credentials:'same-origin',headers,signal:controller.signal});
            if (!response.ok) throw Error();
            const data=await response.json();
            if (disposed) return;
            if (remote) setAccount(data);
            else setDaily(data.ok && Number.isFinite(data.tokens)?data:{error:true});
          } catch {
            if (!disposed) (remote?setAccount:setDaily)({error:'unavailable'});
          } finally {
            clearTimeout(timer);active.delete(kind);
            if (!disposed && remote) setBusy(false);
          }
        };
        const refresh=()=>{ void read('quota');void read('local'); };
        const wake=()=>{ if(Date.now()-last>=60000) void read('quota');void read('local'); };
        reload.current=refresh;
        refresh();
        const timer=setInterval(wake,30000);
        document.addEventListener('visibilitychange',wake);
        return ()=>{
          disposed=true;clearInterval(timer);reload.current=null;
          document.removeEventListener('visibilitychange',wake);
          for(const item of active.values())item.abort();
        };
      },[custom]);
      const names=zh?['5 小时','每周','每月']:['5 hours','Weekly','Monthly'];
      const rows=GO_WINDOWS.map((key,i)=>({key,name:names[i],data:account?.meters?.[key]}));
      const known=rows.filter(row=>row.data);
      const preferred=rows.find(row=>row.key===goWindow);
      const tight=preferred?.data ? preferred : known.slice().sort((a,b)=>
        a.data.left-b.data.left || Number(b.data.limited)-Number(a.data.limited))[0];
      const short=tight?tight.name+(zh&&!tight.data.limited?'余 ':' ')+(tight.data.limited?(zh?'已达限额':'at limit'):tight.data.left+'%'):'';
      const tokenText=daily?.ok?compactTokens(daily.tokens):'—';
      const message={
        'no-key':zh?'未找到 Go 密钥':'Go key not found',
        'credential-unavailable':zh?'无法读取 DSH 凭据':'DSH credentials unavailable',
        'invalid-key':zh?'Go 密钥无效':'Invalid Go key',
        'not-covered':zh?'该密钥无 Go 订阅权限':'Key not covered by Go',
        'slow-down':zh?'请求过于频繁，稍后重试':'Too many requests. Retry later.',
        timeout:zh?'额度查询超时':'Request timed out',
      }[account?.error] || (account?(zh?'订阅额度暂不可用':'Quota unavailable'):(zh?'正在查询…':'Loading…'));
      const title='OpenCode Go · '+(tight?(zh?'':'Left ')+short:message)+' · '+tokenText+' Tokens';
      const tone=left=>left<=10?'danger':left<=25?'warn':'good';
      const resetText=at=>new Date(at).toLocaleString(zh?'zh-CN':'en-GB',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
      return h('div',{className:'dsh-ub-root',ref:root,'data-rail':!wide,'data-open':open},
        h('button',{ref:trigger,type:'button',className:'dsh-ub-trigger',title,'aria-label':title,'aria-haspopup':'dialog','aria-expanded':open,onClick:()=>setOpen(!open)},
          !wide?h(Brand,{mode:'go',size:22}):tight?h(React.Fragment,null,
            h(BalanceRing,{ratio:tight.data.left/100,tone:tone(tight.data.left),zero:tight.data.left===0}),
            h('span',{className:'dsm-cut'},short),
            h('span',{className:'dsm-pct dsm-sub dsm-end'},tokenText)):
            h('span',{className:'dsm-cut'},daily?.ok?tokenText+' Tokens':message),
          wide&&h(ChevronUp)),
        open&&h('div',{className:'dsh-ub-panel dsm-go',role:'dialog',popover:'manual',tabIndex:-1,'aria-label':title},
          h(Head,{mode:'go',zh,menu:()=>{setOpen(false);menu();},pinned,onPin}),
          known.length ? h('table',{'aria-label':zh?'OpenCode Go 共享额度':'Shared OpenCode Go limits'},
            h('thead',null,h('tr',null,
              h('th',{scope:'col'},zh?'周期':'Period'),
              h('th',{scope:'col'},zh?'剩余额度':'Remaining'),
              h('th',{scope:'col'},zh?'重置（本地）':'Reset (local)'))),
            h('tbody',null,rows.map(({key,name,data})=>{const shown=key===tight?.key;return h('tr',{key,'data-level':data?tone(data.left):'neutral','data-shown':shown?'true':'false'},
              h('th',{scope:'row'},h('button',{type:'button',className:'dsm-go-period',disabled:!data,'data-shown':shown?'true':'false','aria-pressed':goWindow===key,title:zh?'在侧栏显示此周期':'Show this period in the sidebar',onClick:()=>chooseWindow(key)},name)),
              h('td',null,!data?'—':data.limited?h('span',{className:'dsm-go-stop'},zh?'已达限额':'At limit'):
                h('div',{className:'dsm-go-quota'},
                  h(Bar,{ratio:data.left/100,label:name}),
                  h('span',{className:'dsm-go-left'},data.left+'%'))),
              h('td',null,data?h('time',{dateTime:new Date(data.reset).toISOString(),title:new Date(data.reset).toLocaleString()},resetText(data.reset)):'—')
            );}))):
            h('div',{role:'status'},h('div',{className:'dsm-strong'},message),
              account?.error&&h('div',{className:'dsm-sub',style:{marginTop:4}},account.error==='no-key'?
                (zh?'请在 DSH 设置 → 模型中保存 opencode-go 的 API 密钥，然后点击刷新。':'Save the opencode-go API key in DSH Settings → Models, then refresh.'):
                (zh?'请核对 Go 工作区、密钥和网络。':'Check the Go workspace, key and network.'))),
          h('details',{className:'dsm-go-day'},
            h('summary',null,h('span',null,zh?'本机今日 Token':'Local tokens today'),
              h('span',{className:'dsm-go-value'},daily?.ok?fullInteger(daily.tokens):'—'),h(ChevronUp)),
            h('div',{className:'dsm-go-extra dsm-sub'},
              h('div',{className:'dsm-between'},h('span',null,zh?'请求次数':'Requests'),h('strong',null,daily?.ok?fullInteger(daily.requests):(daily?.error?(zh?'读取失败':'Unavailable'):'…'))),
              daily?.deepseekTokens>0&&h('div',{className:'dsm-between'},h('span',null,zh?'其中 DeepSeek Token':'Of which DeepSeek'),h('strong',null,fullInteger(daily.deepseekTokens))),
              custom&&h('div',null,(zh?'含当前关联服务商 · ':'Includes linked provider · ')+custom),
              h('span',null,zh?'按北京时间统计本机 DSH 用量':'DSH usage · Beijing time'))),
          preferred&&!preferred.data&&tight&&h('div',{className:'dsm-sub',role:'status'},
            zh?`${preferred.name}暂无数据，侧栏暂时显示${tight.name}额度。`:`No data for ${preferred.name}. Showing ${tight.name} for now.`),
          h('div',{className:'dsh-ub-foot dsm-go-footer'},
            h('span',{className:'dsm-sub',role:'status'},busy?(zh?'更新中…':'Updating…'):
              account?.synced?(zh?'更新于 ':'Updated ')+new Date(account.synced).toLocaleTimeString(zh?'zh-CN':'en-GB',{hour:'2-digit',minute:'2-digit'}):(zh?'未同步':'Not synced')),
            known.length>0&&h('div',{className:'dsm-go-window',role:'group','aria-label':zh?'侧栏显示周期':'Sidebar period'},
              h('button',{type:'button',className:'dsm-go-option','data-active':!goWindow,'aria-pressed':!goWindow,title:zh?'自动显示剩余比例最低的周期':'Show the period with the least remaining quota',onClick:()=>chooseWindow(null)},zh?'自动':'Auto'),
              ...rows.map(({key,name,data})=>h('button',{key,type:'button',className:'dsm-go-option','data-active':goWindow===key,'aria-pressed':goWindow===key,disabled:!data,title:name,'aria-label':name,onClick:()=>chooseWindow(key)},zh?name:({rolling:'5h',weekly:'Wk',monthly:'Mo'}[key])))),
            h('button',{type:'button',className:'dsh-ub-refresh','aria-label':t('refresh'),title:t('refresh'),'data-busy':busy,disabled:busy,onClick:()=>reload.current?.()},h(RefreshGlyph)))));
    }


    function Meter(props) {
      const {modes,chinese:zh,wide=true}=props;
      const {mode,proposal:p,detected,pinned,goWindow}=React.useSyncExternalStore(modes.subscribe,modes.getSnapshot);
      const [menu,setMenu]=React.useState(false);
      const show=()=>setMenu(true);
      const cancel=()=>{modes.answer(p,false);};
      const title=zh?'切换统计模式':'Switch meter';
      const chooseMode=key=>{setMenu(false);modes.ask(key);};
      const choice=(key,bind=false)=>{
        const active=mode===key&&!bind;
        const row=h('button',{type:'button',className:'dsm-choice','data-current':active?'true':'false',disabled:active,onClick:()=>bind?modes.bind(key):chooseMode(key)},
          h('span',{className:'dsm-choice-id'},h(Brand,{mode:key})),nameOf(key,zh),
          h('span',{className:'dsm-inline dsm-end dsm-sub'},active&&(zh?'当前':'Active'),h(Glyph,{type:active?'tick':'right'})));
        const pinnedThis=pinned&&!bind&&key===mode;
        const pinLabel=pinnedThis?(zh?'取消固定':'Unpin'):(bind?'':((zh?'固定 ':'Pin ')+nameOf(key,zh)));
        const slot=bind?h('span',{className:'dsm-menu-pin-slot','aria-hidden':true}):h('button',{type:'button',className:'dsm-pinflag dsm-menu-pin','data-on':pinnedThis?'true':'false','aria-pressed':pinnedThis?'true':'false','aria-label':pinLabel,title:pinLabel,onClick:event=>{event.stopPropagation();if(pinnedThis)modes.unpin();else{setMenu(false);modes.pin(key);}}},h(Glyph,{type:'pin',size:12}));
        return h('div',{key,className:'dsm-choice-row'},slot,row);
      };
      const pinButton=(extra='')=>h('button',{type:'button',className:'dsm-pinflag '+extra,'data-on':'true','aria-pressed':'true','aria-label':zh?'取消固定显示':'Unpin meter',title:zh?'已固定 · 点击取消':'Pinned · click to unpin',onClick:event=>{event.stopPropagation();modes.unpin();}},h(Glyph,{type:'pin',size:12}));
      return h('div',{className:'dsm-wrap','data-rail':!wide,'data-mode':mode==='go'?'go':mode==='ds'?'ds':'q'},
        h('style',null,STYLE+MODE_CSS),
        wide&&h('div',{className:'dsm-row'},
          h('button',{type:'button',className:'dsm-icon',title:nameOf(mode,zh)+' · '+title,'aria-label':title+' · '+nameOf(mode,zh),'aria-haspopup':'dialog',onClick:show},h(Brand,{mode,size:22})),
          pinned&&pinButton('dsm-pin-corner')),
        mode==='ds'?h(UsageBar,{...props,menu:show,zh,pinned,onPin:modes.togglePin}):
        mode==='go'?h(GoMeter,{zh,wide,menu:show,t:props.t,pinned,onPin:modes.togglePin,
          goWindow,chooseWindow:modes.chooseWindow,
          custom:detected?.target==='go'&&!PROVIDERS.has(detected.provider)?detected.provider:null}):
        h(Quota,{key:mode,region:mode,zh,wide,menu:show,t:props.t,pinned,onPin:modes.togglePin}),
        p&&p.bind?h(Modal,{key:'confirm',title:zh?'关联服务商？':'Link provider?',dismiss:cancel},
          p.provider&&h('p',null,(zh?'当前服务商 · ':'Provider · ')+p.provider),
          h('div',{className:'dsm-inline dsm-rule'},h(Brand,{mode:p.target,size:24}),h('span',{className:'dsm-title'},nameOf(p.target,zh))),
          h('p',null,zh?'记住该服务商与此模式的关联，之后自动切换到该模式。':'Remember this mode for this provider; later changes switch automatically.'),
          p.target==='go' && h('p',{className:'dsm-sub'},zh?'若已配置 Go 密钥，将向 OpenCode 查询订阅用量。':'If configured, the Go key will be used to check subscription usage.'),
          h('div',{className:'dsm-actions'},h('button',{type:'button',className:'dsm-action',onClick:cancel},zh?'取消':'Cancel'),
            h('button',{type:'button',className:'dsm-action dsm-primary',onClick:()=>{setMenu(false);modes.answer(p,true);}},zh?'确认关联':'Link'))):null,
        menu&&h(Modal,{key:'menu',title:zh?'统计模式':'Meter mode',dismiss:()=>setMenu(false)},
          choice('ds'),choice('go'),choice('intl'),choice('cn'),
          detected&&h('div',{className:'dsm-rule dsm-sub'},(zh?'服务商 · ':'Provider · ')+detected.provider),
          detected&&!PROVIDERS.has(detected.provider)&&(detected.target?
            h('button',{type:'button',className:'dsm-action',onClick:()=>modes.forget()},zh?'解除关联':'Forget provider'):
            h('div',null,h('p',null,zh?'将此服务商关联到统计模式':'Link provider to a meter'),choice('go',true),choice('intl',true),choice('cn',true)))));
    }


    // BILLING-BEGIN: parse only in the renderer. Never upload or store source rows.
    async function parseBills(files) {
      const limit = 16 * 1024 * 1024;
      function check(ok) { if (!ok) throw Error('Unsupported DeepSeek export'); }
      check(files.length > 0 && files.length <= 2 && files.every(f => f.size <= limit));
      const decode = bytes => new TextDecoder('utf-8',{fatal:true}).decode(bytes);
      const parts = new Map();
      let range, owner;
      function add(name, bytes) {
        const match = /^(cost|amount)-(\d{4}-\d\d-\d\d_\d{4}-\d\d-\d\d)\.csv$/i.exec(name);
        check(match && !parts.has(match[1]) && (!range || range === match[2]));
        range = match[2];
        parts.set(match[1].toLowerCase(),decode(bytes));
      }
      if (files.length === 1) {
        const bytes = new Uint8Array(await files[0].arrayBuffer());
        const view = new DataView(bytes.buffer);
        const u16 = i => view.getUint16(i,true), u32 = i => view.getUint32(i,true);
        let end = bytes.length - 22;
        while (end >= Math.max(0,bytes.length-65557) && u32(end)!==0x06054b50) end--;
        check(end>=0 && u32(end)===0x06054b50 && u16(end+10)===2);
        let i = u32(end+16);
        for (let n=0; n<2; n++) {
          check(u32(i)===0x02014b50 && !(u16(i+8)&1));
          const method=u16(i+10), packed=u32(i+20), size=u32(i+24), local=u32(i+42);
          check((method===0||method===8) && size<=limit && u32(local)===0x04034b50);
          const name=decode(bytes.subarray(i+46,i+46+u16(i+28)));
          const start=local+30+u16(local+26)+u16(local+28);
          check(start+packed<=i);
          let data=bytes.subarray(start,start+packed);
          if (method===8) {
            const reader=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
            data=new Uint8Array(size);
            let offset=0;
            for (;;) {
              const {done,value}=await reader.read();
              if (done) break;
              if (offset+value.length>size) { await reader.cancel(); check(false); }
              data.set(value,offset); offset+=value.length;
            }
            check(offset===size);
          }
          check(data.length===size);
          let crc=0xffffffff;
          for (const byte of data) {
            crc^=byte;
            for(let bit=0;bit<8;bit++) crc=(crc>>>1)^((crc&1)?0xedb88320:0);
          }
          check((~crc>>>0)===u32(i+16));
          add(name,data);
          i+=46+u16(i+28)+u16(i+30)+u16(i+32);
        }
      } else {
        for(const file of files) add(file.name,new Uint8Array(await file.arrayBuffer()));
      }
      const days=new Map();
      function consume(kind, row) {
        check(row.user_id && (!owner || owner===row.user_id));
        owner=row.user_id;
        check(/(Z|[+-]\d\d:\d\d)$/.test(row.start_time_iso));
        const date=new Date(Date.parse(row.start_time_iso)+28800000).toISOString().slice(0,10);
        check(date>=range.slice(0,10) && date<=range.slice(11));
        const day=days.get(date)||{date,requests:0,input:0,output:0,cost:0,tools:0,searches:0,fetches:0};
        days.set(date,day);
        if (kind==='cost') {
          check(row.currency==='CNY' && /^\d+(\.\d+)?$/.test(row.cost));
          const units=Math.round(Number(row.cost)*1e10);
          day.cost+=units;
          check(Number.isSafeInteger(day.cost));
          if (/^(server-)?tool-(search|fetch)$/.test(row.name)) day.tools+=units;
          day.hasCost=true;
        } else {
          const units=Number(row.amount);
          check(/^\d+$/.test(row.amount) && Number.isSafeInteger(units));
          const field=({request_count:'requests',input_cache_hit_tokens:'input',
            input_cache_miss_tokens:'input',output_tokens:'output',
            function_call:/^(server-)?tool-search$/.test(row.name)?'searches':/^(server-)?tool-fetch$/.test(row.name)?'fetches':null})[row.type];
          check(typeof field==='string');
          day[field]+=units;
          check(Number.isSafeInteger(day[field]));
          day.hasAmount=true;
        }
      }
      for(const kind of ['cost','amount']) {
        const s=parts.get(kind);
        check(s);
        let header, row=[], field='', quoted=false;
        for(let i=0;i<=s.length;i++) {
          const c=s[i]??'\n';
          if (c==='"') {
            if (quoted && s[i+1]==='"') {field+='"';i++;}
            else quoted=!quoted;
          } else if (!quoted && (c===','||c==='\n'||c==='\r')) {
            row.push(field);field='';
            check(row.length<=80);
            if (c===',') continue;
            if (row.length>1 || row[0]) {
              if (!header) header=row;
              else {
                check(row.length===header.length);
                consume(kind,Object.fromEntries(header.map((key,j)=>[key,row[j]])));
              }
            }
            row=[];
          } else field+=c;
        }
        check(!quoted);
      }
      check(days.size>0);
      return [...days.values()].sort((a,b)=>b.date.localeCompare(a.date)).map(d=>{
        check(d.hasCost && d.hasAmount);
        return {date:d.date,requests:d.requests,costYuan:d.cost/1e10,
          tokens:{input:d.input,output:d.output,total:d.input+d.output},
          coverage:{searches:d.searches,fetches:d.fetches,toolCostYuan:d.tools/1e10}};
      });
    }
    // BILLING-END

    function includeTrash() {
      try { return localStorage.getItem('dsh.usageBar.trash.v1')==='yes'; } catch {return false;}
    }

    function UsageBar({ menu, zh, t, useBalance, useUsage, wake, refreshNow, calibrateLimit, followTopUp, wide = true, pinned, onPin }) {
      const state = useBalance(value => value);
      const local = useUsage(value => value);
      const owner = state.status === 'ready' ? JSON.stringify([state.accountId,state.generation]) : null;
      const [bill,setBill] = React.useState(null);
      const [importState,setImportState] = React.useState('');
      const [trash,setTrash] = React.useState(includeTrash);
      const picker = React.useRef(null);
      const attempt = React.useRef(0);
      React.useEffect(()=>{
        setBill(null);setImportState('');
        return ()=>{attempt.current++;};
      },[owner]);
      const report = owner && bill?.owner===owner ? bill.days[bill.index] : null;
      const usage = report ? {...report,status:'ready'} : local;
      const official = usage.official === true;
      const estimated = !report && !official;
      const syncFailed = usage.status==='unavailable' || ['login','denied','scope','origin','format','currency','platform'].includes(usage.syncError);
      const coverage = usage.coverage;
      const tokenTitle = report ? report.date.slice(5)+' Token' : t('todayToken');
      const importFiles = async event => {
        const files=Array.from(event.target.files||[]);
        event.target.value='';
        if (!files.length) return;
        const seq=++attempt.current;
        setImportState('busy');
        try {
          const days=await parseBills(files);
          if (seq!==attempt.current) return;
          setBill({owner,days,index:0});
          setImportState('');
        } catch {
          if (seq===attempt.current) setImportState('error');
        }
      };
      const toggleTrash = event => {
        const checked=event.target.checked;
        try {localStorage.setItem('dsh.usageBar.trash.v1',checked?'yes':'no');} catch {return;}
        setTrash(checked);
        void refreshNow();
      };
      const detail = (title,value)=>h('div',{className:'dsm-between'},h('span',null,title),h('strong',null,value));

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
      usePanel(open && state.status !== 'hidden',rootRef,triggerRef,()=>{setOpen(false);setCalibrating(false);});
      React.useEffect(() => {
        if (!open) return undefined;
        const timer = setInterval(() => { rerender(value => value + 1); }, 15000);
        return () => clearInterval(timer);
      }, [open]);
      const pendingSetupKey = state.status === 'ready' && state.cycle !== null && state.cycle !== undefined && state.cycle.source === 'pending'
        ? state.cycleKey
        : null;
      React.useEffect(() => {
        if (pendingSetupKey !== null) setOpen(true);
      }, [pendingSetupKey]);
      if (state.status === 'hidden') return h('button',{className:'dsm-action',type:'button',onClick:menu,title:'DeepSeek'},wide?(zh?'未登录 · 切换模式':'Signed out · Switch'):h(Brand,{mode:'ds',size:22}));

      const balanceReady = state.status === 'ready';
      const amount = balanceReady && state.total ? formatBalance(state.total.value, state.total.symbol) : '—';
      const fresh = balanceReady && state.stale !== true;
      const cycle = balanceReady ? state.cycle : null;
      const needsSetup = balanceReady && cycle !== null && cycle !== undefined && cycle.source === 'pending';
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
      const spend = report ? '¥'+report.costYuan.toFixed(6) : official ? '¥'+usage.costYuan.toFixed(2) : usageReady ? formatEstimatedCost(usage.costYuan) : '—';
      const balanceStale = balanceReady && state.stale === true;
      const usageStale = usageReady && usage.stale === true;
      const stale = balanceStale || usageStale || (!balanceReady && state.status === 'unavailable') || (!usageReady && usage.status === 'unavailable');
      const lastSynced = usageReady && !report ? usage.generatedAt : state.syncedAt || 0;
      let syncText = relativeSync(t, lastSynced, Date.now());
      const delayed = stale || (official && Date.now()-lastSynced>330000);
      if (delayed && lastSynced > 0) syncText = t('stalePrefix') + syncText;
      if (report) syncText=zh?'账单快照':'Snapshot';
      else if (official) syncText=(zh?'官方同步 · ':'Official · ')+syncText;
      else if (usage.status==='loading') syncText=zh?'正在同步':'Syncing';
      else if (syncFailed) syncText=usageReady?(zh?'同步失败 · 本机估算':'Sync failed · Estimate'):(zh?'同步失败':'Sync failed');
      else syncText=(zh?'本机估算 · ':'Local · ')+syncText;
      const indicator=syncFailed?'var(--red)':official&&!delayed?'var(--green)':'#E6AB18';
      const label = t('accountBalance') + ' ' + amount + '，' + (report ? (zh?'账单快照 ':'Snapshot ') : '') + tokenTitle + ' ' + (usageReady ? tokenFull : '—');

      const manualRefresh = () => {
        if (busy) return;
        setBusy(true);
        Promise.resolve(refreshNow(true)).catch(() => {}).then(() => { setBusy(false); });
      };
      const toggle = () => { if (!open) wake(); setOpen(value => { if (value) setCalibrating(false); return !value; }); };

      const ring = h(TokenRing, { inputRatio, outputRatio, active: activeRing });
      const balanceRing = h(BalanceRing, { ratio: bs.ratio, tone: bs.tone, zero: balanceZero });
      const trigger = h('button', {
        ref: triggerRef, type: 'button', className: 'dsh-ub-trigger',
        onClick: toggle, 'aria-expanded': open, 'aria-haspopup': 'dialog', 'aria-controls': PANEL_ID,
        'aria-label': label, title:'DeepSeek · '+label,
      },
        wide ? balanceRing : h(Brand,{mode:'ds',size:22}),
        wide && h('span', { className: 'dsh-ub-amount' }, amount),
        wide && ring,
        wide && h('span', { className: 'dsh-ub-token' }, report ? tokenCompact+'*' : tokenCompact),
        wide && h(ChevronUp),
      );

      const openCalibration = () => {
        setDraft(positiveCurrent ? plainDecimal(state.total.value) : '');
        setCalibrationError('');
        setCalibrating(true);
      };
      const submitLimit = (value, source) => {
        const trimmed = value.trim();
        const parsed = parseDecimal(trimmed);
        if (parsed === null || parsed.negative || parsed.digits === '') { setCalibrationError(t('invalidLimit')); return; }
        if (calibrateLimit(trimmed, source) === true) { setCalibrating(false); setCalibrationError(''); setDraft(''); }
        else setCalibrationError(t('invalidLimit'));
      };
      const submitCalibration = (value) => submitLimit(value, 'manual');

      const panel = open && h('div', { id: PANEL_ID, popover:'manual', tabIndex:-1, className: 'dsh-ub-panel dsm-go dsm-unified', role: 'dialog', 'aria-label': t('details'), 'aria-modal': false },
        h(Head,{mode:'ds',zh,menu:()=>{setOpen(false);menu();},pinned,onPin}),
        needsSetup && h('div', { className: 'dsh-ub-calibration dsh-ub-onboarding', role: 'group', 'aria-label': t('setupTitle') },
          h('div', { className: 'dsh-ub-cal-title' }, t('setupTitle')),
          h('div', { className: 'dsh-ub-cal-hint' }, t('setupHint')),
          h('button', {
            type: 'button', className: 'dsh-ub-cal-preset', disabled: !positiveCurrent,
            onClick: () => submitLimit(plainDecimal(state.total.value), 'initial'),
          }, t('setupUseCurrent').replace('{amount}', amount)),
          h('form', { className: 'dsh-ub-cal-form', onSubmit: (event) => { event.preventDefault(); submitLimit(draft, 'manual'); } },
            h('input', {
              className: 'dsh-ub-cal-input', type: 'text', inputMode: 'decimal', autoComplete: 'off', spellCheck: false,
              value: draft, placeholder: t('manualPlaceholder'), 'aria-label': t('setupManualLabel'),
              onChange: (event) => { setDraft(event.target.value); setCalibrationError(''); },
            }),
            h('button', { type: 'submit', className: 'dsh-ub-cal-submit', disabled: draft.trim() === '' }, t('setupConfirm')),
          ),
          calibrationError !== '' && h('div', { className: 'dsh-ub-cal-error', role: 'alert' }, calibrationError),
        ),
        h('table',{'aria-label':t('accountBalance')},
          h('thead',null,h('tr',null,h('th',null,zh?'账户':'Account'),h('th',null,zh?'剩余比例':'Remaining'),h('th',null,zh?'金额':'Amount'))),
          h('tbody',null,
            h('tr',{'data-level':bs.tone},
              h('th',{scope:'row'},t('accountBalance')),
              h('td',null,h('div',{className:'dsm-go-quota',title:remainingText},
                h(Bar,{ratio:bs.ratio,label:t('accountBalance')}),
                h('span',{className:'dsm-go-left','data-field':'remaining'},bs.percent===null?'—':bs.percent+'%'))),
              h('td',{'data-field':'balance',className:'dsm-money'},amount)),
            h('tr',null,h('th',{scope:'row',colSpan:2},t('limit')),h('td',{'data-field':'limit',className:'dsm-money'},limitText)),
            h('tr',null,h('th',{scope:'row',colSpan:2},report ? (zh?'账单快照':'Snapshot') : official ? (zh?'今日消费':'Today’s spend') : t('todaySpend')),h('td',{'data-field':'spend',title:official?'¥'+usage.costYuan.toFixed(6):spend,className:'dsm-money'},spend)))),
        bs.topUp&&h('a',{className:'dsh-ub-topup-link',href:topUpHref,target:'_blank',rel:'noopener noreferrer','aria-label':t('topUpAccessible'),onClick:()=>followTopUp()},t('topUp'),h(ArrowUpRight)),
        cycle&&cycle.pending&&h('div',{className:'dsh-ub-hint',role:'status'},t('confirming')),
        cycle&&!cycle.pending&&cycle.source==='initial'&&h('div',{className:'dsh-ub-hint'},t('provisional')),
        h('details',{className:'dsm-go-day'},
          h('summary',null,h('span',null,tokenTitle),h('span',{className:'dsm-go-value','data-field':'tokens'},tokenFull),h(ChevronUp)),
          h('div',{className:'dsm-go-extra dsm-sub'},
            h('div',{className:'dsm-between'},h('span',{className:'dsh-ub-legend-item'},h('i',{className:'dsh-ub-dot','data-series':'input'}),t('input')),h('strong',null,usageReady?fullInteger(inputTokens):'—')),
            h('div',{className:'dsm-between'},h('span',{className:'dsh-ub-legend-item'},h('i',{className:'dsh-ub-dot','data-series':'output'}),t('output')),h('strong',null,usageReady?fullInteger(outputTokens):'—')),
            usageReady && detail(zh?'模型请求':'Model requests',fullInteger(usage.requests)),
            coverage && detail(zh?'搜索 / 抓取':'Search / fetch',coverage.searches+' / '+coverage.fetches),
            coverage && detail(zh?'已含工具费':'Tools included',(estimated?'≈':'')+'¥'+coverage.toolCostYuan.toFixed(3)),
            official && detail(zh?'今日消费（DSH）':'DSH total','¥'+usage.costYuan.toFixed(6)),
            official && coverage?.otherTools>0 && detail(zh?'其他工具':'Other tools',coverage.otherTools),
            estimated && coverage && detail(zh?'自动审查 / 其他辅助':'Review / other',coverage.observer?coverage.autoReview+' / '+(coverage.auxiliary-coverage.autoReview):'—'),
            estimated && coverage && detail(zh?'压缩 / 回收站请求':'Summary / trash',coverage.compactions+' / '+(coverage.trashEnabled?coverage.trashRequests:'—')),
            estimated && coverage?.unreadable>0 && h('div',{role:'status'},zh?'部分本机记录无法读取':'Some local records were unavailable'),
            estimated && h('div',null,usage.syncError==='login'?(zh?'请检查 DeepSeek 登录状态':'Check your DeepSeek sign-in'):(zh?'官方数据暂不可用，本机估算可能漏记。':'Official data unavailable. Local usage may be incomplete.')),
            estimated && h('label',{style:{display:'flex',gap:5,alignItems:'center'}},
              h('input',{type:'checkbox',checked:trash,onChange:toggleTrash}),zh?'计入本机回收站会话':'Include local trash'))),
        h('div',{className:'dsm-between dsm-sub',style:{gap:4,flexWrap:'wrap',paddingBlock:'4px'}},
          h('input',{type:'file',hidden:true,ref:picker,multiple:true,accept:'.zip,.csv',onChange:importFiles}),
          report ? h('select',{'aria-label':zh?'账单日期':'Bill date',style:{font:'inherit',color:'inherit',background:'var(--bg)',maxWidth:'48%'},
              value:bill.index,onChange:e=>setBill({...bill,index:Number(e.target.value)})},
              bill.days.map((day,i)=>h('option',{key:day.date,value:i},day.date))) :
            h('a',{href:'https://platform.deepseek.com/usage',target:'_blank',rel:'noopener noreferrer',style:{color:'inherit'}},zh?'官方用量 ↗':'Usage ↗'),
          report && h('button',{type:'button',className:'dsm-action',onClick:()=>{attempt.current++;setBill(null);setImportState('');}},zh?'返回今日':'Today'),
          h('button',{type:'button',className:'dsm-action',disabled:!owner||importState==='busy',onClick:()=>picker.current?.click(),
            title:zh?'选择官方 ZIP 或同时选择 cost 和 amount 两份 CSV，仅在本地解析':'Choose a ZIP or both cost and amount CSVs. Local only.'},
            importState==='busy'?'…':report?(zh?'重新导入':'Import'):(zh?'导入账单 ZIP / CSV':'Import ZIP / CSV'))),
        report && h('div',{className:'dsm-sub',role:'status'},zh?'导入快照 · 刷新不会改变此账单':'Snapshot · Refresh updates live data only'),
        importState==='error' && h('div',{className:'dsh-ub-cal-error',role:'alert'},zh?'请选官方人民币账单 ZIP，或同次导出的 cost 和 amount 两份 CSV。':'Choose a CNY ZIP or matching cost and amount CSVs.'),
        h('div', { className: 'dsh-ub-foot' },
          h('span', { className: 'dsh-ub-sync', 'data-stale': delayed ? 'true' : 'false',title:syncText }, h('i',{'aria-hidden':true,style:{display:'inline-block',width:7,height:7,borderRadius:'50%',marginRight:5,background:indicator}}),syncText),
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
            record = { accountId, currency, limit: null, lastRecharge: recharge ?? '0e0', updatedAt: now, source: 'pending' };
            writeStoredCycle(accountId, currency, generation, record);
            return { cycleKey, record, pending: false };
          }
          if (record.limit === null) {
            if (recharge !== null && recharge !== record.lastRecharge) {
              record = { ...record, lastRecharge: recharge, updatedAt: now };
              writeStoredCycle(accountId, currency, generation, record);
            }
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

        const calibrateLimit = (value, source = 'manual') => {
          if (balanceSnapshot.status !== 'ready' || balanceSnapshot.stale === true || !balanceSnapshot.total || balanceSnapshot.cycleKey === null) return false;
          const parsed = parseDecimal(value);
          if (parsed === null || parsed.negative || parsed.digits === '') return false;
          const recordSource = ['initial', 'manual'].includes(source) ? source : 'manual';
          const record = {
            accountId: balanceSnapshot.accountId, currency: balanceSnapshot.total.currency,
            limit: value, lastRecharge: balanceSnapshot.recharge ?? balanceSnapshot.cycle.lastRecharge,
            updatedAt: Date.now(), source: recordSource,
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

        const modes = createModes(mode => {
          if (mode === 'ds') sync(ctx.accountUi.getSnapshot(), true);
          else sync({}, true);
        });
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
                accountId: knownAccountId, generation, recharge, cycleKey: observed === null ? null : observed.cycleKey,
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

        const refreshUsage = (force=false) => {
          if (disposed || !signedIn) return Promise.resolve();
          if (usageRefreshing !== undefined) return usageRefreshing;
          const previous = usageSnapshot;
          const today = Math.floor((Date.now()+28800000)/86400000)*86400000-28800000;
          if(!force && previous.official && !previous.stale && previous.dayStart===today &&
              Date.now()>=previous.generatedAt && Date.now()-previous.generatedAt<300000) return Promise.resolve();
          const generation = revision;
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), USAGE_FETCH_TIMEOUT_MS);
          const request = (async () => {
            try {
              const read = async (path,headers) => {
                const response=await fetch(path,{method:'GET',cache:'no-store',credentials:'same-origin',
                  headers:{accept:'application/json',...headers},signal:controller.signal});
                if(!response.ok) throw Error('Usage response unavailable');
                return response.json();
              };
              let value, syncError;
              try {
                value=await read('/api/dsh-meter/official',{'x-dsh-meter-billing':force?'refresh':'read'});
                if(!value?.ok || value.official!==true || !value.tokens || !Number.isFinite(value.costYuan)) {
                  syncError=value?.error||'unavailable';
                  value=null;
                }
              } catch { syncError='network'; }
              if (disposed || generation !== revision || controller.signal.aborted) throw Error('Usage cancelled');
              if(!value) value=await read(USAGE_PATH,includeTrash()?{'x-dsh-meter-trash':'include'}:{});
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
                status: 'ready', tokens, coverage:value.coverage, official:value.official===true, dayStart:value.dayStart, syncError, costYuan: typeof value.costYuan === 'number' ? value.costYuan : null,
                generatedAt: Number(value.generatedAt) || Date.now(), stale: false, requests: Number(value.requests) || 0,
              });
              // A completed model request raises the persisted total: calibrate balance immediately.
              if (previous.status === 'ready' && tokens.total > previous.tokens.total) void refresh();
            } catch (error) {
              if (disposed || generation !== revision) return;
              console.error('[dsh-meter] daily usage read failed', error);
              if (usageSnapshot.status === 'ready' && (!usageSnapshot.official || usageSnapshot.dayStart===today)) publishUsage({ ...usageSnapshot, stale: true });
              else publishUsage({ status: 'unavailable', tokens: ZERO_TOKENS, costYuan: null, generatedAt: 0 });
            } finally {
              clearTimeout(timeout);
            }
          })();
          usageRefreshing = request;
          void request.finally(() => { if (usageRefreshing === request) usageRefreshing = undefined; });
          return request;
        };

        const refreshNow = (force=false) => Promise.all([refresh(), usageRefreshing ? usageRefreshing.then(()=>refreshUsage(force)) : refreshUsage(force)]).then(() => undefined);
        const wake = () => {
          if (disposed || !signedIn) return;
          if (balanceSnapshot.status === 'unavailable') void refresh();
          if (usageSnapshot.status === 'unavailable' || usageSnapshot.status === 'ready') void refreshUsage();
        };

        const sync = (state, reset) => {
          if (disposed) return;
          const active = modes.getSnapshot().mode === 'ds' && state.view !== undefined && state.view.status === 'credential-stored' && !state.failed;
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

        if (typeof ctx.inject === 'function') {
          ctx.inject(['sessions','modelDirectories'], scope => {
            scope.effect(() => watchSelection(scope,modes), 'dsh-meter: watch provider');
          });
        }
        ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
          name: 'sidebar.footer.action', id: 'account-usage-bar', order: 10, locale: NS,
          inject: () => ({ modes, chinese: ctx.locale.getSnapshot().active.startsWith('zh'), hooks: { balance: balanceStore, usage: usageStore }, wake, refreshNow, calibrateLimit, followTopUp }),
        }, Meter));
      },
    };
  },
});
