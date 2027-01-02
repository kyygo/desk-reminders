import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  getTodayISO,
  parseISODate,
} from "../lib/dateUtils";
import { playCompleteChime, playReminderBell } from "../lib/sound";
import { completeTask, reopenTask } from "../lib/repeat";
import { StoreSync } from "../lib/storeSync";
import {
  advanceBillingDate,
  buildSubscriptionTaskPayload,
  daysUntilBilling,
  formatMoney,
  resolveExchangeRates,
  spentOriginal,
  subscriptionTaskSourceKey,
} from "../lib/subscriptions";
import * as api from "../lib/tauriApi";
import { entryCNY } from "../lib/ledger";
import type { LedgerDraft } from "../components/LedgerModal";
import type { SubscriptionDraft } from "../components/SubscriptionModal";
import type {
  ActiveSelection,
  AppSettings,
  LedgerEntry,
  PinMode,
  ReminderList,
  ReminderTask,
  StoreData,
  Subscription,
  SubscriptionStatus,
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
    subscriptions: [],
    ledger: [],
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
  const [sync] = useState(() => new StoreSync(api.saveChanges, (data) => {
    storeRef.current = data;
    setStore(data);
  }));
  const [clock, setClock] = useState(() => getTodayISO());
  const [loadError, setLoadError] = useState("");
  const [reminders, setReminders] = useState<string[]>([]);
  const [saveError, setSaveError] = useState("");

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

  // Refresh date-based selections at midnight and after sleep without resetting edits.
  useEffect(() => {
    const refresh = () => {
      const today = getTodayISO();
      if (clock !== today) {
        setSelectedDate(old => old === clock ? today : old);
        setClock(today);
      }
    };
    const timer = window.setInterval(refresh, 15_000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [clock]);

  useEffect(() => {
    let mounted = true;
    const listeners: (() => void)[] = [];
    const subscribe = async (pending: Promise<() => void>) => {
      const off = await pending;
      if (mounted) listeners.push(off); else off();
    };
    async function init() {
      if (api.isTauriEnv()) {
        await subscribe(api.onStoreUpdated(data => { if (mounted) sync.receive(data); }));
        if (!mounted) return;
        if (api.isMainWindow()) {
          await subscribe(api.onStoreError(msg => setSaveError(msg)));
          await subscribe(api.onAdvanceTriggered(message => {
            if (!mounted) return;
            if (storeRef.current?.settings.soundEnabled) playReminderBell();
            showBanner(message);
          }));
          await subscribe(api.onReminderTriggered(id => {
            if (!mounted) return;
            if (storeRef.current?.settings.soundEnabled) playReminderBell();
            if (id === "测试提醒") showBanner("测试提醒已发送");
            else setReminders(old => old.includes(id) ? old : [...old, id]);
          }));
        }
        for (let attempt = 0; mounted && attempt < 12; attempt++) {
          try {
            const data = await api.loadStore();
            if (mounted) sync.receive(data);
            return;
          } catch (error) {
            if (attempt === 11) throw error;
            await new Promise(r => window.setTimeout(r, 100));
          }
        }
      } else {
        const raw = localStorage.getItem(FALLBACK_STORAGE_KEY);
        const data = raw ? JSON.parse(raw) as StoreData : createFallbackStore();
        storeRef.current = data;
        setStore(data);
      }
    }
    init().catch(error => { if (mounted) setLoadError(String(error)); });
    return () => {
      mounted = false;
      listeners.forEach(off => off());
    };
  }, [showBanner, sync]);

  useEffect(() => {
    const timers = completeTimersRef.current;
    return () => {
      timers.forEach(window.clearTimeout);
      timers.clear();
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (store && selection.type === "list" && !store.lists.some(l => l.id === selection.id)) {
      setSelection({ type: "smart", id: "today" });
    }
  }, [store, selection]);

  const submit = useCallback(async (edit: (data: StoreData) => StoreData) => {
    if (api.isTauriEnv()) return sync.submit(edit);
    if (!storeRef.current) throw new Error("请等待数据加载完成");
    const next = edit(storeRef.current);
    localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(next));
    storeRef.current = next;
    setStore(next);
  }, [sync]);

  const persistStore = useCallback((edit: (data: StoreData) => StoreData) => {
    void submit(edit).catch(error => setSaveError(String(error)));
  }, [submit]);

  const importTasks = useCallback((incoming: ReminderTask[]) => submit(prev => {
    const known = new Map(prev.tasks.map(t => [t.id, t]));
    const sources = new Set(prev.tasks.map(t => t.sourceKey).filter(Boolean));
    const additions: ReminderTask[] = [];
    let next = prev;
    for (const task of incoming) {
      const old = known.get(task.id);
      if (old && old.sourceKey && task.sourceKey === old.sourceKey) {
        if (task.completed !== old.completed) {
          next = task.completed ? completeTask(next, old.id, task.completedAt ?? task.createdAt) : reopenTask(next, old.id);
        }
      } else if (!old && task.sourceKey && !sources.has(task.sourceKey) && prev.lists.some(l => l.id === task.listId)) {
        sources.add(task.sourceKey);
        additions.push(task);
      }
    }
    return { ...next, tasks: [...additions, ...next.tasks] };
  }), [submit]);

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
        subscriptions: 0,
        subscriptionsDueSoon: 0,
        ledgerMonthCount: 0,
        ledgerMonthExpenseCNY: 0,
        byList: {} as Record<string, number>,
        byDate: {} as Record<string, number>,
      };
    }
    let today = 0;
    let scheduled = 0;
    let all = 0;
    let flagged = 0;
    let completed = 0;
    let subscriptions = 0;
    let subscriptionsDueSoon = 0;
    let ledgerMonthCount = 0;
    let ledgerMonthExpenseCNY = 0;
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
      if (task.focusDate === clock || (task.dueDate && task.dueDate <= clock)) today += 1;
      if (task.flagged) flagged += 1;
    }

    for (const sub of store.subscriptions ?? []) {
      if (sub.status !== "active") continue;
      subscriptions += 1;
      const days = daysUntilBilling(sub.nextBillingDate, clock);
      if (days <= Math.max(7, sub.remindDaysBefore)) {
        subscriptionsDueSoon += 1;
      }
    }

    const monthPrefix = clock.slice(0, 7) + "-";
    const rates = resolveExchangeRates(store.settings.exchangeRates);
    for (const entry of store.ledger ?? []) {
      if (!entry.date.startsWith(monthPrefix)) continue;
      ledgerMonthCount += 1;
      if (entry.type === "expense") {
        ledgerMonthExpenseCNY += entryCNY(entry, rates);
      }
    }

    return {
      today,
      scheduled,
      all,
      flagged,
      completed,
      subscriptions,
      subscriptionsDueSoon,
      ledgerMonthCount,
      ledgerMonthExpenseCNY,
      byList,
      byDate,
    };
  }, [store, clock]);

  // Add task
  const addTask = useCallback(
    (input: {
      title: string;
      notes?: string;
      listId?: string;
      dueDate?: string | null;
      dueTime?: string | null;
      advanceMinutes?: number[];
      flagged?: boolean;
      priority?: 0 | 1 | 2 | 3;
    }) => {
      const title = input.title.trim();
      if (!title) return;
      const ts = Date.now();
      const id = crypto.randomUUID();
      persistStore((prev) => {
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
          id,
          listId: prev.lists.some(l => l.id === defaultListId) ? defaultListId : prev.lists[0].id,
          title,
          notes: (input.notes || "").trim(),
          completed: false,
          completedAt: null,
          dueDate,
          dueTime: input.dueTime ?? null,
          advanceMinutes: dueDate && input.dueTime ? input.advanceMinutes ?? [] : [],
          advanceSent: [],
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
      const full = (data: StoreData) => !!patch.focusDate && data.tasks.filter(
        t => t.id !== taskId && !t.completed && t.focusDate === patch.focusDate
      ).length >= 3;
      if (storeRef.current && full(storeRef.current)) {
        showBanner("最多同时专注 3 项，请先完成或移除一项");
        return;
      }
      persistStore((prev) => full(prev) ? prev : ({
        ...prev,
        tasks: prev.tasks.map((t) => {
          if (t.id !== taskId) return t;
          const resetNotified =
            (patch.dueDate !== undefined && patch.dueDate !== t.dueDate) ||
            (patch.dueTime !== undefined && patch.dueTime !== t.dueTime);
          return {
            ...t,
            ...patch,
            ...(resetNotified ? { snoozeUntil: null, advanceSent: [] } : {}),
            ...(patch.dueTime === null || patch.dueDate === null ? { advanceMinutes: [] } : {}),
            ...(patch.dueDate === null ? { repeat: "none" as const, dueTime: null } : {}),
            ...(patch.dueDate !== undefined || patch.repeat !== undefined ? { repeatDay: null } : {}),
            notified: resetNotified ? false : patch.notified ?? t.notified,
          };
        }),
      }));
    },
    [persistStore, showBanner]
  );

  // Soft deferred completion (Apple Reminders style) with Undo toast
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
        persistStore(prev => reopenTask(prev, taskId));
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
        const at = Date.now();
        if (storeRef.current?.tasks.find(t => t.id === taskId)?.completed !== false) return;
        persistStore(prev => completeTask(prev, taskId, at));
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
    persistStore(prev => reopenTask(prev, id));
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
        sync.receive(updated);
      } catch (err) {
        showBanner(`切换视图失败：${String(err)}`);
      }
    } else {
      updateSettings({ viewMode: mode });
    }
  }, [showBanner, updateSettings, sync]);

  const switchPinMode = useCallback(async (mode: PinMode) => {
    const labelMap: Record<PinMode, string> = {
      desktop: "已切换为「贴附桌面底层」",
      normal: "已切换为「普通窗口」",
      top: "已切换为「置顶悬浮」",
    };
    if (api.isTauriEnv()) {
      try {
        const updated = await api.setPinMode(mode);
        sync.receive(updated);
        showBanner(labelMap[mode]);
      } catch (err) {
        showBanner(`切换窗口层级失败：${String(err)}`);
      }
    } else {
      updateSettings({ pinMode: mode });
      showBanner(labelMap[mode]);
    }
  }, [showBanner, updateSettings, sync]);

  const changeGlobalShortcut = useCallback(
    async (shortcut: string) => {
      if (api.isTauriEnv()) {
        try {
          const updated = await api.updateGlobalShortcut(shortcut);
          sync.receive(updated);
          showBanner(`全局速记快捷键已更新为 ${shortcut}`);
        } catch (err) {
          showBanner(String(err));
        }
      } else {
        updateSettings({ globalShortcut: shortcut });
      }
    },
    [showBanner, updateSettings, sync]
  );

  const moveTaskToList = useCallback(
    (taskId: string, listId: string) => {
      updateTask(taskId, { listId });
      const target = storeRef.current?.lists.find((l) => l.id === listId);
      if (target) showBanner(`已移动到「${target.name}」`);
    },
    [showBanner, updateTask]
  );

  const skipTask = useCallback((id: string) => {
    const at = Date.now();
    persistStore(prev => completeTask(prev, id, at, true));
  }, [persistStore]);

  // Helper: create or update the ReminderTask linked to a subscription
  const upsertSubscriptionTask = (prev: StoreData, sub: Subscription): ReminderTask[] => {
    const rates = resolveExchangeRates(prev.settings.exchangeRates);
    const payload = buildSubscriptionTaskPayload(sub, rates);
    const existing = prev.tasks.find(
      (t) => !t.completed && t.sourceKey === payload.sourceKey
    );
    if (existing) {
      return prev.tasks.map((t) =>
        t.id === existing.id
          ? {
              ...t,
              title: payload.title,
              notes: payload.notes,
              dueDate: payload.dueDate,
              dueTime: payload.dueTime,
              advanceMinutes: payload.advanceMinutes,
              advanceSent: [],
              flagged: payload.flagged,
              notified: false,
              snoozeUntil: null,
            }
          : t
      );
    }
    const minOrder = prev.tasks.reduce((acc, t) => Math.min(acc, t.order), 0);
    const newTask: ReminderTask = {
      id: crypto.randomUUID(),
      listId: prev.lists[0]?.id || "inbox",
      title: payload.title,
      notes: payload.notes,
      completed: false,
      completedAt: null,
      dueDate: payload.dueDate,
      dueTime: payload.dueTime,
      advanceMinutes: payload.advanceMinutes,
      advanceSent: [],
      flagged: payload.flagged,
      priority: 1,
      order: minOrder - 1,
      createdAt: Date.now(),
      notified: false,
      sourceKey: payload.sourceKey,
    };
    return [newTask, ...prev.tasks];
  };

  const addSubscription = useCallback(
    (draft: SubscriptionDraft) => {
      const id = crypto.randomUUID();
      const anchor = parseISODate(draft.nextBillingDate).getDate();
      const newSub: Subscription = {
        id,
        name: draft.name,
        price: draft.price,
        currency: draft.currency,
        cycle: draft.cycle,
        nextBillingDate: draft.nextBillingDate,
        billingAnchorDay: anchor,
        category: draft.category,
        color: draft.color,
        autoRenew: draft.autoRenew,
        remindDaysBefore: draft.remindDaysBefore,
        status: draft.status,
        totalSpent: draft.totalSpent,
        billingCount: draft.billingCount,
        notes: draft.notes,
        createdAt: Date.now(),
      };
      persistStore((prev) => {
        const nextSubs = [newSub, ...(prev.subscriptions ?? [])];
        const nextTasks =
          draft.syncToTask && newSub.status === "active"
            ? upsertSubscriptionTask(prev, newSub)
            : prev.tasks;
        const nextLedger =
          draft.totalSpent > 0
            ? [
                {
                  id: crypto.randomUUID(),
                  type: "expense" as const,
                  amount: draft.totalSpent,
                  currency: draft.currency,
                  category: "subscription" as const,
                  title: `${draft.name}（订阅支出）`,
                  date: getTodayISO(),
                  notes: draft.notes,
                  subscriptionId: id,
                  createdAt: Date.now(),
                },
                ...(prev.ledger ?? []),
              ]
            : prev.ledger ?? [];
        return { ...prev, subscriptions: nextSubs, tasks: nextTasks, ledger: nextLedger };
      });
      showBanner(
        draft.syncToTask && newSub.status === "active"
          ? `已添加「${newSub.name}」并同步待办提醒`
          : `已添加订阅「${newSub.name}」`
      );
    },
    [persistStore, showBanner]
  );

  const updateSubscription = useCallback(
    (id: string, draft: SubscriptionDraft) => {
      persistStore((prev) => {
        let updated: Subscription | null = null;
        const nextSubs = (prev.subscriptions ?? []).map((s) => {
          if (s.id !== id) return s;
          const dateChanged = s.nextBillingDate !== draft.nextBillingDate;
          updated = {
            ...s,
            name: draft.name,
            price: draft.price,
            currency: draft.currency,
            cycle: draft.cycle,
            nextBillingDate: draft.nextBillingDate,
            billingAnchorDay: dateChanged
              ? parseISODate(draft.nextBillingDate).getDate()
              : s.billingAnchorDay ?? parseISODate(draft.nextBillingDate).getDate(),
            category: draft.category,
            color: draft.color,
            autoRenew: draft.autoRenew,
            remindDaysBefore: draft.remindDaysBefore,
            status: draft.status,
            totalSpent: draft.totalSpent,
            billingCount: draft.billingCount,
            notes: draft.notes,
          };
          return updated;
        });
        if (!updated) return prev;
        const nextTasks =
          draft.syncToTask && (updated as Subscription).status === "active"
            ? upsertSubscriptionTask(prev, updated)
            : prev.tasks;
        return { ...prev, subscriptions: nextSubs, tasks: nextTasks };
      });
      showBanner(`已更新「${draft.name}」`);
    },
    [persistStore, showBanner]
  );

  const deleteSubscription = useCallback(
    (id: string) => {
      persistStore((prev) => ({
        ...prev,
        subscriptions: (prev.subscriptions ?? []).filter((s) => s.id !== id),
      }));
      showBanner("已删除订阅记录");
    },
    [persistStore, showBanner]
  );

  const toggleSubscriptionStatus = useCallback(
    (id: string, status: SubscriptionStatus) => {
      persistStore((prev) => ({
        ...prev,
        subscriptions: (prev.subscriptions ?? []).map((s) =>
          s.id === id ? { ...s, status } : s
        ),
      }));
      showBanner(status === "active" ? "订阅已恢复生效" : "订阅已暂停");
    },
    [persistStore, showBanner]
  );

  const renewSubscription = useCallback(
    (id: string) => {
      let bannerMsg = "";
      persistStore((prev) => {
        const target = (prev.subscriptions ?? []).find((s) => s.id === id);
        if (!target) return prev;
        const { nextBillingDate, billingAnchorDay } = advanceBillingDate(target);
        const nextSpent = Math.round((spentOriginal(target) + target.price) * 100) / 100;
        const nextCount = Math.max(0, Math.round(target.billingCount ?? 0)) + 1;
        const updated: Subscription = {
          ...target,
          nextBillingDate,
          billingAnchorDay,
          totalSpent: nextSpent,
          billingCount: nextCount,
        };
        bannerMsg = `「${target.name}」已计入支出 ${formatMoney(target.price, target.currency)}，下次扣费 ${nextBillingDate}`;
        const nextSubs = (prev.subscriptions ?? []).map((s) =>
          s.id === id ? updated : s
        );
        const key = subscriptionTaskSourceKey(id);
        const hasLinked = prev.tasks.some((t) => !t.completed && t.sourceKey === key);
        const nextTasks = hasLinked ? upsertSubscriptionTask(prev, updated) : prev.tasks;
        const nextLedger =
          target.price > 0
            ? [
                {
                  id: crypto.randomUUID(),
                  type: "expense" as const,
                  amount: target.price,
                  currency: target.currency,
                  category: "subscription" as const,
                  title: `${target.name}（续费）`,
                  date: getTodayISO(),
                  notes: target.notes,
                  subscriptionId: target.id,
                  createdAt: Date.now(),
                },
                ...(prev.ledger ?? []),
              ]
            : prev.ledger ?? [];
        return { ...prev, subscriptions: nextSubs, tasks: nextTasks, ledger: nextLedger };
      });
      if (bannerMsg) showBanner(bannerMsg);
    },
    [persistStore, showBanner]
  );

  const syncSubscriptionToTask = useCallback(
    (sub: Subscription) => {
      persistStore((prev) => ({
        ...prev,
        tasks: upsertSubscriptionTask(prev, sub),
      }));
      showBanner(`已将「${sub.name}」同步到待办提醒`);
    },
    [persistStore, showBanner]
  );

  const importSubscriptions = useCallback(
    (incoming: Subscription[], incomingRates?: Record<string, number>) => {
      persistStore((prev) => {
        const existing = prev.subscriptions ?? [];
        const map = new Map(existing.map((s) => [s.id, s]));
        for (const sub of incoming) {
          map.set(sub.id, sub);
        }
        const nextSettings = incomingRates
          ? {
              ...prev.settings,
              exchangeRates: { ...(prev.settings.exchangeRates ?? {}), ...incomingRates },
            }
          : prev.settings;
        return {
          ...prev,
          subscriptions: [...map.values()],
          settings: nextSettings,
        };
      });
    },
    [persistStore]
  );

  const updateExchangeRates = useCallback(
    (exchangeRates: Record<string, number>, updatedAt?: number | null) => {
      updateSettings({
        exchangeRates,
        exchangeRatesUpdatedAt: updatedAt !== undefined ? updatedAt : Date.now(),
      });
    },
    [updateSettings]
  );

  // Ledger CRUD
  const addLedgerEntry = useCallback(
    (draft: LedgerDraft) => {
      const entry: LedgerEntry = {
        id: crypto.randomUUID(),
        type: draft.type,
        amount: draft.amount,
        currency: draft.currency,
        category: draft.category,
        title: draft.title,
        date: draft.date,
        notes: draft.notes,
        subscriptionId: null,
        createdAt: Date.now(),
      };
      persistStore((prev) => ({
        ...prev,
        ledger: [entry, ...(prev.ledger ?? [])],
      }));
      showBanner(
        `已记${draft.type === "income" ? "收入" : "支出"}「${draft.title}」${formatMoney(
          draft.amount,
          draft.currency
        )}`
      );
    },
    [persistStore, showBanner]
  );

  const updateLedgerEntry = useCallback(
    (id: string, draft: LedgerDraft) => {
      persistStore((prev) => ({
        ...prev,
        ledger: (prev.ledger ?? []).map((e) =>
          e.id === id
            ? {
                ...e,
                type: draft.type,
                amount: draft.amount,
                currency: draft.currency,
                category: draft.category,
                title: draft.title,
                date: draft.date,
                notes: draft.notes,
              }
            : e
        ),
      }));
      showBanner(`已更新账单「${draft.title}」`);
    },
    [persistStore, showBanner]
  );

  const deleteLedgerEntry = useCallback(
    (id: string) => {
      persistStore((prev) => ({
        ...prev,
        ledger: (prev.ledger ?? []).filter((e) => e.id !== id),
      }));
      showBanner("已删除账单记录");
    },
    [persistStore, showBanner]
  );

  const importLedgerEntries = useCallback(
    (incoming: LedgerEntry[], incomingBudget?: number | null) => {
      persistStore((prev) => {
        const existing = prev.ledger ?? [];
        const map = new Map(existing.map((e) => [e.id, e]));
        for (const item of incoming) map.set(item.id, item);
        const nextSettings =
          incomingBudget !== undefined
            ? { ...prev.settings, monthlyBudget: incomingBudget }
            : prev.settings;
        return {
          ...prev,
          ledger: [...map.values()],
          settings: nextSettings,
        };
      });
    },
    [persistStore]
  );

  const updateMonthlyBudget = useCallback(
    (monthlyBudget: number | null) => {
      updateSettings({ monthlyBudget });
    },
    [updateSettings]
  );

  const reminder = reminders.map(id => store?.tasks.find(t => t.id === id && !t.completed && t.notified)).find(Boolean);
  const dismissReminder = () => setReminders(ids => ids.filter(id => id !== reminder?.id));
  const snooze = (taskId: string, minutes: number) => {
    const snoozeUntil = Date.now() + minutes * 60_000;
    updateTask(taskId, { snoozeUntil, notified: false });
    setReminders(ids => ids.filter(id => id !== taskId));
    showBanner(minutes + " 分钟后再次提醒");
  };

  return {
    store,
    clock,
    loadError,
    saveError,
    clearSaveError: () => setSaveError(""),
    reminder, dismissReminder, snooze,
    importTasks, skipTask,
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
    addSubscription,
    updateSubscription,
    deleteSubscription,
    toggleSubscriptionStatus,
    renewSubscription,
    syncSubscriptionToTask,
    importSubscriptions,
    updateExchangeRates,
    addLedgerEntry,
    updateLedgerEntry,
    deleteLedgerEntry,
    importLedgerEntries,
    updateMonthlyBudget,
  };
}
