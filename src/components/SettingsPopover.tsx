import { useEffect, useState } from "react";
import {
  Bell, BookOpen, ChartNoAxesColumn, History, PanelsTopLeft, Rows2,
  FolderOpen,
  Keyboard,
  Layers,
  Monitor,
  MonitorDown,
  Moon,
  Pin,
  Power,
  Sun,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import * as api from "../lib/tauriApi";
import {
  SHORTCUT_PRESETS,
  type AppSettings, type WidgetLayout,
  type PinMode,
  type ThemeMode,
} from "../types/todo";

interface SettingsPopoverProps {
  open: boolean;
  onClose: () => void;
  settings: AppSettings;
  isDark: boolean;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onSwitchPinMode: (mode: PinMode) => void;
  onChangeShortcut: (shortcut: string) => void;
  onShowBanner: (msg: string) => void;
  onOpenPanel: (panel: "markdown" | "review" | "history") => void;
  onCreateWidget: () => void;
  onLayout: (value: WidgetLayout) => void;
  layout: WidgetLayout;
  extra: boolean;
}

export function SettingsPopover({
  open,
  onClose,
  settings,
  isDark,
  onUpdateSettings,
  onSwitchPinMode,
  onChangeShortcut,
  onShowBanner, onOpenPanel, onCreateWidget, layout, onLayout, extra,
}: SettingsPopoverProps) {
  const [autostart, setAutostartState] = useState(false);
  const [dataPath, setDataPath] = useState("");

  useEffect(() => {
    if (!open || !api.isTauriEnv()) return;
    api.getAutostart().then(setAutostartState).catch(() => {});
    api.getDataPath().then(setDataPath).catch(() => {});
  }, [open]);

  if (!open) return null;

  const handleToggleAutostart = async () => {
    if (!api.isTauriEnv()) return;
    try {
      const next = await api.setAutostart(!autostart);
      setAutostartState(next);
      onShowBanner(next ? "已开启开机自启" : "已关闭开机自启");
    } catch (e) {
      onShowBanner(String(e));
    }
  };

  const handleTestNotification = async () => {
    if (!api.isTauriEnv()) {
      onShowBanner("浏览器预览模式：请在桌面客户端测试 Windows 原生通知");
      return;
    }
    try {
      await api.sendTestNotification();
    } catch (e) {
      onShowBanner(String(e));
    }
  };

  const panelBg = isDark
    ? "bg-[#242428]/96 border-white/12 text-zinc-100"
    : "bg-white/96 border-black/10 text-zinc-800";
  const subtleBg = isDark ? "bg-white/6" : "bg-zinc-100/90";
  const mutedText = isDark ? "text-zinc-400" : "text-zinc-500";

  const themes: { id: ThemeMode; label: string; icon: React.ReactNode }[] = [
    { id: "light", label: "浅色", icon: <Sun size={12} /> },
    { id: "dark", label: "深色", icon: <Moon size={12} /> },
    { id: "system", label: "自动", icon: <Monitor size={12} /> },
  ];

  const pinModes: { id: PinMode; label: string; icon: React.ReactNode }[] = [
    { id: "desktop", label: "贴桌面", icon: <MonitorDown size={12} /> },
    { id: "normal", label: "普通", icon: <Layers size={12} /> },
    { id: "top", label: "置顶", icon: <Pin size={12} /> },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-end p-2.5 pt-11"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-[286px] max-h-[calc(100vh-56px)] overflow-y-auto rounded-2xl border shadow-2xl backdrop-blur-2xl p-3.5 space-y-3.5 animate-fade-up ${panelBg}`}
      >
        {/* Header */}
        <div className="flex items-center justify-between">
          <span className="text-[13px] font-semibold tracking-tight">
            {extra ? "小组件设置" : "桌面与待办设置"}
          </span>
          <button
            type="button"
            onClick={onClose}
            className={`w-6 h-6 rounded-full flex items-center justify-center cursor-pointer ${
              isDark ? "hover:bg-white/10" : "hover:bg-black/6"
            }`}
          >
            <X size={13} />
          </button>
        </div>

        <div className={"rounded-xl p-1 text-[12px] " + subtleBg}>
          {settings.viewMode === "widget" && <div className="px-2 py-1.5">
            <p className="flex gap-2 items-center mb-2"><Rows2 size={14} className="text-indigo-500"/>小组件布局</p>
            <div className="grid grid-cols-3 gap-1 text-[11.5px]">
              {([["standard","标准"],["minimal","极简"],["agenda","日程"]] as const).map(([key,label]) =>
                <button key={key} type="button" aria-pressed={layout === key} onClick={() => onLayout(key)}
                  className={"py-1.5 rounded-lg cursor-pointer " + (layout === key ? "bg-blue-500 text-white" : mutedText)}>
                  {label}
                </button>)}
            </div>
          </div>}
          {api.isTauriEnv() && <button type="button" onClick={onCreateWidget}
            className="w-full flex items-center gap-2 p-2 hover:bg-blue-500/10 cursor-pointer rounded-lg">
            <PanelsTopLeft size={14} className="text-blue-500"/>将当前视图放到新小组件
          </button>}
          {!extra && <>
            <button type="button" onClick={() => onOpenPanel("markdown")} className="w-full flex items-center gap-2 p-2 hover:bg-blue-500/10 cursor-pointer rounded-lg">
              <BookOpen size={14} className="text-violet-500"/>Obsidian 笔记同步
            </button>
            <button type="button" onClick={() => onOpenPanel("review")} className="w-full flex items-center gap-2 p-2 hover:bg-blue-500/10 cursor-pointer rounded-lg">
              <ChartNoAxesColumn size={14} className="text-emerald-500"/>完成统计
            </button>
            {api.isTauriEnv() && <button type="button" onClick={() => onOpenPanel("history")} className="w-full flex items-center gap-2 p-2 hover:bg-blue-500/10 cursor-pointer rounded-lg">
              <History size={14} className="text-orange-500"/>备份与恢复
            </button>}
          </>}
        </div>

        {/* Opacity Slider */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[12px]">
            <span className={mutedText}>窗口透明度</span>
            <span className="font-medium tabular-nums">
              {Math.round(settings.opacity * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0.38}
            max={1}
            step={0.02}
            value={settings.opacity}
            onChange={(e) =>
              onUpdateSettings({ opacity: parseFloat(e.target.value) })
            }
            className="w-full apple-slider"
            style={{
              background: `linear-gradient(to right, #007AFF 0%, #007AFF ${
                ((settings.opacity - 0.38) / 0.62) * 100
              }%, ${isDark ? "rgba(255,255,255,0.16)" : "rgba(0,0,0,0.12)"} ${
                ((settings.opacity - 0.38) / 0.62) * 100
              }%, ${isDark ? "rgba(255,255,255,0.16)" : "rgba(0,0,0,0.12)"} 100%)`,
            }}
          />
        </div>

        {/* Theme */}
        <div hidden={extra} className="space-y-1.5">
          <span className={`text-[12px] block ${mutedText}`}>主题风格</span>
          <div className={`grid grid-cols-3 gap-1 p-1 rounded-xl ${subtleBg}`}>
            {themes.map((item) => {
              const active = settings.theme === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onUpdateSettings({ theme: item.id })}
                  className={`flex items-center justify-center gap-1 py-1.5 rounded-lg text-[11.5px] font-medium transition-all cursor-pointer ${
                    active
                      ? isDark
                        ? "bg-white/16 text-white shadow-sm"
                        : "bg-white text-zinc-900 shadow-sm"
                      : mutedText
                  }`}
                >
                  {item.icon}
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Window Z-Order */}
        <div className="space-y-1.5">
          <span className={`text-[12px] block ${mutedText}`}>桌面层级</span>
          <div className={`grid grid-cols-3 gap-1 p-1 rounded-xl ${subtleBg}`}>
            {pinModes.map((item) => {
              const active = settings.pinMode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSwitchPinMode(item.id)}
                  className={`flex items-center justify-center gap-1 py-1.5 rounded-lg text-[11.5px] font-medium transition-all cursor-pointer ${
                    active
                      ? isDark
                        ? "bg-white/16 text-white shadow-sm"
                        : "bg-white text-zinc-900 shadow-sm"
                      : mutedText
                  }`}
                >
                  {item.icon}
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        {!extra && <>
        {/* Global Shortcut */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[12px]">
            <span className={`flex items-center gap-1 ${mutedText}`}>
              <Keyboard size={12} /> 全局速记快捷键
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {SHORTCUT_PRESETS.map((preset) => {
              const active = settings.globalShortcut === preset.value;
              return (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() => onChangeShortcut(preset.value)}
                  className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border transition-all cursor-pointer ${
                    active
                      ? "bg-[#007AFF] text-white border-[#007AFF]"
                      : isDark
                      ? "border-white/10 bg-white/4 text-zinc-300 hover:bg-white/10"
                      : "border-black/8 bg-zinc-50 text-zinc-700 hover:bg-zinc-100"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Toggles */}
        <div className={`rounded-xl p-2 space-y-1.5 ${subtleBg}`}>
          <button
            type="button"
            onClick={() =>
              onUpdateSettings({ soundEnabled: !settings.soundEnabled })
            }
            className="w-full flex items-center justify-between px-1.5 py-1 text-[12px] cursor-pointer"
          >
            <span className="flex items-center gap-2">
              {settings.soundEnabled ? (
                <Volume2 size={13} className="text-[#007AFF]" />
              ) : (
                <VolumeX size={13} className={mutedText} />
              )}
              完成与提醒提示音
            </span>
            <span
              className={`w-8 h-4.5 rounded-full p-0.5 transition-colors flex items-center ${
                settings.soundEnabled
                  ? "bg-[#34C759] justify-end"
                  : isDark
                  ? "bg-white/20 justify-start"
                  : "bg-black/20 justify-start"
              }`}
            >
              <span className="w-3.5 h-3.5 rounded-full bg-white shadow-sm" />
            </span>
          </button>

          <button
            type="button"
            onClick={handleToggleAutostart}
            className="w-full flex items-center justify-between px-1.5 py-1 text-[12px] cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Power
                size={13}
                className={autostart ? "text-[#34C759]" : mutedText}
              />
              开机自动启动
            </span>
            <span
              className={`w-8 h-4.5 rounded-full p-0.5 transition-colors flex items-center ${
                autostart
                  ? "bg-[#34C759] justify-end"
                  : isDark
                  ? "bg-white/20 justify-start"
                  : "bg-black/20 justify-start"
              }`}
            >
              <span className="w-3.5 h-3.5 rounded-full bg-white shadow-sm" />
            </span>
          </button>
        </div>

        {/* Actions */}
        <div className="grid grid-cols-2 gap-1.5 pt-0.5">
          <button
            type="button"
            onClick={handleTestNotification}
            className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-xl text-[11.5px] font-medium transition-colors cursor-pointer ${
              isDark
                ? "bg-white/8 hover:bg-white/14 text-zinc-200"
                : "bg-zinc-100 hover:bg-zinc-200/80 text-zinc-700"
            }`}
          >
            <Bell size={12} className="text-[#FF9500]" />
            测试通知
          </button>
          <button
            type="button"
            onClick={() => api.openDataFolder().catch(() => {})}
            className={`flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-xl text-[11.5px] font-medium transition-colors cursor-pointer ${
              isDark
                ? "bg-white/8 hover:bg-white/14 text-zinc-200"
                : "bg-zinc-100 hover:bg-zinc-200/80 text-zinc-700"
            }`}
          >
            <FolderOpen size={12} className="text-[#007AFF]" />
            数据目录
          </button>
        </div>

        {dataPath && (
          <p className={`text-[10px] leading-relaxed break-all ${mutedText}`}>
            本地数据：{dataPath}
          </p>
        )}
        </>}
      </div>
    </div>
  );
}
