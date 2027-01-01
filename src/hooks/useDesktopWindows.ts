import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  availableMonitors,
  getCurrentWindow,
  PhysicalPosition,
  PhysicalSize,
  type Monitor,
  type Window as DesktopWindow,
} from "@tauri-apps/api/window";
import { isTauriEnv } from "../lib/tauriApi";
import type { ActiveSelection, PinMode, StoreData, ViewMode } from "../types/todo";

const current = isTauriEnv() ? getCurrentWindow() : null;
const slots = Array.from({ length: 12 }, (_, index) => "widget-" + (index + 1));
const isWidgetWindow = !!current && slots.includes(current.label);
const prefix = "desk-reminders.windows.v1.";
const today: ActiveSelection = { type: "smart", id: "today" };

// Native positions use physical pixels, while the saved size uses logical pixels
// so a widget moved to a display with different DPI retains its apparent size.
interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Profile {
  bounds?: Bounds;
  selection?: ActiveSelection;
  selectedDate?: string;
  opacity?: number;
  pinMode?: PinMode;
}

function readProfile(key: string): Profile | null {
  try {
    const raw = localStorage.getItem(prefix + key);
    const value = raw && JSON.parse(raw);
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

function saveProfile(key: string, patch: Profile): boolean {
  try {
    localStorage.setItem(prefix + key, JSON.stringify({ ...readProfile(key), ...patch }));
    return true;
  } catch {
    return false;
  }
}

function validSelection(value: ActiveSelection | undefined, store: StoreData) {
  if (value?.type === "list") return store.lists.some((list) => list.id === value.id);
  return value?.type === "smart" &&
    ["today", "calendar", "scheduled", "all", "flagged", "completed"].includes(value.id);
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function fitBounds(bounds: Bounds, monitors: Monitor[], mode: ViewMode) {
  // A title bar can straddle an edge during a drag. Prefer the display holding
  // the largest portion of the window, falling back to primary after unplugging.
  let monitor = monitors.find(({ position }) => position.x === 0 && position.y === 0) ?? monitors[0];
  let bestArea = 0;
  for (const candidate of monitors) {
    const { position, size, scaleFactor } = candidate;
    const right = Math.min(bounds.x + bounds.width * scaleFactor, position.x + size.width);
    const bottom = Math.min(bounds.y + bounds.height * scaleFactor, position.y + size.height);
    const area = Math.max(0, right - Math.max(bounds.x, position.x)) *
      Math.max(0, bottom - Math.max(bounds.y, position.y));
    if (area > bestArea) {
      bestArea = area;
      monitor = candidate;
    }
  }
  const { position, size } = monitor.workArea;
  const scale = monitor.scaleFactor;
  const width = clamp(Math.round(bounds.width * scale), Math.ceil((mode === "full" ? 660 : 300) * scale), size.width);
  const height = clamp(Math.round(bounds.height * scale), Math.ceil((mode === "full" ? 440 : 360) * scale), size.height);
  const x = clamp(Math.round(bounds.x), position.x, position.x + size.width - width);
  const y = clamp(Math.round(bounds.y), position.y, position.y + size.height - height);
  return { x, y, width, height, scale };
}

async function measure(win: DesktopWindow) {
  const [position, size, scale] = await Promise.all([win.outerPosition(), win.innerSize(), win.scaleFactor()]);
  return { x: position.x, y: position.y, width: size.width / scale, height: size.height / scale, scale };
}

function useWindowBounds(mode: ViewMode | undefined, showBanner: (msg: string) => void) {
  useEffect(() => {
    if (!current || !mode) return;
    const win = current;
    const key = isWidgetWindow ? win.label : "main-" + mode;
    let disposed = false;
    let timer: number | undefined;
    let generation = 0;

    const syncBounds = async (restore: boolean) => {
      const run = ++generation;
      const [minimized, maximized, monitors, actual] = await Promise.all([
        win.isMinimized(), win.isMaximized(), availableMonitors(), measure(win),
      ]);
      if (disposed || run !== generation || minimized || maximized || !monitors.length) return;
      const profile = readProfile(key);
      // A native close may have already removed this slot during the async measurements.
      if (isWidgetWindow && !profile) return;
      const saved = restore && profile?.bounds;
      const bounds = saved && [saved.x, saved.y, saved.width, saved.height].every(Number.isFinite)
        ? saved : actual;
      const target = fitBounds(bounds, monitors, mode);
      if (target.x !== actual.x || target.y !== actual.y) {
        await win.setPosition(new PhysicalPosition(target.x, target.y));
      }
      if (disposed || run !== generation) return;
      if (actual.scale !== target.scale ||
          Math.round(actual.width * actual.scale) !== target.width ||
          Math.round(actual.height * actual.scale) !== target.height) {
        await win.setSize(new PhysicalSize(target.width, target.height));
      }
      if (disposed || run !== generation || (isWidgetWindow && !readProfile(key))) return;
      saveProfile(key, { bounds: {
        x: target.x, y: target.y, width: target.width / target.scale, height: target.height / target.scale,
      } });
    };
    const onError = (error: unknown) => console.warn("无法同步窗口位置", error);
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void syncBounds(false).catch(onError), 180);
    };
    const listeners = [
      win.onMoved(schedule), win.onResized(schedule), win.onScaleChanged(schedule),
      win.onFocusChanged(({ payload }) => { if (payload) schedule(); }),
    ];
    window.screen.orientation?.addEventListener("change", schedule);
    void syncBounds(true).catch(onError).finally(() => {
      if (isWidgetWindow && !disposed) {
        void win.show().catch(() => showBanner("无法显示小组件"));
      }
    });

    return () => {
      disposed = true;
      window.clearTimeout(timer);
      window.screen.orientation?.removeEventListener("change", schedule);
      for (const listener of listeners) void listener.then((stop) => stop()).catch(onError);
    };
  }, [mode, showBanner]);
}

export function useDesktopWindows(
  store: StoreData | null,
  selection: ActiveSelection,
  selectedDate: string,
  setSelectedDate: (date: string) => void,
  setSelection: (sel: ActiveSelection) => void,
  showBanner: (msg: string) => void,
) {
  const [initial] = useState(() => current && isWidgetWindow ? readProfile(current.label) : null);
  const [widgetOpacity, setOpacity] = useState(() =>
    typeof initial?.opacity === "number" ? clamp(initial.opacity, 0.38, 1) : 0.9
  );
  const [widgetPin, setPin] = useState<PinMode>(() =>
    initial?.pinMode === "desktop" || initial?.pinMode === "top" ? initial.pinMode : "normal"
  );
  const appliedPin = useRef<PinMode>("normal");
  const [initialized, setInitialized] = useState(false);
  const ready = !!store;

  useEffect(() => {
    if (!current || !store) return;
    if (!initialized) {
      setInitialized(true);
      if (isWidgetWindow) {
        if (initial?.selection?.id === "calendar" && initial.selectedDate) setSelectedDate(initial.selectedDate);
        setSelection(initial?.selection && validSelection(initial.selection, store) ? initial.selection : today);
      } else if (current.label === "main") {
        for (const label of slots.filter((slot) => readProfile(slot))) {
          void invoke("open_widget", { label }).catch(() => showBanner("部分小组件未能恢复"));
        }
      }
    } else if (isWidgetWindow && !validSelection(selection, store)) {
      setSelection(today);
    }
  }, [initial, initialized, selection, setSelection, setSelectedDate, showBanner, store]);

  useEffect(() => {
    if (!current || !isWidgetWindow || !initialized || !readProfile(current.label)) return;
    if (!saveProfile(current.label, { selection, selectedDate, opacity: widgetOpacity, pinMode: widgetPin })) {
      showBanner("无法保存小组件偏好");
    }
  }, [initialized, selection, selectedDate, widgetOpacity, widgetPin, showBanner]);

  useEffect(() => {
    if (!isWidgetWindow || !ready) return;
    let disposed = false;
    void invoke("set_widget_pin", { mode: widgetPin }).then(() => {
      if (!disposed) appliedPin.current = widgetPin;
    }).catch(() => {
      if (disposed) return;
      setPin(appliedPin.current);
      showBanner("无法设置小组件层级");
    });
    return () => { disposed = true; };
  }, [ready, widgetPin, showBanner]);

  useEffect(() => {
    if (!current || !isWidgetWindow) return;
    const key = prefix + current.label;
    // Explicit close (including Alt+F4) forgets a widget. App exit does not.
    const listener = current.onCloseRequested(() => {
      try {
        localStorage.removeItem(key);
        localStorage.removeItem("desk-reminders.layout." + current.label);
      } catch (error) {
        console.warn("无法移除小组件记录", error);
      }
    }).catch((error) => console.warn("无法监听小组件关闭事件", error));
    return () => { void listener.then((stop) => { if (stop) stop(); }); };
  }, []);

  useWindowBounds(store ? (isWidgetWindow ? "widget" : store.settings.viewMode) : undefined, showBanner);

  const createWidget = async () => {
    if (!current || !store) return showBanner("请在桌面客户端新建小组件");
    const label = slots.find((slot) => !readProfile(slot));
    if (!label) return showBanner("最多可同时打开 " + slots.length + " 个独立小组件");
    if (!saveProfile(label, {
      selection, selectedDate,
      opacity: isWidgetWindow ? widgetOpacity : store.settings.opacity,
      pinMode: isWidgetWindow ? widgetPin : store.settings.pinMode,
    })) return showBanner("无法写入小组件配置");
    try {
      const [source, displays] = await Promise.all([measure(current), availableMonitors()]);
      const offset = 32 * source.scale * (slots.indexOf(label) + 1);
      const size = !isWidgetWindow && store.settings.viewMode === "full"
        ? store.settings.widgetBounds : source;
      // Cascade toward free space even when the original widget hugs the bottom-right corner.
      const area = displays.find(({ position, size }) =>
        source.x >= position.x && source.x < position.x + size.width &&
        source.y >= position.y && source.y < position.y + size.height
      )?.workArea;
      const left = area && source.x + offset + size.width * source.scale > area.position.x + area.size.width;
      const up = area && source.y + offset + size.height * source.scale > area.position.y + area.size.height;
      saveProfile(label, { bounds: {
        x: source.x + (left ? -offset : offset), y: source.y + (up ? -offset : offset),
        width: size.width, height: size.height,
      } });
      await invoke("open_widget", { label });
    } catch (err) {
      localStorage.removeItem(prefix + label);
      showBanner("无法创建小组件");
      console.error(err);
    }
  };

  return {
    isWidgetWindow,
    createWidget: () => { void createWidget(); },
    closeWidget: () => {
      if (current && isWidgetWindow) void current.close().catch(() => showBanner("无法关闭小组件"));
    },
    widgetOpacity,
    setWidgetOpacity: (v: number) => setOpacity(clamp(v, 0.38, 1)),
    widgetPin,
    setWidgetPin: (mode: PinMode) => setPin(mode),
  };
}
