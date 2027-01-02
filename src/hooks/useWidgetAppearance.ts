import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Effect, getCurrentWindow } from "@tauri-apps/api/window";
import { defaults, readAppearance, readLayout, type Appearance } from "../lib/appearance";
import { isTauriEnv, windowLabel } from "../lib/tauriApi";
import type { WidgetLayout } from "../types/todo";

export function useWidgetAppearance(active: boolean, showBanner: (msg: string) => void) {
  const label = windowLabel();
  const layoutKey = "desk-reminders.layout." + label;
  const appearanceKey = "desk-reminders.appearance." + label;
  const [layout, setLayout] = useState<WidgetLayout>(() => readLayout(localStorage.getItem(layoutKey)));
  const [appearance, setAppearance] = useState(() => readAppearance(localStorage.getItem(appearanceKey)));
  const latest = useRef(appearance);
  const [idle, setIdle] = useState(false);
  const lastList = useRef<WidgetLayout>("standard");
  const timer = useRef<number | undefined>(undefined);
  const update = useCallback((patch: Partial<Appearance>) => {
    const next = { ...latest.current, ...patch };
    try {
      localStorage.setItem(appearanceKey, JSON.stringify(next));
      latest.current = next;
      setAppearance(next);
    } catch { showBanner("无法保存外观，请清理本地空间后重试"); }
  }, [appearanceKey, showBanner]);

  const chooseLayout = (next: WidgetLayout) => {
    if (layout !== "countdown") lastList.current = layout;
    try {
      localStorage.setItem(layoutKey, next);
      setLayout(next);
    } catch { showBanner("无法保存布局，请清理本地空间后重试"); }
  };

  const glass = active && appearance.surface === "acrylic";
  // Native acrylic extends beyond CSS overflow. Clip just this window, and
  // remove the native region when returning to a regular transparent WebView.
  const radius = glass ? appearance.radius : 0;
  const previousRadius = useRef(0);
  useEffect(() => {
    if (!isTauriEnv() || previousRadius.current === radius) return;
    previousRadius.current = radius;
    let current = true;
    invoke("set_glass_radius", { radius }).catch(() => {
      if (current) showBanner("系统磨砂的圆角设置失败，请切回默认背景");
    });
    return () => { current = false; };
  }, [radius, showBanner]);

  const applied = useRef(false);
  useEffect(() => {
    if (!isTauriEnv() || (!glass && !applied.current)) return;
    const win = getCurrentWindow();
    applied.current = glass;
    let cancelled = false;
    const pending = glass ? win.setEffects({ effects: [Effect.Acrylic, Effect.Blur] }) : win.clearEffects();
    pending.catch(() => {
      if (!cancelled) showBanner(glass ? "系统磨砂不可用，已使用半透明背景" : "无法取消磨砂，请重新打开窗口");
    });
    return () => { cancelled = true; };
  }, [glass, showBanner]);

  const wake = useCallback(() => {
    window.clearTimeout(timer.current);
    setIdle(false);
  }, []);
  const schedule = useCallback((ms: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setIdle(true), ms);
  }, []);
  useEffect(() => {
    wake();
    if (active && !document.documentElement.matches(":hover")) schedule(3500);
    return () => window.clearTimeout(timer.current);
  }, [active, schedule, wake, layout]);

  const interactions = {
    onPointerEnter: wake,
    onPointerMove: wake,
    onPointerLeave: () => schedule(650),
    onKeyDown: wake,
    onBlur: () => {
      if (!document.documentElement.matches(":hover")) schedule(650);
    },
  };
  return {
    appearance, update, layout, chooseLayout, idle: active && idle, interactions,
    toggleCountdown: () => chooseLayout(layout === "countdown" ? lastList.current : "countdown"),
    reset: () => update(defaults),
  };
}
