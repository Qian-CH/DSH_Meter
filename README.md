# dsh-meter

<p align="center"><img src="icon.svg" width="76" height="76" alt="dsh-meter 图标"></p>

<p align="center">在 DeepSeek Harness 侧栏显示账户余额、订阅额度与今日用量。</p>

<p align="center"><img src="assets/screenshots/deepseek-expanded.png" alt="dsh-meter DeepSeek 模式展开界面" width="760"></p>

<p align="center"><a href="README.en.md">English</a> · 简体中文</p>

**当前版本 `1.1.1`** · [1.1.1 更新说明](docs/releases/v1.1.1.md) · [安装与使用](使用说明.md)

1.1.1 可以把常看的统计模式固定在侧栏。比如，在 OpenCode Go 详情里选「每周」，再点「切换」旁的图钉。切到其他模型后，侧栏仍会显示本周剩余额度。

## 版本选择

从 [GitHub Releases](https://github.com/Qian-CH/DSH_Meter/releases) 下载需要的版本。

| 版本 | 定位 | 主要功能 |
|---|---|---|
| `v1.0.0+stable` | 初始版本 | DeepSeek 官方账户模式：余额、今日 Token 与费用估算、周期上限、充值识别与校准、低余额提醒、2026/2027 节假日 |
| `v1.1.1` | 当前版本 | DeepSeek 官方用量同步、Qoder Credits、OpenCode Go 订阅额度与周期选择、服务商自动识别、侧栏固定 |

两个版本使用同一插件 ID `@local/dsh-meter`，请在 DSH 中只启用一个版本。

## 功能

- **DeepSeek** 在侧栏显示余额和今日输入、输出 Token。点开详情可查看今日消费、周期上限、剩余比例和同步状态。首次使用时可将当前余额设为初始额度，也可以手动填写。之后插件会自动识别充值，支持手动校准。
- **OpenCode Go** 显示 5 小时、每周和每月的剩余额度，以及本机今日 Token 和请求数。侧栏默认显示剩余比例最低的周期，也可以[指定一个周期](使用说明.md#opencode-go)。
- **Qoder** 显示国际版或中国版 CLI 登录账户的套餐、加购包和组织共享 Credits 的剩余量、总额和百分比。
- **侧栏** 默认跟随会话的模型服务商。点击侧栏图标打开「统计模式」，点名称立即切换，点图钉固定模式。点蓝色图钉恢复自动切换。自定义服务商也可以[手动关联](使用说明.md#服务商识别与关联)。

## 数据与网络

- DeepSeek 余额由 DSH 提供。今日用量通过 DSH 账号服务每 5 分钟从平台自动同步，仅统计 DSH 标识的用量。平台接口变化或网络异常时回退到本机估算，包含压缩摘要、可观测的辅助调用和搜索、抓取工具费。可选计入回收站。辅助用量在配置目录的 cache/dsh-meter 下保留今天和昨天的计数。
- 对账时可导入平台原始 ZIP，或同时选择 cost 和 amount 两份 CSV。账单快照只保留在本机内存中，与实时用量分开显示。详见[手动核对历史账单](使用说明.md#手动核对历史账单)。
- OpenCode Go 模式读取 DSH 凭据 `OPENCODE_GO_API_KEY`，仅进入该模式且有密钥时请求 OpenCode Go 用量接口。
- Qoder 模式读取本机对应地区 Qoder CLI 登录账户的 Credits。
- 节假日数据从 [holiday-cn](https://github.com/NateScarlet/holiday-cn) 的 GitHub raw / jsDelivr JSON 获取，缓存写入 `~/.dsh/cache/dsh-meter-holidays.json`；存在 `DSH_PROFILE_DIR` 时写入该 profile 的 `cache/` 目录。
- 插件不使用遥测，不发送对话内容。余额周期、服务商关联、固定模式和 Go 周期选择保存在浏览器 `localStorage`。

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
