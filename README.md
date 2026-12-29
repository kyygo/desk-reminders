# DeskReminders · 桌面提醒事项

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Release](https://img.shields.io/github/v/release/kyygo/desk-reminders)](https://github.com/kyygo/desk-reminders/releases)

一款参考 **macOS 提醒事项（Reminders）与桌面小组件** 打造的轻量 Windows 桌面待办工具，基于 **Tauri 2 + React + Tailwind CSS** 构建。

## 核心特性

- **双模式一键切换**：平时作为紧凑磨砂桌面小组件常驻，点击左上角绿色圆点或右上角展开按钮可平滑切换为 macOS 经典双栏视图。
- **窗口层级 & 透明度**：支持一键在「贴附桌面底层 / 普通窗口 / 置顶悬浮」间切换，并支持 `38%–100%` 实时透明度调节与浅色 / 深色 / 自动主题。
- **全局快捷键速记**：在任意软件中按 `Alt + Q`（可在设置中切换预设快捷键）呼出 Spotlight 风格速记浮窗，敲完回车即刻保存并同步到主窗口。
- **清单与智能视图**：内置「今天 / 日历（按日期）/ 计划 / 全部 / 旗标 / 已完成」智能视图，支持在迷你月历中点选任意日期查看和添加待办，支持自定义清单图标与 Apple 色系、横向胶囊自由拖拽排序与滚轮滚动、任务拖拽排序与跨清单拖拽分类、柔和勾选撤销提示。
- **到期提醒通知**：为任务设置具体日期与时间后，到期自动弹出 Windows 原生系统通知并播放轻柔提示音。
- **系统托盘 & 纯本地存储**：关闭窗口默认隐藏到系统托盘持续守护；所有数据以标准 JSON 保存于本地并自带滚动备份防丢失。

## 直接下载使用

前往 [Releases 页面](https://github.com/kyygo/desk-reminders/releases) 下载最新的 Windows 便携版 `.exe`（单文件约 10MB，双击即可直接运行，无需安装环境）或安装程序。

## 本地开发与构建

前置环境：Node.js 20+、Rust Stable、Windows WebView2 运行时。

```powershell
# 安装依赖
npm install

# 开发模式运行
npm run tauri dev

# 构建独立绿色版 Release .exe
npx tauri build --no-bundle

# 构建完整 Windows 安装包（NSIS / MSI）
npx tauri build
```

## 自动发布新版本

仓库已配置 GitHub Actions 工作流（`.github/workflows/release.yml`）。推送新的语义化版本标签后，云端会自动构建 Windows 便携版与安装包并发布到 GitHub Releases：

```powershell
git tag v0.2.0
git push origin v0.2.0
```

## 开源协议

本项目基于 [MIT License](./LICENSE) 开源。
