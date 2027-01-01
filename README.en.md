# dsh-meter

<p align="center"><img src="icon.svg" width="76" height="76" alt="dsh-meter icon"></p>

<p align="center">Account balance, subscription limits, and today's usage in the DeepSeek Harness sidebar.</p>

<p align="center"><img src="assets/screenshots/deepseek-expanded.png" alt="dsh-meter DeepSeek mode expanded view" width="760"></p>

<p align="center">English · <a href="README.md">简体中文</a></p>

Current version: `1.1.0-rc9` (release candidate). See [usage instructions](使用说明.md) for installation and mode setup.

## Version selection

GitHub Releases provides two versions:

| Version | Position | Main features |
|---|---|---|
| `v1.0.0+stable` | Initial stable release | DeepSeek official-account mode: balance, today's tokens and spend estimate, cycle limit, top-up detection and calibration, low-balance warning, 2026/2027 holidays |
| `v1.1.0-rc9` | Current pre-release | Adds pinned sidebar meter and an OpenCode Go window selector on top of official billing sync and automatic provider switching, Qoder Credits, subscription limits, local token stats and custom provider mapping |

Both versions use the same plugin ID `@local/dsh-meter`; load one at a time in DSH. Choose `v1.0.0+stable` for basic local estimates, or `v1.1.0-rc9` for automatic billing sync, Qoder or OpenCode Go.

## Features

- **DeepSeek mode**: account balance and today's input/output token rings in the sidebar; the details card shows balance, cycle limit and remaining ratio, today's spend estimate, today's tokens, and sync status. First use asks for an initial limit (current balance or manual value); top-ups are detected automatically and the limit can be calibrated manually.
- **OpenCode Go mode**: 5-hour, weekly, and monthly remaining limits plus local today's tokens and request count. The sidebar window can be Auto (the tightest window), 5 hours, Weekly, or Monthly. Quota queries use the `opencode-go` key saved in DSH Settings → Models under the credential reference `OPENCODE_GO_API_KEY`.
- **Qoder mode**: plan, add-on, and organization-shared Credits remaining, total, and percentage for the CLI account signed in to the selected region.
- **Mode switching**: the meter follows the session provider automatically without a prompt; a mode can still be chosen manually from the sidebar brand logo and applies immediately. Pin the current display to keep it fixed; click Pin again to resume automatic switching. Switching changes only the displayed data, not the model, subscription, or billing settings.

## Data and network

- The host uses the current DSH session to fetch DSH-only daily CNY totals from the DeepSeek platform every five minutes. The platform web endpoints may change. Local estimates are a fallback. Local estimates include summary usage, observed auxiliary calls, and estimated search and fetch fees. Trash is opt-in. Auxiliary counts for today and yesterday are cached under the profile’s cache/dsh-meter directory.
- Import a DeepSeek CNY export ZIP or select both original cost and amount CSVs to view a separate daily snapshot. The file is parsed locally and the snapshot stays in memory only. Refreshing live data does not update the snapshot.
- OpenCode Go mode reads the DSH credential `OPENCODE_GO_API_KEY` and calls the OpenCode Go usage API only while that mode is active with a configured key.
- Qoder mode reads Credits for the CLI account signed in to the selected region.
- Holiday data comes from the [holiday-cn](https://github.com/NateScarlet/holiday-cn) JSON through GitHub raw / jsDelivr, with a cache at `~/.dsh/cache/dsh-meter-holidays.json` (or `cache/` inside the profile when `DSH_PROFILE_DIR` is set).
- The plugin has no telemetry and sends no conversation content; cycle records live in browser `localStorage`.

## Install

Requires DSH Desktop `0.4.0-rc.1` (`engines.dsh: ^0.4.0-rc.1`); development and tests use Node.js 24.

Download and extract the chosen release, select its folder containing `package.json` from DSH's Plugins page, enable dsh-meter, and restart DSH. Keep the folder in place while installed.

For OpenCode Go subscription quota, save the `opencode-go` API key in DSH Settings → Models. Qoder requires the official CLI for your region, a signed-in account, and the SDK; commands are in the [usage instructions](使用说明.md).

## Development and checks

```powershell
npm run check
npm test
npm run monitor:stability -- --sessions 1000 --events 40 --duration 600 --interval 5 --warmup 2
```

`npm test` runs regression tests. CI runs checks, tests, and a short monitor on Ubuntu, Windows, and macOS, plus a weekly long-running memory/CPU monitor on Windows and macOS.

## License

[MIT](LICENSE) © 2026 Qian-CH. Icon notices are in [NOTICE.md](NOTICE.md).
