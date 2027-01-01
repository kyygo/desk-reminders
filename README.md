# DeskReminders · 桌面提醒事项

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Release](https://img.shields.io/github/v/release/kyygo/desk-reminders)](https://github.com/kyygo/desk-reminders/releases/latest)

DeskReminders 是一款 Windows 桌面待办工具。按 `Alt + Q` 随手记下安排，把常用清单放在桌面上，需要整理时再展开双栏视图。中文日期识别和待办存储都在本机完成。

**[下载 Windows x64 版](https://github.com/kyygo/desk-reminders/releases/latest)** · [v0.3.1 更新日志](./CHANGELOG.md) · [开发与构建](#开发与构建)

## 安装与升级

在发布页的 **Assets** 中按需下载一个文件。运行应用需要 Windows WebView2 运行时。

| 文件名结尾 | 用途 |
| --- | --- |
| `-windows-x64-portable.exe` | 便携版，双击即可运行 |
| `_x64-setup.exe` | 使用 Windows 安装向导 |
| `_x64_en-US.msi` | 使用 Windows Installer 安装 |

**从旧版本升级时**，先从系统托盘选择「退出 DeskReminders」，再替换便携版或运行安装包。新版可以读取旧版数据。升级前可通过「设置 → 数据目录」复制一份 `reminders-data.json`。避免同时运行两个版本，旧版保存时可能丢失重复规则、子任务、专注日期和笔记关联。

## 用一句话添加待办

在任意应用里按 `Alt + Q`，输入安排，核对预览中的标题、日期、时间和清单，再按回车保存。按 `Esc` 关闭速记框。识别结果不符合预期时，可以手动改日期或点击「保留原文」。

![速记框将“一月五号聚餐”识别为标题“聚餐”和日期 2027 年 1 月 5 日](./docs/images/quick-add-zh.png)

下表假设你在 **2027 年 1 月 1 日** 添加任务。

| 输入 | 保存的标题 | 安排 |
| --- | --- | --- |
| `五号聚餐` | 聚餐 | 1 月 5 日 |
| `一月五号晚上七点半聚餐` | 聚餐 | 1 月 5 日 19:30 |
| `下个月五号交材料` | 交材料 | 2 月 5 日 |
| `每月十五号交租` | 交租 | 1 月 15 日开始，每月重复 |
| `明天下午3点开组会 #工作任务 !!` | 开组会 | 1 月 2 日 15:00，放入已有的「工作任务」清单，优先级为中 |
| `30分钟后取外卖` | 取外卖 | 从当前时间起 30 分钟后 |

- 单写「五号」取今天或之后最近的 5 日。写「一月五号」则固定月份。如果今天是 1 月 6 日，前者指 2 月 5 日，后者指次年 1 月 5 日。
- 支持「1月五日」「一月5号」等混写。月份缺少指定日期时，单写「三十一号」会跳到下一个有 31 日的月份。「二月三十号」会保留原文。
- 把时间放在句首，或用空格隔开后放在句末，如 `聚餐 五号`。只有日期、没有任务标题时保留原文。
- 默认快捷键被占用时，可在「设置 → 全局速记快捷键」查看或更换组合键。

## 桌面与任务管理

点击主窗口左上角的绿色圆点，在小组件和双栏视图之间切换。双栏视图支持搜索标题与备注、编辑清单、跨清单拖动任务，以及按日历日期查看和添加待办。

| 想做的事 | 操作 |
| --- | --- |
| 同时显示多个清单 | 选中清单或视图，点击「设置 → 将当前视图放到新小组件」。最多新增 12 个小组件 |
| 调整小组件 | 在小组件设置中选择「标准」「极简」或「日程」。日程按日期和时间排序。各窗口分别记忆位置、大小、透明度及层级 |
| 切换层级与外观 | 可选贴桌面、普通或置顶，透明度可调至 38%–100%。浅色、深色或跟随系统的主题在窗口间共享 |
| 安排今天的重点 | 双击任务，选择「设为今日专注」。最多同时置前 3 项，跨天自动取消，原截止日期不变 |
| 拆分任务 | 双击任务，在详情中添加子任务。收起后可以查看完成进度 |
| 设置重复 | 选择每天、工作日、每周或每月。完成后生成下一次，跳过已错过的日期。每月 31 日的任务遇到短月会落在月末，之后恢复到 31 日 |
| 查看完成记录 | 打开「设置 → 完成统计」，查看近 7 天趋势、清单分布和近 18 周热力图。只统计仍保留且有完成时间的任务 |

主窗口的红色按钮会把应用隐藏到托盘。独立小组件的红色按钮会移除该组件，清单和任务仍保留。下次启动会恢复之前未关闭的小组件。

### 到期提醒

同时设置日期和时间后，程序每 15 秒检查一次到期任务。Windows 通知发送成功后，主窗口的提醒卡片可直接完成任务，或选择 5、10、30 分钟后再次提醒。

仅设置日期的任务会出现在相应视图中，不会触发定时通知。应用在托盘中继续检查，完全退出后暂停。再次运行时只补发过去 24 小时内到期、尚未提醒的未完成任务。可在设置中点击「测试通知」检查系统通知。

## 与 Obsidian 笔记同步

在主窗口打开「设置 → Obsidian 笔记同步」，选择一篇 UTF-8 编码的 Markdown 笔记。应用读取勾选框和日期标记，例如以下两条任务。

```markdown
- [ ] 整理实验数据 📅 2027-01-05
- [x] 阅读论文 ✅ 2027-01-01
```

1. 在「新增」中选择要导入的任务和目标清单，点击「导入所选」。
2. 再次选择同一文件，打开「勾选差异」并选中要同步的行。
3. 选择「采用笔记」更新应用，或选择「写回笔记」更新原文件。核对方向后确认。

写回仅改动唯一匹配的勾选框，保留正文和日期。若预览后文件发生变化，应用会停止写入。应用不会自动扫描笔记库。系统不支持可写文件句柄时，可只读导入。笔记正文改动后，请在预览中检查重复项。

## 数据与恢复

应用将任务、清单和设置保存到 `%APPDATA%\com.deskreminders.app\reminders-data.json`。便携版也使用这个目录。各窗口的布局保存在本机 WebView 存储中。

- 每次保存前保留上一个有效版本。每天首次修改前还会保存一份快照，最多保留最近 14 份。没有修改的日子不生成快照。
- 主文件丢失或损坏时，应用先尝试上一个有效版本，再从新到旧查找每日快照。
- 在主窗口「设置 → 备份与恢复」中核对时间及任务数量，确认后替换当前清单和任务。当前设置保持不变，恢复操作也不会改动 Markdown 笔记。

## 开发与构建

项目使用 Tauri 2、Rust、React 19、TypeScript、Tailwind CSS 和 Vite。在 Windows 上准备 Node.js 24、Rust Stable、Visual Studio C++ 生成工具和 WebView2 运行时。

```powershell
npm ci
npm test
cargo test --locked --manifest-path src-tauri/Cargo.toml --lib
npm run tauri dev
```

| 命令 | 产物 |
| --- | --- |
| `npm run build` | TypeScript 检查及前端资源，输出到 `dist/` |
| `npm run tauri -- build --no-bundle` | 便携程序 `src-tauri/target/release/desk-reminders.exe` |
| `npm run tauri -- build` | 便携程序、NSIS 和 MSI 安装包 |

### 发布新版本

同步更新 npm、Cargo 和 Tauri 的版本号及锁文件，补充 [更新日志](./CHANGELOG.md)，通过测试后提交。以下命令从 `package.json` 读取版本号，只用于尚未发布的新版本。

```powershell
$version = (Get-Content -Raw package.json | ConvertFrom-Json).version
git tag -a "v$version" -m "DeskReminders v$version"
git push --atomic origin main "refs/tags/v$version"
```

推送 `v*` 标签会触发 [Windows 发布工作流](./.github/workflows/release.yml)。构建成功后，在 [Releases](https://github.com/kyygo/desk-reminders/releases) 核对便携版、NSIS 和 MSI 三项下载。

## 许可

[MIT License](./LICENSE)
