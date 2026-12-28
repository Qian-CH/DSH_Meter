# Three-mode 1.1.0-rc5
See [Preview instructions](使用说明.md) for OpenCode Go and Qoder. The historical DeepSeek guide below describes the old release.

# DSH_Meter · a compact usage bar for DSH

<p align="center"><img src="icon.svg" width="76" height="76" alt="DSH_Meter icon"></p>

<p align="center">Account balance and today's token usage in one quiet, dual-ring row in the DeepSeek Harness sidebar. Open it only when you want the details.</p>

<p align="center">English · <a href="README.md">简体中文</a></p>

> Author: Qian-CH. Community plugin, not an official DeepSeek product. Version `1.0.0+stable` (first stable release), compatible with Windows DSH Desktop `0.4.0-rc.1` (see `engines.dsh` in `package.json` for the supported range).

## What it does

DSH_Meter adds a 28 px row **above** DSH's native sidebar account entry without moving or covering the account row, session list, or conversation:

`balance ring → balance amount → today's token ring → compact token count → chevron`

- The **balance ring** starts at 12 o'clock and fills clockwise to `current usable balance ÷ cycle limit`. Green means normal, orange low, red critical, and neutral grey unknown. A known zero balance keeps a warning-coloured outline but draws no progress arc.
- The **token ring** uses deep blue for today's input share (cached input included) and light blue for output. It shows the composition of usage and never changes colour for balance warnings.
- Both rings and their paired values share a baseline and typographic rhythm. In the collapsed sidebar rail, only the balance ring is shown when the host still renders the footer slot.
- Click the whole row to open a non-modal detail card **upwards**. Click again, click outside, or press `Esc` to close; `Esc` restores focus to the trigger.

## Expanded card

1. **Account balance**, read from the signed-in DSH account.
2. **Cycle limit / remaining percentage**, a local estimate. On first use the plugin asks whether to use the current balance as the initial limit or lets you enter one; it then resets when a top-up is detected or can be calibrated by hand.
3. **Today's estimated spend**, marked with `≈`, using official list prices and peak/off-peak completion time.
4. **Today's tokens**, the full integer plus compact input/output legend.
5. **Sync status and actions**: last update, refresh, and `Calibrate limit`. A failed read keeps the last successful value and marks it stale.

### Balance warnings and top-up entry

Thresholds live in `BALANCE_POLICY` at the top of [client.js](client.js):

| State | Rule, evaluated top to bottom | `Top up ↗` link in the card |
|---|---|---|
| Red · critical | usable balance ≤ 0; or CNY balance < ¥1; or remaining ratio < 10% | shown |
| Orange · low | not red, and CNY balance < ¥5; or remaining ratio < 30% | shown |
| Green · normal | any other known normal state | hidden |

Unknown or stale data never raises a warning. Stale data keeps the last known value, reports the sync failure, and hides the link. For currencies other than CNY, only the exhaustion and remaining-ratio rules apply; CNY amount thresholds never do. The link is restricted to HTTPS `platform.deepseek.com/top_up` and falls back to the official top-up home for anything else. The plugin never tops up or pays automatically.

## How the cycle limit works

**“Cycle limit” is a local display reference, not an official DeepSeek quota or proof of a top-up order.** It gives “how much of this cycle is left?” a stable denominator.

- **First setup:** the plugin no longer silently turns the current balance into the limit. After the first balance read it opens the card and asks whether to use the current balance as the initial limit (`source: initial`), or lets you enter the total after the last top-up (`source: manual`). Until confirmed, `limit` is empty and the remaining percentage shows `—`; no guessed value is written. DSH currently exposes no recharge/order-history API, so the plugin cannot automatically fetch the last year's recharge records; manual entry is the fallback. If the first balance is zero, enter an initial limit manually or wait for funds.
- **Usable balance** sums the recharge wallet and positive granted bonus funds. Whether a top-up occurred depends only on the recharge wallet (`normal_wallets`), so a bonus-only change never starts a new cycle.
- **Automatic top-up detection:** when the recharge wallet rises above the previous observation, the plugin records the pre-rise recharge value and first observed new total. After about 1.2 seconds it makes a fresh, independent balance request. Only if the recharge wallet is still above its pre-rise value does it commit `max(first observed total, rechecked total)` as the new limit and update the recharge baseline (`source: auto`). A failed recheck waits for another independent valid observation; cached values never confirm a top-up.
- **Manual calibration:** `Calibrate limit` lets you accept the current positive balance as 100%, or enter the actual positive total after a top-up. Confirm applies immediately (`source: manual`); cancel changes nothing. This only adjusts the local ratio and never touches funds or usage records.
- **Account isolation:** records are stored in browser `localStorage` under prefix `dsh.usageBar.cycle.v1:` using a stable account profile ID and currency. A record contains the limit, last recharge-wallet balance, update time, and source. Without a reliable profile ID it stays in memory only and never carries across accounts. Sign-out or a switch to another account advances a generation and discards late responses from the old one.

The inference has blind spots. If spending immediately offsets a top-up before the next balance read, it may go undetected. DSH's balance API exposes no orders, refunds, billing periods, or recharge history. Treat the limit as a display aid and DeepSeek's billing page as authoritative.

## Data sources

| Data | Source | Notes |
|---|---|---|
| Balance, account | `ctx.remote.account.getBalance/getProfile` through DSH's existing signed-in account | Reuses the DSH session; no extra credentials and no login bypass |
| Today's tokens, requests, models | Persisted local DSH session logs | Host route `GET /api/dsh-meter/usage`; Beijing calendar day; only `deepseek*` provider records counted |
| Spend estimate | Prices/peak windows in [pricing.js](pricing.js) and the dynamic holiday calendar in [holidays.js](holidays.js) | Rounded for display; `—` for an unknown model or a year with no holiday data |
| Local sync/refresh | Same-origin fetch, existing account events, and holiday JSON updates | Business data stays local; holiday updates fetch public data only |

Counting rules:

- Only final provider usage on each `assistant/message` is counted. Reasoning tokens are already included in `outputTokens`, so they are not added again.
- `cacheReadTokens` is part of input. Displayed input = uncached `inputTokens` + cache reads + cache writes; output is shown separately.
- The fork-inherited event prefix is skipped, and requests are deduplicated by persisted session ID + event sequence. Multiple tabs, reconnects, and repeated polling therefore do not double count; today's totals survive a DSH restart.
- The Host caches parsed usage summaries per session and checks a lightweight observation signature (source, cursor, inherited-prefix length, durable revision). Only changed or new sessions trigger a complete log read.
- Unchanged cold historical sessions skip `observeSession`/`readSession` for a 5-minute recheck window; they are rechecked immediately when they become live or after the window, keeping polling cheap with large histories.
- Usage aggregation has a default 10-second timeout: the Host returns `504` with `usage-timeout`; the client aborts a usage request after 12 seconds, keeps the last value, and marks it stale.
- The holiday calendar bundles the 2026 and 2027 State Council schedules. On startup the Host tries to fetch the current Beijing year and the next year from [holiday-cn](https://github.com/NateScarlet/holiday-cn) JSON (GitHub raw first, jsDelivr as a fallback), validates years/dates, hot-swaps the data, and writes a DSH user cache (by default `~/.dsh/cache/dsh-meter-holidays.json`; when `DSH_PROFILE_DIR` is provided, `cache/dsh-meter-holidays.json` inside that profile). It refreshes every 24 hours, keeps the cache/bundled data on failure, and retries every 6 hours. Newly published years such as 2027 are picked up without editing code or shipping a new plugin release.
- Usage attributable to local sessions, including attributable subagents, is aggregated. The natural day changes at midnight Beijing time and never resets the balance cycle.

### Price estimate

[pricing.js](pricing.js) currently covers `deepseek-flash` and `deepseek-v4-pro`, in CNY per million tokens:

| Model | Window | Cache-hit input | Cache-miss input | Output |
|---|---|---:|---:|---:|
| deepseek-flash | peak | ¥0.04 | ¥2 | ¥8 |
| deepseek-flash | off-peak | ¥0.02 | ¥1 | ¥4 |
| deepseek-v4-pro | peak | ¥0.30 | ¥9 | ¥27 |
| deepseek-v4-pro | off-peak | ¥0.15 | ¥4.5 | ¥13.5 |

Prices were retrieved from DeepSeek's official documentation on 2026-12-19. Peak hours are 09:00–12:00 and 14:00–18:00 Beijing time, Monday–Friday, excluding statutory holiday dates; all other times are off-peak. Each request is priced at its recorded completion time, and cache writes are estimated at the cache-miss input price.

The bundled holiday baseline comes from State Council notices: the [2026 notice](https://www.gov.cn/zhengce/zhengceku/202511/content_7047091.htm) and the [2027 notice, 国办发明电〔2026〕10号](https://www.gov.cn/zhengce/zhengceku/202611/content_7085102.htm). Online updates use the JSON maintained by holiday-cn, whose `papers` field retains the corresponding gov.cn notice URLs. If an event's year has no data at all in the current calendar (for example, the next year's schedule is not yet published and nothing is cached), the plugin still conservatively shows `—` for that day's spend and lists the year in `uncoveredHolidayYears`. That is a guard for genuinely missing data, not a substitute for the 2027 data.

This is an **estimate**. Official price changes, promotional credits, discounts, and billing rounding can make actual charges differ. A dash means an unpriced model or missing holiday data for that year was encountered, not zero spend. Update [pricing.js](pricing.js) when official prices change; `holidays.js` refreshes holiday data automatically and also keeps an editable offline baseline.

## Privacy

- No second account, no reading or storing DSH login secrets, and no telemetry or analytics SDK. Apart from holiday updates, no network requests are made; holiday refreshes request the public holiday-cn JSON from `raw.githubusercontent.com` / `cdn.jsdelivr.net` and send no account, session, or machine data.
- Usage is aggregated inside the local DSH Host from token counts, timing, and model metadata. Conversation text is not returned by the route or written into cycle records.
- `localStorage` holds only balance baselines and the limit needed for the local cycle. It can be inspected or cleared in browser developer tools.
- The top-up link opens DeepSeek's official platform only when clicked. Sign-in and payment there are outside this plugin.

## Install

Requires DSH Desktop `0.4.0-rc.1` or a compatible `0.4.x` release (see `engines.dsh`). Actual verification so far is **Windows Desktop only**.

```powershell
git clone https://github.com/Qian-CH/DSH_Meter.git
```

1. Open DSH's **Plugins** page and choose **Add plugin**.
2. Select the cloned `DSH_Meter` folder as a local directory.
3. Enable **DSH_Meter** in the installed list. There is no build step and no runtime npm dependency.
4. While signed in, the dual-ring row appears above the sidebar account entry. While signed out, neither balance nor usage is shown.

A local-directory install links the folder, so keep it in place while installed. To update, run `git pull`, then reload or restart DSH. Disable the row under Plugins to stop rendering and polling; the DSH installation is never modified.

## Customisation

There is no settings page. Edit these values and reload DSH:

- **Balance thresholds:** `BALANCE_POLICY` at the top of [client.js](client.js). Monetary thresholds are decimal strings to keep exact precision.
- **Prices:** `PRICING_INFO` and `MODEL_PRICES` in [pricing.js](pricing.js). Keep the `peak` / `offPeak` tiers with `cacheHit` / `cacheMiss` / `output` when adding a model.
- **Holidays:** normally no edit is needed. `BUNDLED_HOLIDAYS` in [holidays.js](holidays.js) is the offline baseline and `HOLIDAY_DATA_SOURCES` controls the online sources; the Host refreshes the current and next year and caches successful results.
- **Refresh cadence:** [client.js](client.js) normally polls balance every 30 s and usage every 5 s, with immediate refreshes when the page becomes visible or gains focus. An open card updates its relative timestamp every 15 s.

## Compatibility and limits

- Compatibility check: loads on DSH Desktop `0.4.0-rc.1` (Windows). The English and Chinese UI, light theme, collapsed rail, expanded card, calibration, and refresh interactions were originally verified on DSH Desktop `0.3.0-rc.4`.
- It uses DSH's `sidebar.footer.action` slot plus account remotes and local session-query APIs. These are not a stable cross-version contract; a newer DSH release may need adaptation. `engines.dsh` states the package range, not per-release verification.
- The CI test matrix covers Ubuntu, Windows, and macOS (Node.js 24), including holidays, the Host route, client network interruption/recovery, account switching, visibility/focus wake paths, and client timeout tests. `stability.yml` runs a 10-minute Host memory/CPU monitor on Windows and macOS every week. The macOS DSH Desktop UI has still not been manually checked, and other DSH releases, dark theme, and complete keyboard/screen-reader paths have not had the same regression coverage. Please report findings in an Issue.
- Today's spend is a public-price estimate, not a bill, and only persisted local DeepSeek-provider usage is counted.
- Balance and account data depend on DSH's signed-in DeepSeek official account (`ctx.remote.account`), and usage only counts local records whose provider name starts with `deepseek`. With only a non-official DeepSeek API package or a third-party provider, the plugin cannot read that provider's balance and does not count its usage. If a DeepSeek official account is also signed in, the plugin shows only that account's balance and `deepseek*` routed usage. A third-party package offering an OpenAI-compatible API is still outside DSH's official balance API.
- Cycle accounting is inferred from balance snapshots and cannot validate orders or refunds; see the blind spots above.
- English and Simplified Chinese UI strings are complete. Six further languages have partial translations with English fallback.

## Layout and checks

```text
DSH_Meter/
├── client.js          # browser: dual-ring UI, balance policy, cycle state, refresh
├── index.js           # host: incremental session-log aggregation and cost calculation
├── pricing.js         # official prices and peak windows
├── holidays.js        # dynamic holiday calendar: 2026/2027 baseline, online refresh, cache
├── cordis.patch.yml   # DSH bundle declaration
├── locale/            # English/Chinese plugin-list titles and descriptions
├── icon.svg           # original wallet icon
├── test/              # Node built-in tests
├── scripts/           # long-running memory/CPU stability monitor
├── .github/workflows/ # cross-platform tests and scheduled stability monitoring
└── package.json
```

With Node.js 24, from the repository root:

```powershell
npm run check   # syntax-check host and browser scripts
npm test        # pricing, holiday, host-route, client-lifecycle, and package-metadata tests
npm run monitor:stability -- --sessions 1000 --events 40 --duration 600 --interval 5 --warmup 2
```

The CI workflow runs checks, unit tests, and a short monitor smoke test on Ubuntu, Windows, and macOS for every push and pull request. The scheduled workflow runs the 10-minute resource monitor on Windows and macOS. Automated tests cover pure functions, packaging, holiday refresh/fallback/cache, Host-route caching/timeouts, client network-interruption recovery, account switching, visibility/focus wake paths, and client timeouts; host rendering still needs a visual check in DSH.

## License

[MIT](LICENSE) © 2026 Qian-CH. Code, icon, and documentation are provided under the MIT license.
