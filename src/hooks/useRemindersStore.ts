import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  isDueTodayOrOverdue,
  getTodayISO,
} from "../lib/dateUtils";
import { playCompleteChime, playReminderBell } from "../lib/sound";
import * as api from "../lib/tauriApi";
import type {
  ActiveSelection,
  AppSettings,
  PinMode,
  ReminderList,
  ReminderTask,
  StoreData,
  ViewMode,
} from "../types/todo";

const FALLBACK_STORAGE_KEY = "desk-reminders-fallback-v1";

function createFallbackStore(): StoreData {
  const now = Date.now();
  const today = getTodayISO();
  return {
    lists: [
      { id: "inbox", name: "提醒事项", color: "#007AFF", icon: "list", createdAt: now },
      { id: "work", name: "工作任务", color: "#FF9500", icon: "briefcase", createdAt: now + 1 },
      { id: "life", name: "生活灵感", color: "#34C759", icon: "sparkles", createdAt: now + 2 },
    ],
    tasks: [
      {
        id: `task-${now}`,
        listId: "inbox",
        title: "按 Alt + Q 体验任意界面快速记录待办",
        notes: "随时呼出迷你速记框，输完回车立刻写入今天列表",
        completed: false,
        completedAt: null,
        dueDate: today,
        dueTime: null,
        flagged: true,
        priority: 2,
        order: 0,
        createdAt: now,
        notified: false,
      },
    ],
    settings: {
      viewMode: "widget",
      pinMode: "normal",
      theme: "light",
      opacity: 0.9,
      globalShortcut: "Alt+Q",
      soundEnabled: true,
      showCompleted: false,
      widgetBounds: { width: 368, height: 540 },
      fullBounds: { width: 860, height: 590 },
      pillOrder: [],
    },
  };
}

export interface UndoToastState {
  taskId: string;
  title: string;
}

export function useRemindersStore() {
  const [store, setStore] = useState<StoreData | null>(null);
  const [selection, setSelection] = useState<ActiveSelection>({
    type: "smart",
    id: "today",
  });
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayISO());
  const [searchQuery, setSearchQuery] = useState("");
  const [pendingCompleteIds, setPendingCompleteIds] = useState<Set<string>>(
    () => new Set()
  );
  const [undoToast, setUndoToast] = useState<UndoToastState | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : false
  );

  const completeTimersRef = useRef<Map<string, number>>(new Map());
  const toastTimerRef = useRef<number | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const storeRef = useRef<StoreData | null>(null);
  const hydratedFromBackendRef = useRef<boolean>(false);
  storeRef.current = store;

  const showBanner = useCallback((msg: string) => {
    setStatusBanner(msg);
    if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = window.setTimeout(() => setStatusBanner(null), 2600);
  }, []);

  // Listen to OS dark mode changes
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  // Initial load + Tauri backend event listeners
  useEffect(() => {
    let mounted = true;
    let unlistenStore: (() => void) | null = null;
    let unlistenReminder: (() => void) | null = null;

    async function init() {
      if (api.isTauriEnv()) {
        // Retry loading from Rust backend so transient startup timing never overwrites real user data
        for (let attempt = 0; attempt < 12; attempt += 1) {
          try {
            const data = await api.loadStore();
            if (mounted) {
              hydratedFromBackendRef.current = true;
              setStore(data);
            }
            break;
          } catch (err) {
            console.warn(`loadStore attempt ${attempt + 1} failed:`, err);
            await new Promise((r) => window.setTimeout(r, 100));
          }
        }
        unlistenStore = await api.onStoreUpdated((updated) => {
          if (mounted) {
            hydratedFromBackendRef.current = true;
            setStore(updated);
          }
        });
        unlistenReminder = await api.onReminderTriggered((title) => {
          if (!mounted) return;
          if (storeRef.current?.settings.soundEnabled) {
            playReminderBell();
          }
          showBanner(`到期提醒：${title}`);
        });
      } else {
        const raw = localStorage.getItem(FALLBACK_STORAGE_KEY);
        if (raw) {
          try {
            setStore(JSON.parse(raw) as StoreData);
            return;
          } catch {
            // fallback
          }
        }
        setStore(createFallbackStore());
      }
    }

    init();

    return () => {
      mounted = false;
      unlistenStore?.();
      unlistenReminder?.();
    };
  }, [showBanner]);

  const persistStore = useCallback((updater: (prev: StoreData) => StoreData) => {
    setStore((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      if (api.isTauriEnv()) {
        if (!hydratedFromBackendRef.current) {
          return prev;
        }
        api.saveStore(next).catch((err) => {
          console.error("saveStore failed:", err);
        });
      } else {
        localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(next));
      }
      return next;
    });
  }, []);

  const isDark = useMemo(() => {
    if (!store) return systemDark;
    if (store.settings.theme === "dark") return true;
    if (store.settings.theme === "light") return false;
    return systemDark;
  }, [store, systemDark]);

  // Smart counts
  const counts = useMemo(() => {
    if (!store) {
      return {
        today: 0,
        scheduled: 0,
        all: 0,
        flagged: 0,
        completed: 0,
        byList: {} as Record<string, number>,
        byDate: {} as Record<string, number>,
      };
    }
    let today = 0;
    let scheduled = 0;
    let all = 0;
    let flagged = 0;
    let completed = 0;
    const byList: Record<string, number> = {};
    const byDate: Record<string, number> = {};

    for (const task of store.tasks) {
      if (task.completed) {
        completed += 1;
        continue;
      }
      all += 1;
      byList[task.listId] = (byList[task.listId] || 0) + 1;
      if (task.dueDate) {
        scheduled += 1;
        byDate[task.dueDate] = (byDate[task.dueDate] || 0) + 1;
      }
      if (isDueTodayOrOverdue(task.dueDate)) today += 1;
      if (task.flagged) flagged += 1;
    }

    return { today, scheduled, all, flagged, completed, byList, byDate };
  }, [store]);

  // Add task
  const addTask = useCallback(
    (input: {
      title: string;
      notes?: string;
      listId?: string;
      dueDate?: string | null;
      dueTime?: string | null;
      flagged?: boolean;
      priority?: 0 | 1 | 2 | 3;
    }) => {
      const title = input.title.trim();
      if (!title) return;
      persistStore((prev) => {
        const ts = Date.now();
        const defaultListId =
          input.listId ||
          (selection.type === "list"
            ? selection.id
            : prev.lists[0]?.id || "inbox");

        let dueDate = input.dueDate !== undefined ? input.dueDate : null;
        let flagged = input.flagged ?? false;

        if (input.dueDate === undefined && selection.type === "smart") {
          if (selection.id === "today" || selection.id === "scheduled") {
            dueDate = getTodayISO();
          } else if (selection.id === "calendar") {
            dueDate = selectedDate;
          }
        }
        if (input.flagged === undefined && selection.type === "smart" && selection.id === "flagged") {
          flagged = true;
        }

        const minOrder = prev.tasks.reduce((acc, t) => Math.min(acc, t.order), 0);
        const newTask: ReminderTask = {
          id: `task-${ts}-${Math.random().toString(36).slice(2, 6)}`,
          listId: defaultListId,
          title,
          notes: (input.notes || "").trim(),
          completed: false,
          completedAt: null,
          dueDate,
          dueTime: input.dueTime ?? null,
          flagged,
          priority: input.priority ?? 0,
          order: minOrder - 1,
          createdAt: ts,
          notified: false,
        };

        return {
          ...prev,
          tasks: [newTask, ...prev.tasks],
        };
      });
    },
    [persistStore, selectedDate, selection]
  );

  // Update task
  const updateTask = useCallback(
    (taskId: string, patch: Partial<ReminderTask>) => {
      persistStore((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => {
          if (t.id !== taskId) return t;
          const resetNotified =
            (patch.dueDate !== undefined && patch.dueDate !== t.dueDate) ||
            (patch.dueTime !== undefined && patch.dueTime !== t.dueTime);
          return {
            ...t,
            ...patch,
            notified: resetNotified ? false : patch.notified ?? t.notified,
          };
        }),
      }));
    },
    [persistStore]
  );

  // Soft delayed completion (Apple Reminders style) with Undo toast
  const toggleTaskComplete = useCallback(
    (taskId: string) => {
      const current = storeRef.current?.tasks.find((t) => t.id === taskId);
      if (!current) return;

      // Cancel pending timer if already animating
      const existingTimer = completeTimersRef.current.get(taskId);
      if (existingTimer) {
        window.clearTimeout(existingTimer);
        completeTimersRef.current.delete(taskId);
        setPendingCompleteIds((prev) => {
          const next = new Set(prev);
          next.delete(taskId);
          return next;
        });
        return;
      }

      // If unchecking a completed task, do immediately
      if (current.completed) {
        persistStore((prev) => ({
          ...prev,
          tasks: prev.tasks.map((t) =>
            t.id === taskId
              ? { ...t, completed: false, completedAt: null }
              : t
          ),
        }));
        return;
      }

      // Completing an active task
      if (storeRef.current?.settings.soundEnabled) {
        playCompleteChime();
      }

      setPendingCompleteIds((prev) => new Set(prev).add(taskId));

      const delay = storeRef.current?.settings.showCompleted ? 180 : 950;
      const timerId = window.setTimeout(() => {
        completeTimersRef.current.delete(taskId);
        setPendingCompleteIds((prev) => {
          const next = new Set(prev);
          next.delete(taskId);
          return next;
        });
        persistStore((prev) => ({
          ...prev,
          tasks: prev.tasks.map((t) =>
            t.id === taskId
              ? { ...t, completed: true, completedAt: Date.now() }
              : t
          ),
        }));
        setUndoToast({ taskId, title: current.title });
        if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = window.setTimeout(() => setUndoToast(null), 4200);
      }, delay);

      completeTimersRef.current.set(taskId, timerId);
    },
    [persistStore]
  );

  const undoLastComplete = useCallback(() => {
    if (!undoToast) return;
    const id = undoToast.taskId;
    setUndoToast(null);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    persistStore((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === id ? { ...t, completed: false, completedAt: null } : t
      ),
    }));
  }, [persistStore, undoToast]);

  const deleteTask = useCallback(
    (taskId: string) => {
      persistStore((prev) => ({
        ...prev,
        tasks: prev.tasks.filter((t) => t.id !== taskId),
      }));
    },
    [persistStore]
  );

  const clearCompletedTasks = useCallback(() => {
    persistStore((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => !t.completed),
    }));
    showBanner("已清空全部已完成任务");
  }, [persistStore, showBanner]);

  const reorderTasks = useCallback(
    (draggedId: string, targetId: string) => {
      if (draggedId === targetId) return;
      persistStore((prev) => {
        const sorted = [...prev.tasks].sort((a, b) => a.order - b.order);
        const fromIdx = sorted.findIndex((t) => t.id === draggedId);
        const toIdx = sorted.findIndex((t) => t.id === targetId);
        if (fromIdx === -1 || toIdx === -1) return prev;
        const [moved] = sorted.splice(fromIdx, 1);
        sorted.splice(toIdx, 0, moved);
        const reordered = sorted.map((t, idx) => ({ ...t, order: idx }));
        return { ...prev, tasks: reordered };
      });
    },
    [persistStore]
  );

  // Lists CRUD
  const addList = useCallback(
    (name: string, color: string, icon: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const id = `list-${Date.now()}`;
      const newList: ReminderList = {
        id,
        name: trimmed,
        color,
        icon,
        createdAt: Date.now(),
      };
      persistStore((prev) => ({
        ...prev,
        lists: [...prev.lists, newList],
      }));
      setSelection({ type: "list", id });
    },
    [persistStore]
  );

  const updateList = useCallback(
    (id: string, patch: Partial<Pick<ReminderList, "name" | "color" | "icon">>) => {
      persistStore((prev) => ({
        ...prev,
        lists: prev.lists.map((l) => (l.id === id ? { ...l, ...patch } : l)),
      }));
    },
    [persistStore]
  );

  const deleteList = useCallback(
    (id: string) => {
      persistStore((prev) => {
        if (prev.lists.length <= 1) return prev;
        const remaining = prev.lists.filter((l) => l.id !== id);
        const fallbackId = remaining[0].id;
        return {
          ...prev,
          lists: remaining,
          tasks: prev.tasks.map((t) =>
            t.listId === id ? { ...t, listId: fallbackId } : t
          ),
        };
      });
      setSelection((sel) =>
        sel.type === "list" && sel.id === id ? { type: "smart", id: "today" } : sel
      );
    },
    [persistStore]
  );

  // Settings & native window controls
  const updateSettings = useCallback(
    (patch: Partial<AppSettings>) => {
      persistStore((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...patch },
      }));
    },
    [persistStore]
  );

  const switchViewMode = useCallback(async (mode: ViewMode) => {
    if (api.isTauriEnv()) {
      try {
        const updated = await api.setViewMode(mode);
        setStore(updated);
      } catch (err) {
        showBanner(`切换视图失败：${String(err)}`);
      }
    } else {
      updateSettings({ viewMode: mode });
    }
  }, [showBanner, updateSettings]);

  const switchPinMode = useCallback(async (mode: PinMode) => {
    const labelMap: Record<PinMode, string> = {
      desktop: "已切换为「贴附桌面底层」",
      normal: "已切换为「普通窗口」",
      top: "已切换为「置顶悬浮」",
    };
    if (api.isTauriEnv()) {
      try {
        const updated = await api.setPinMode(mode);
        setStore(updated);
        showBanner(labelMap[mode]);
      } catch (err) {
        showBanner(`切换窗口层级失败：${String(err)}`);
      }
    } else {
      updateSettings({ pinMode: mode });
      showBanner(labelMap[mode]);
    }
  }, [showBanner, updateSettings]);

  const changeGlobalShortcut = useCallback(
    async (shortcut: string) => {
      if (api.isTauriEnv()) {
        try {
          const updated = await api.updateGlobalShortcut(shortcut);
          setStore(updated);
          showBanner(`全局速记快捷键已更新为 ${shortcut}`);
        } catch (err) {
          showBanner(String(err));
        }
      } else {
        updateSettings({ globalShortcut: shortcut });
      }
    },
    [showBanner, updateSettings]
  );

  const moveTaskToList = useCallback(
    (taskId: string, listId: string) => {
      updateTask(taskId, { listId });
      const target = storeRef.current?.lists.find((l) => l.id === listId);
      if (target) showBanner(`已移动到「${target.name}」`);
    },
    [showBanner, updateTask]
  );

  return {
    store,
    isDark,
    selection,
    setSelection,
    selectedDate,
    setSelectedDate,
    searchQuery,
    setSearchQuery,
    counts,
    pendingCompleteIds,
    undoToast,
    undoLastComplete,
    statusBanner,
    showBanner,
    addTask,
    updateTask,
    toggleTaskComplete,
    deleteTask,
    clearCompletedTasks,
    reorderTasks,
    moveTaskToList,
    addList,
    updateList,
    deleteList,
    updateSettings,
    switchViewMode,
    switchPinMode,
    changeGlobalShortcut,
  };
}
