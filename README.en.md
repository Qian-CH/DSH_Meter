# dsh-meter

<p align="center"><img src="icon.svg" width="76" height="76" alt="dsh-meter icon"></p>

<p align="center">Account balance, subscription limits, and today's usage in the DeepSeek Harness sidebar.</p>

<p align="center"><img src="assets/screenshots/deepseek-expanded.png" alt="dsh-meter DeepSeek mode expanded view" width="760"></p>

<p align="center">English · <a href="README.md">简体中文</a></p>

**Current version `1.1.1`** · [1.1.1 release notes in Chinese](docs/releases/v1.1.1.md) · [Setup guide in Chinese](使用说明.md)

1.1.1 lets you keep a meter in the sidebar when you switch models. For example, open OpenCode Go, select **Weekly**, then click the pin next to **Switch** to keep your remaining weekly quota in view.

## Version selection

Download a version from [GitHub Releases](https://github.com/Qian-CH/DSH_Meter/releases).

| Version | Position | Main features |
|---|---|---|
| `v1.0.0+stable` | Initial release | DeepSeek official-account mode: balance, today's tokens and spend estimate, cycle limit, top-up detection and calibration, low-balance warning, 2026/2027 holidays |
| `v1.1.1` | Current version | Official DeepSeek usage sync, Qoder Credits, OpenCode Go quota and period selection, automatic provider detection and sidebar pinning |

Both versions use the same plugin ID `@local/dsh-meter`. Enable one at a time in DSH.

## Features

- **DeepSeek** shows your balance and today's input and output tokens. Open the details for today's spend, cycle limit, remaining percentage and sync status. Set the initial limit to your current balance or enter a custom amount. The meter detects top-ups automatically and lets you adjust the limit.
- **OpenCode Go** shows the remaining 5-hour, weekly and monthly quotas, plus today's local tokens and requests. Auto shows the period with the lowest percentage left. Click a period name or use the period buttons in the footer to choose one. The meter remembers your choice even after you unpin it.
- **Qoder** shows the remaining credits, totals and percentages for plans, add-ons and organizational pools on the signed-in Global or China CLI account.
- **The sidebar** follows the session provider by default. Click the sidebar logo to open the menu. Choose a meter to switch immediately, or click its pin to keep it in view. Click the blue pin to resume automatic switching. Choosing another meter manually clears the pin. Linking a custom provider still asks for confirmation.

## Data and network

- The host uses the current DSH session to fetch DSH-only daily CNY totals from the DeepSeek platform every five minutes. The platform web endpoints may change. Local estimates are a fallback. Local estimates include summary usage, observed auxiliary calls, and estimated search and fetch fees. Trash is opt-in. Auxiliary counts for today and yesterday are cached under the profile’s cache/dsh-meter directory.
- Import a DeepSeek CNY export ZIP or select both original cost and amount CSVs to view a separate daily snapshot. The file is parsed locally and the snapshot stays in memory only. Refreshing live data does not update the snapshot.
- OpenCode Go mode reads the DSH credential `OPENCODE_GO_API_KEY` and calls the OpenCode Go usage API only while that mode is active with a configured key.
- Qoder mode reads Credits for the CLI account signed in to the selected region.
- Holiday data comes from the [holiday-cn](https://github.com/NateScarlet/holiday-cn) JSON through GitHub raw / jsDelivr, with a cache at `~/.dsh/cache/dsh-meter-holidays.json` (or `cache/` inside the profile when `DSH_PROFILE_DIR` is set).
- The plugin has no telemetry and sends no conversation content. Browser `localStorage` holds cycle records, provider mappings, the pinned meter and the Go period preference.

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
