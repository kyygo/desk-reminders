import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  availableMonitors,
  getAllWindows,
  getCurrentWindow,
  PhysicalPosition,
  PhysicalSize,
  type Window as DesktopWindow,
} from "@tauri-apps/api/window";
import { isTauriEnv } from "../lib/tauriApi";
import type { ActiveSelection, PinMode, StoreData, ViewMode, WidgetLayout } from "../types/todo";
import { clamp, fitBounds, logicalBounds, placeWidget, type Bounds, type Rect } from "../lib/windowGeometry";

const current = isTauriEnv() ? getCurrentWindow() : null;
const slots = Array.from({ length: 12 }, (_, index) => "widget-" + (index + 1));
const isWidgetWindow = !!current && slots.includes(current.label);
const prefix = "desk-reminders.windows.v1.";
const today: ActiveSelection = { type: "smart", id: "today" };

interface DesktopOptions {
  snap: boolean;
  locked: boolean;
  layout: WidgetLayout;
}

function forgetWidget(label: string) {
  localStorage.removeItem(prefix + label);
  for (const property of ["layout", "appearance", "countdown"]) {
    localStorage.removeItem("desk-reminders." + property + "." + label);
  }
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
    ["today", "calendar", "scheduled", "subscriptions", "ledger", "all", "flagged", "completed"].includes(value.id);
}

// Query actual windows, not saved profiles. Hidden, minimized and stale
// windows must not capture the edges of the one being moved.
async function visiblePeers(windows: DesktopWindow[]): Promise<Rect[]> {
  const peers = windows.filter(win => win.label !== current?.label &&
    (win.label === "main" || slots.includes(win.label)));
  const areas = await Promise.all(peers.map(async win => {
    try {
      const [visible, minimized, position, size] = await Promise.all([
        win.isVisible(), win.isMinimized(), win.outerPosition(), win.outerSize(),
      ]);
      if (visible && !minimized) {
        return { x: position.x, y: position.y, width: size.width, height: size.height };
      }
    } catch {
      // A widget may close between enumeration and measurement.
    }
    return null;
  }));
  return areas.filter((area): area is Rect => area !== null);
}

async function measure(win: DesktopWindow) {
  const [position, size, scale] = await Promise.all([win.outerPosition(), win.innerSize(), win.scaleFactor()]);
  return { x: position.x, y: position.y, width: size.width / scale, height: size.height / scale, scale };
}

function useWindowBounds(mode: ViewMode | undefined, options: DesktopOptions, showBanner: (msg: string) => void) {
  const { snap, locked } = options;
  useEffect(() => {
    if (!current || !mode) return;
    let disposed = false;
    void Promise.all([current.setResizable(!locked), current.setMaximizable(!locked)])
      .catch(() => { if (!disposed) showBanner("无法更新窗口锁定状态"); });
    return () => { disposed = true; };
  }, [mode, locked, showBanner]);

  const allowSnap = useRef(snap);
  allowSnap.current = snap;
  useEffect(() => {
    if (!current || !mode) return;
    const win = current;
    const key = isWidgetWindow ? win.label : "main-" + mode;
    let disposed = false;
    let timer: number | undefined;
    let generation = 0;
    let moved = false;
    let applied: Rect | null = null;

    const syncBounds = async (restore: boolean) => {
      const run = ++generation;
      const align = moved && !restore && !locked && allowSnap.current;
      moved = false;
      const [minimized, maximized, monitors, actual, neighbors] = await Promise.all([
        win.isMinimized(), win.isMaximized(), availableMonitors(), measure(win),
        align ? getAllWindows().then(visiblePeers).catch(() => []) : [],
      ]);
      if (disposed || run !== generation || minimized || maximized || !monitors.length) return;
      const profile = readProfile(key);
      // A native close may have already removed this slot during the async measurements.
      if (isWidgetWindow && !profile) return;
      const saved = (restore || locked) && profile?.bounds;
      const bounds = saved && [saved.x, saved.y, saved.width, saved.height].every(Number.isFinite)
        ? saved : actual;
      const target = fitBounds(bounds, monitors, mode, align, neighbors);
      applied = target;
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
      saveProfile(key, { bounds: logicalBounds(target) });
    };
    const onError = (error: unknown) => console.warn("无法同步窗口位置", error);
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void syncBounds(false).catch(onError), 180);
    };
    const listeners = [
      win.onMoved(({ payload }) => {
        // Ignore our own corrective positioning; snapping it again can
        // oscillate between adjacent edges when several widgets are nearby.
        if (applied && payload.x === applied.x && payload.y === applied.y) return;
        applied = null;
        moved = true;
        generation++;
        schedule();
      }),
      win.onResized(schedule), win.onScaleChanged(schedule),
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
  }, [mode, locked, showBanner]);
}

export function useDesktopWindows(
  store: StoreData | null,
  selection: ActiveSelection,
  selectedDate: string,
  setSelectedDate: (date: string) => void,
  setSelection: (sel: ActiveSelection) => void,
  showBanner: (msg: string) => void,
  options: DesktopOptions,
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
    const label = current.label;
    // Explicit close (including Alt+F4) forgets a widget. App exit does not.
    const listener = current.onCloseRequested(() => {
      try {
        forgetWidget(label);
      } catch (error) {
        console.warn("无法移除小组件记录", error);
      }
    }).catch((error) => console.warn("无法监听小组件关闭事件", error));
    return () => { void listener.then((stop) => { if (stop) stop(); }); };
  }, []);

  useWindowBounds(store ? (isWidgetWindow ? "widget" : store.settings.viewMode) : undefined, options, showBanner);

  const createWidget = async (layout: WidgetLayout = options.layout) => {
    if (!current || !store) return showBanner("请在桌面客户端新建小组件");
    let reserved: string | undefined;
    try {
      const windows = await getAllWindows().catch(() => []);
      const label = slots.find(slot => !readProfile(slot) && !windows.some(w => w.label === slot));
      if (!label) return showBanner("最多可同时打开 " + slots.length + " 个独立小组件");
      if (!saveProfile(label, {
        selection, selectedDate,
        opacity: isWidgetWindow ? widgetOpacity : store.settings.opacity,
        pinMode: isWidgetWindow ? widgetPin : store.settings.pinMode,
      })) return showBanner("无法写入小组件配置");
      reserved = label;
      localStorage.setItem("desk-reminders.layout." + label, layout);
      const [source, displays, peers] = await Promise.all([
        measure(current), availableMonitors(), visiblePeers(windows),
      ]);
      const size = !isWidgetWindow && store.settings.viewMode === "full"
        ? store.settings.widgetBounds : source;
      if (displays.length) {
        const bounds = placeWidget(source, { width: size.width, height: size.height },
          displays, peers, slots.indexOf(label) + 1);
        if (!saveProfile(label, { bounds })) throw new Error("无法写入小组件位置");
      }
      await invoke("open_widget", { label });
    } catch (err) {
      if (reserved) forgetWidget(reserved);
      showBanner("无法创建小组件");
      console.error(err);
    }
  };

  return {
    isWidgetWindow,
    createWidget: (layout?: WidgetLayout) => { void createWidget(layout); },
    closeWidget: () => {
      if (current && isWidgetWindow) void current.close().catch(() => showBanner("无法关闭小组件"));
    },
    widgetOpacity,
    setWidgetOpacity: (v: number) => setOpacity(clamp(v, 0.38, 1)),
    widgetPin,
    setWidgetPin: (mode: PinMode) => setPin(mode),
  };
}
