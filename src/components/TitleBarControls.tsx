import {
  CreditCard,
  Hourglass,
  LockKeyhole,
  Layers,
  Maximize2,
  Minimize2,
  MonitorDown,
  Pin,
  Plus,
  Settings,
  Wallet,
} from "lucide-react";
import * as api from "../lib/tauriApi";
import type { PinMode, ViewMode } from "../types/todo";

interface TitleBarControlsProps {
  viewMode: ViewMode;
  pinMode: PinMode;
  isDark: boolean;
  onToggleViewMode: () => void;
  onCyclePinMode: () => void;
  onOpenSettings: () => void;
  onQuickAdd: () => void;
  settingsOpen: boolean;
  locked: boolean;
  onUnlock: () => void;
  countdown: boolean;
  onCountdown: () => void;
  subscriptionsActive: boolean;
  subscriptionsDueSoon: number;
  onToggleSubscriptions: () => void;
  ledgerActive: boolean;
  onToggleLedger: () => void;
  onCloseWidget?: () => void;
  title?: string;
}

const PIN_META: Record<
  PinMode,
  { label: string; shortLabel: string; colorClass: string }
> = {
  desktop: {
    label: "贴附桌面底层（点击切换窗口层级）",
    shortLabel: "贴桌面",
    colorClass: "text-[#34C759]",
  },
  normal: {
    label: "普通窗口层级（点击切换置顶 / 贴桌面）",
    shortLabel: "普通",
    colorClass: "",
  },
  top: {
    label: "始终置顶悬浮（点击切换窗口层级）",
    shortLabel: "置顶",
    colorClass: "text-[#FF9500]",
  },
};

export function TitleBarControls({
  viewMode,
  pinMode,
  isDark,
  onToggleViewMode,
  onCyclePinMode,
  onOpenSettings,
  onQuickAdd,
  settingsOpen,
  title, onCloseWidget, locked, onUnlock, countdown, onCountdown,
  subscriptionsActive, subscriptionsDueSoon, onToggleSubscriptions,
  ledgerActive, onToggleLedger,
}: TitleBarControlsProps) {
  const pinMeta = PIN_META[pinMode];

  return (
    <div
      data-tauri-drag-region={locked ? undefined : ""}
      className={`widget-toolbar flex items-center justify-between px-3.5 h-10 shrink-0 select-none ${
        isDark ? "text-zinc-300" : "text-zinc-600"
      }`}
    >
      {/* Left: macOS Traffic Lights */}
      <div className="flex items-center gap-2 group shrink-0">
        <button
          type="button"
          onClick={onCloseWidget ?? (() => api.hideMainToTray().catch(() => {}))}
          title={onCloseWidget ? "关闭这个小组件" : "隐藏到系统托盘（右键托盘可退出）"}
          className="w-3 h-3 rounded-full bg-[#FF5F57] border border-black/10 flex items-center justify-center transition-transform active:scale-90 cursor-pointer"
        >
          <span className="text-[9px] font-bold leading-none text-[#7A0C06] opacity-0 group-hover:opacity-100 transition-opacity">
            ×
          </span>
        </button>
        <button
          type="button"
          onClick={() => api.minimizeMainWindow().catch(() => {})}
          title="最小化"
          className="w-3 h-3 rounded-full bg-[#FEBC2E] border border-black/10 flex items-center justify-center transition-transform active:scale-90 cursor-pointer"
        >
          <span className="text-[9px] font-bold leading-none text-[#805300] opacity-0 group-hover:opacity-100 transition-opacity">
            −
          </span>
        </button>
        <button
          type="button"
          hidden={!!onCloseWidget}
          onClick={onToggleViewMode}
          title={viewMode === "widget" ? "展开为完整双栏模式" : "折叠为桌面小组件"}
          className="w-3 h-3 rounded-full bg-[#28C840] border border-black/10 flex items-center justify-center transition-transform active:scale-90 cursor-pointer"
        >
          <span className="text-[8px] font-bold leading-none text-[#005B12] opacity-0 group-hover:opacity-100 transition-opacity">
            {viewMode === "widget" ? "+" : "−"}
          </span>
        </button>

        {locked && <button type="button" onClick={onUnlock} title="解除窗口锁定"
          className="cursor-pointer p-1 rounded-md hover:bg-zinc-500/15"><LockKeyhole size={13}/></button>}
        {title && (
          <span
            data-tauri-drag-region={locked ? undefined : ""}
            className={`ml-1.5 text-[12px] font-medium tracking-tight truncate max-w-[120px] ${
              isDark ? "text-zinc-400" : "text-zinc-500"
            }`}
          >
            {title}
          </span>
        )}
      </div>

      {/* Middle Draggable Spacer */}
      <div data-tauri-drag-region={locked ? undefined : ""} className="flex-1 h-full cursor-default" />

      {/* Right: Compact Action Controls */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onToggleLedger}
          title={ledgerActive ? "返回待办列表" : "打开收支记账"}
          aria-pressed={ledgerActive}
          className="size-6 rounded-lg grid place-items-center cursor-pointer hover:bg-zinc-500/15"
          style={
            ledgerActive
              ? { color: "#34C759", background: "rgba(52, 199, 89, 0.14)" }
              : undefined
          }
        >
          <Wallet size={14} strokeWidth={2} />
        </button>
        <button
          type="button"
          onClick={onToggleSubscriptions}
          title={subscriptionsActive ? "返回待办列表" : "打开订阅与续费雷达"}
          aria-pressed={subscriptionsActive}
          className="relative size-6 rounded-lg grid place-items-center cursor-pointer hover:bg-zinc-500/15"
          style={
            subscriptionsActive
              ? { color: "#AF52DE", background: "rgba(175, 82, 222, 0.14)" }
              : undefined
          }
        >
          <CreditCard size={14} strokeWidth={2} />
          {!subscriptionsActive && subscriptionsDueSoon > 0 && (
            <span className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-[#FF9500]" />
          )}
        </button>
        <button type="button" onClick={onCountdown}
          title={viewMode === "full" && api.isTauriEnv() ? "新建独立 DDL 倒计时" : countdown ? "返回待办列表" : "切换到 DDL 倒计时"}
          aria-pressed={countdown}
          className="size-6 rounded-lg grid place-items-center cursor-pointer hover:bg-zinc-500/15"
          style={countdown ? { color: "var(--accent)", background: "color-mix(in srgb, var(--accent) 12%, transparent)" } : undefined}>
          <Hourglass size={14} strokeWidth={2}/>
        </button>
        <button
          type="button"
          onClick={onQuickAdd}
          title="打开全局快速添加浮窗"
          className={`h-6 w-6 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
            isDark
              ? "hover:bg-white/10 text-zinc-300"
              : "hover:bg-black/6 text-zinc-600"
          }`}
        >
          <Plus size={14} strokeWidth={2.2} />
        </button>

        <button
          type="button"
          onClick={onCyclePinMode}
          title={pinMeta.label}
          className={`h-6 px-2 rounded-lg flex items-center gap-1 text-[11px] font-medium transition-colors cursor-pointer ${
            pinMode !== "normal"
              ? isDark
                ? "bg-white/10"
                : "bg-black/6"
              : isDark
              ? "hover:bg-white/10 text-zinc-400"
              : "hover:bg-black/6 text-zinc-500"
          } ${pinMeta.colorClass}`}
        >
          {pinMode === "desktop" && <MonitorDown size={12} />}
          {pinMode === "normal" && <Layers size={12} />}
          {pinMode === "top" && <Pin size={12} />}
          <span>{pinMeta.shortLabel}</span>
        </button>

        <button
          type="button"
          hidden={!!onCloseWidget}
          onClick={onToggleViewMode}
          title={viewMode === "widget" ? "展开为完整双栏视图" : "切换回桌面小组件"}
          className={`h-6 w-6 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
            isDark
              ? "hover:bg-white/10 text-zinc-300"
              : "hover:bg-black/6 text-zinc-600"
          }`}
        >
          {viewMode === "widget" ? (
            <Maximize2 size={13} />
          ) : (
            <Minimize2 size={13} />
          )}
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          title="外观、快捷键与通知设置"
          className={`h-6 w-6 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
            settingsOpen
              ? "bg-[#007AFF] text-white"
              : isDark
              ? "hover:bg-white/10 text-zinc-300"
              : "hover:bg-black/6 text-zinc-600"
          }`}
        >
          <Settings size={13} />
        </button>
      </div>
    </div>
  );
}
