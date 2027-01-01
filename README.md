# dsh-meter

<p align="center"><img src="icon.svg" width="76" height="76" alt="dsh-meter 图标"></p>

<p align="center">在 DeepSeek Harness 侧栏显示账户余额、订阅额度与今日用量。</p>

<p align="center"><img src="assets/screenshots/deepseek-expanded.png" alt="dsh-meter DeepSeek 模式展开界面" width="760"></p>

<p align="center"><a href="README.en.md">English</a> · 简体中文</p>

当前版本：`1.1.0-rc9`（release candidate）。安装与模式配置见[使用说明](使用说明.md)。

## 版本选择

GitHub Releases 同时提供两个版本，按使用场景选择：

| 版本 | 定位 | 主要功能 |
|---|---|---|
| `v1.0.0+stable` | 初始稳定版 | DeepSeek 官方账户模式：余额、今日 Token 与费用估算、周期上限、充值识别与校准、低余额提醒、2026/2027 节假日 |
| `v1.1.0-rc9` | 当前预发布版 | 在官方账单同步和模型服务商自动切换的基础上，增加侧栏 Pin 固定显示、OpenCode Go 周期选择，支持 Qoder Credits、订阅额度与本机 Token 统计、自定义 provider 关联 |

两个版本使用同一插件 ID `@local/dsh-meter`，DSH 中只加载其中一个。仅需基础余额和本机估算时选 `v1.0.0+stable`；需要官方用量同步、Qoder 或 OpenCode Go 时选 `v1.1.0-rc9`。

## 功能

- **DeepSeek 模式**：侧栏显示账户余额与今日输入/输出 Token 双环；详情显示余额、周期上限与剩余比例、官方今日消费、今日 Token 和同步状态。首次使用可选择当前余额作为初始额度或手动填写，之后自动识别充值并支持手动校准。
- **OpenCode Go 模式**：显示 5 小时、每周、每月剩余额度，以及本机今日 Token 与请求数。侧栏周期可选“自动 / 5 小时 / 每周 / 每月”，默认“自动”显示最紧窗口。额度查询使用 DSH 设置 → 模型中保存的 `opencode-go` 密钥，凭据引用为 `OPENCODE_GO_API_KEY`。
- **Qoder 模式**：显示国际版或中国版 CLI 登录账户的套餐、加购包和组织共享 Credits 剩余量、总额与百分比。
- **模式切换**：会话服务商变化时自动切换显示模式，不再弹窗；也可点击侧栏品牌 Logo 手动选择模式（点选即切换）。点击 Pin 大头针可把当前显示固定住，再点一次恢复随模型切换。切换只改变显示内容，不改变模型、订阅或计费设置。

## 数据与网络

- DeepSeek 余额由 DSH 提供。今日用量通过 DSH 账号服务每 5 分钟从平台自动同步，仅统计 DSH 标识的用量。平台接口变化或网络异常时回退到本机估算，包含压缩摘要、可观测的辅助调用和搜索、抓取工具费。可选计入回收站。辅助用量在配置目录的 cache/dsh-meter 下保留今天和昨天的计数。
- 对账时可导入平台原始 ZIP 或同时选择 cost、amount 两份 CSV。账单快照仅在本机内存中显示，独立于实时估算。见 [使用说明](使用说明.md#deepseek-官方同步)。
- OpenCode Go 模式读取 DSH 凭据 `OPENCODE_GO_API_KEY`，仅进入该模式且有密钥时请求 OpenCode Go 用量接口。
- Qoder 模式读取本机对应地区 Qoder CLI 登录账户的 Credits。
- 节假日数据从 [holiday-cn](https://github.com/NateScarlet/holiday-cn) 的 GitHub raw / jsDelivr JSON 获取，缓存写入 `~/.dsh/cache/dsh-meter-holidays.json`；存在 `DSH_PROFILE_DIR` 时写入该 profile 的 `cache/` 目录。
- 插件不使用遥测，不发送对话内容；余额周期记录保存在浏览器 `localStorage`。

## 安装

要求 DSH Desktop `0.4.0-rc.1`（`engines.dsh: ^0.4.0-rc.1`），开发与测试使用 Node.js 24。

从 Releases 下载所选版本源码并解压，在 DSH 的插件页面选择包含 `package.json` 的目录，启用后重启 DSH。使用期间保留该目录。

OpenCode Go 的订阅额度需要在 DSH 设置 → 模型中为 `opencode-go` 保存 API 密钥。Qoder 需要安装对应地区的官方 CLI、登录账号并安装 SDK，命令见[使用说明](使用说明.md)。

## 开发与验证

```powershell
npm run check
npm test
npm run monitor:stability -- --sessions 1000 --events 40 --duration 600 --interval 5 --warmup 2
```

`npm test` 运行回归测试。CI 在 Ubuntu、Windows、macOS 上运行检查、测试与短时监测，并每周在 Windows、macOS 上运行长时内存/CPU 监测。

## 许可

[MIT](LICENSE) © 2026 Qian-CH。图标授权见 [NOTICE.md](NOTICE.md)。
