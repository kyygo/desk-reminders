import { useEffect, useMemo, useRef, useState } from "react";
import {
  BellRing,
  Calendar,
  CornerDownLeft,
  CreditCard,
  Flag,
  Layers,
  Sparkles,
  Wallet,
  X,
} from "lucide-react";
import { formatDateISO, parseISODate } from "../lib/dateUtils";
import {
  getLedgerCategories,
  getLedgerCategoryMeta,
} from "../lib/ledger";
import {
  detectQuickCommand,
  parseBatchQuickTasks,
  parseQuickLedger,
  parseQuickSubscription,
  parseQuickTask,
  type QuickCaptureMode,
} from "../lib/quickParse";
import { repeatLabels } from "../lib/repeat";
import {
  BILLING_CYCLES,
  CATEGORY_LIST,
  CURRENCIES,
  CYCLE_LIST,
  SUBSCRIPTION_CATEGORIES,
  buildSubscriptionTaskPayload,
  formatCNY,
  formatMoney,
  resolveExchangeRates,
  toCNY,
} from "../lib/subscriptions";
import * as api from "../lib/tauriApi";
import type {
  BillingCycle,
  CurrencyCode,
  LedgerCategory,
  LedgerType,
  ReminderList,
  ReminderTask,
  StoreData,
  SubscriptionCategory,
} from "../types/todo";

type TaskOverrides = Partial<
  Pick<ReminderTask, "dueDate" | "dueTime" | "priority" | "listId" | "repeat">
>;

type LedgerOverrides = Partial<{
  type: LedgerType;
  amount: string;
  currency: CurrencyCode;
  category: LedgerCategory;
  date: string;
}>;

type SubOverrides = Partial<{
  price: string;
  currency: CurrencyCode;
  cycle: BillingCycle;
  nextBillingDate: string;
  category: SubscriptionCategory;
}>;

function formatAdvanceSummary(minutes: number[]): string {
  const labels: Record<number, string> = {
    10: "10分钟",
    30: "30分钟",
    60: "1小时",
    180: "3小时",
    1440: "1天",
    4320: "3天",
    10080: "1周",
  };
  return minutes.map((m) => labels[m] ?? `${m}分`).join("/");
}

export function QuickAddOverlay() {
  const [lists, setLists] = useState<ReminderList[]>([]);
  const [exchangeRates, setExchangeRates] = useState<Record<string, number>>({});
  const [isDark, setIsDark] = useState(false);

  const [manualMode, setManualMode] = useState<QuickCaptureMode>("task");
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [lastList, setLastList] = useState("inbox");
  const [flagged, setFlagged] = useState(false);
  const [smart, setSmart] = useState(true);
  const [now, setNow] = useState(() => new Date());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const [taskManual, setTaskManual] = useState<TaskOverrides>({});
  const [ledgerManual, setLedgerManual] = useState<LedgerOverrides>({});
  const [subManual, setSubManual] = useState<SubOverrides>({});
  const [subIncludeFirst, setSubIncludeFirst] = useState(true);
  const [subSyncTask, setSubSyncTask] = useState(true);
  const [batchRaw, setBatchRaw] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!api.isTauriEnv()) return;
    let active = true;
    let generation = 0;
    const sync = (store: StoreData) => {
      if (!active) return;
      setLists(store.lists);
      setExchangeRates(store.settings.exchangeRates ?? {});
      setIsDark(
        store.settings.theme === "dark" ||
          (store.settings.theme === "system" &&
            window.matchMedia("(prefers-color-scheme: dark)").matches)
      );
    };
    const refresh = () => {
      const request = ++generation;
      api
        .loadStore()
        .then((store) => {
          if (request === generation) sync(store);
        })
        .catch(() => {
          if (active && request === generation) {
            setError("清单加载失败，请重新打开速记窗口");
          }
        });
    };
    const listeners = [
      api.onQuickAddOpened(() => {
        if (!active) return;
        setTitle("");
        setNotes("");
        setBatchRaw(null);
        setManualMode("task");
        setTaskManual({});
        setLedgerManual({});
        setSubManual({});
        setSubIncludeFirst(true);
        setSubSyncTask(true);
        setSmart(true);
        setNow(new Date());
        setFlagged(false);
        setError("");
        refresh();
        window.requestAnimationFrame(() => {
          if (active) inputRef.current?.focus();
        });
      }),
      api.onStoreUpdated((store) => {
        generation++;
        sync(store);
      }),
    ];
    for (const listener of listeners) {
      listener.catch(() => {
        if (active) setError("速记窗口未连接，请重新启动应用");
      });
    }
    refresh();
    return () => {
      active = false;
      for (const listener of listeners) listener.then((stop) => stop()).catch(() => {});
    };
  }, []);

  // Refresh relative expressions while the user is composing, even across midnight.
  useEffect(() => {
    if (!title.trim()) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setNow(new Date());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [title]);

  const rates = useMemo(() => resolveExchangeRates(exchangeRates), [exchangeRates]);
  const today = formatDateISO(now);
  const tomorrow = formatDateISO(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));

  // Detect explicit slash commands (/pay, /in, /sub)
  const cmd = useMemo(() => detectQuickCommand(title), [title]);
  const activeMode: QuickCaptureMode = cmd.explicit ? cmd.mode : manualMode;
  const effectiveBody = cmd.explicit ? cmd.body : title;

  // Task mode state
  const parsedTask = useMemo(
    () =>
      activeMode === "task"
        ? smart
          ? parseQuickTask(effectiveBody, lists, now)
          : { title: effectiveBody.trim() }
        : { title: "" },
    [activeMode, smart, effectiveBody, lists, now]
  );
  const batchTasks = useMemo(
    () => (activeMode === "task" && batchRaw ? parseBatchQuickTasks(batchRaw, lists, now) : []),
    [activeMode, batchRaw, lists, now]
  );
  const taskRecognized =
    parsedTask.title !== effectiveBody.trim() ||
    Boolean(parsedTask.advanceMinutes?.length);
  const listId =
    [taskManual.listId, parsedTask.listId, lastList].find((id) =>
      lists.some((list) => list.id === id)
    ) ??
    lists[0]?.id ??
    "inbox";
  const dueDate =
    taskManual.dueDate === undefined ? parsedTask.dueDate ?? today : taskManual.dueDate;
  const dueTime = dueDate ? taskManual.dueTime ?? parsedTask.dueTime ?? "" : "";
  const priority = taskManual.priority ?? parsedTask.priority ?? 0;
  const repeat = dueDate ? taskManual.repeat ?? parsedTask.repeat ?? "none" : "none";
  const advanceMinutes = dueDate && dueTime ? parsedTask.advanceMinutes ?? [] : [];

  // Ledger mode state
  const parsedLedger = useMemo(
    () =>
      activeMode === "ledger"
        ? parseQuickLedger(effectiveBody, now, cmd.defaultLedgerType ?? "expense")
        : null,
    [activeMode, effectiveBody, now, cmd.defaultLedgerType]
  );
  const ledgerType: LedgerType = ledgerManual.type ?? parsedLedger?.type ?? "expense";
  const ledgerAmountStr =
    ledgerManual.amount !== undefined
      ? ledgerManual.amount
      : parsedLedger?.amount !== null && parsedLedger?.amount !== undefined
      ? String(parsedLedger.amount)
      : "";
  const ledgerAmount = Number(ledgerAmountStr);
  const ledgerValidAmount =
    ledgerAmountStr.trim() !== "" && Number.isFinite(ledgerAmount) && ledgerAmount >= 0;
  const ledgerCurrency: CurrencyCode = ledgerManual.currency ?? parsedLedger?.currency ?? "CNY";
  const ledgerCategoryList = getLedgerCategories(ledgerType);
  const ledgerCategory: LedgerCategory = (() => {
    const candidate = ledgerManual.category ?? parsedLedger?.category;
    if (candidate && ledgerCategoryList.some((c) => c.id === candidate)) return candidate;
    return ledgerCategoryList[0].id;
  })();
  const ledgerDate = ledgerManual.date ?? parsedLedger?.date ?? today;
  const ledgerTitle = parsedLedger?.title || "";

  // Subscription mode state
  const parsedSub = useMemo(
    () => (activeMode === "subscription" ? parseQuickSubscription(effectiveBody, now) : null),
    [activeMode, effectiveBody, now]
  );
  const subPriceStr =
    subManual.price !== undefined
      ? subManual.price
      : parsedSub?.price !== null && parsedSub?.price !== undefined
      ? String(parsedSub.price)
      : "";
  const subPrice = Number(subPriceStr);
  const subValidPrice = subPriceStr.trim() !== "" && Number.isFinite(subPrice) && subPrice >= 0;
  const subCurrency: CurrencyCode = subManual.currency ?? parsedSub?.currency ?? "CNY";
  const subCycle: BillingCycle = subManual.cycle ?? parsedSub?.cycle ?? "monthly";
  const subDate = subManual.nextBillingDate ?? parsedSub?.nextBillingDate ?? today;
  const subCategory: SubscriptionCategory = subManual.category ?? parsedSub?.category ?? "other";
  const subName = parsedSub?.name || "";

  const canSubmit =
    !saving &&
    (activeMode === "task"
      ? batchTasks.length > 0 || Boolean(parsedTask.title)
      : activeMode === "ledger"
      ? Boolean(ledgerTitle) && ledgerValidAmount && Boolean(ledgerDate)
      : Boolean(subName) && subValidPrice && Boolean(subDate));

  const switchMode = (next: QuickCaptureMode) => {
    setManualMode(next);
    setBatchRaw(null);
    setError("");
    // Strip slash command if user manually switches tab
    if (cmd.explicit) {
      setTitle(cmd.body);
    }
    inputRef.current?.focus();
  };

  const close = () => {
    if (api.isTauriEnv() && !saving) {
      api.hideQuickAdd().catch(() => setError("无法关闭速记窗口"));
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    if (activeMode !== "task") return;
    const text = e.clipboardData.getData("text");
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length >= 2) {
      e.preventDefault();
      setBatchRaw(text);
      setTitle("");
      setError("");
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    if (!api.isTauriEnv()) {
      setError("请在桌面客户端中保存速记");
      return;
    }
    setError("");
    setSaving(true);
    try {
      if (activeMode === "task") {
        if (batchTasks.length > 0) {
          await api.addQuickTasksBatch(
            batchTasks.map((item) => {
              const itemDate = taskManual.dueDate === undefined ? item.dueDate ?? today : taskManual.dueDate;
              const itemTime = itemDate ? taskManual.dueTime ?? item.dueTime ?? null : null;
              return {
                title: item.title,
                notes: notes.trim(),
                listId: taskManual.listId ?? item.listId ?? listId,
                dueDate: itemDate,
                dueTime: itemTime || null,
                flagged,
                priority: taskManual.priority ?? item.priority ?? 0,
                repeat: itemDate ? taskManual.repeat ?? item.repeat ?? "none" : "none",
                advanceMinutes: itemDate && itemTime ? item.advanceMinutes ?? [] : [],
              };
            })
          );
          setBatchRaw(null);
        } else {
          await api.addQuickTask({
            title: parsedTask.title,
            notes: notes.trim(),
            listId,
            dueDate,
            dueTime: dueTime || null,
            flagged,
            priority,
            repeat,
            advanceMinutes,
          });
          setLastList(listId);
        }
      } else if (activeMode === "ledger") {
        await api.addQuickLedger({
          entryType: ledgerType,
          amount: ledgerAmount,
          currency: ledgerCurrency,
          category: ledgerCategory,
          title: ledgerTitle,
          date: ledgerDate,
          notes: notes.trim(),
        });
      } else if (activeMode === "subscription") {
        const color = parsedSub?.color || SUBSCRIPTION_CATEGORIES[subCategory].color;
        const remindDaysBefore = parsedSub?.remindDaysBefore ?? (subCycle === "yearly" ? 7 : 3);
        const anchorDay = parseISODate(subDate).getDate();
        const taskPayload = subSyncTask
          ? buildSubscriptionTaskPayload(
              {
                id: "pending",
                name: subName,
                price: subPrice,
                currency: subCurrency,
                cycle: subCycle,
                nextBillingDate: subDate,
                category: subCategory,
                color,
                autoRenew: true,
                remindDaysBefore,
                status: "active",
                notes: notes.trim(),
                createdAt: Date.now(),
              },
              rates
            )
          : null;

        await api.addQuickSubscription({
          name: subName,
          price: subPrice,
          currency: subCurrency,
          cycle: subCycle,
          nextBillingDate: subDate,
          billingAnchorDay: anchorDay,
          category: subCategory,
          color,
          autoRenew: true,
          remindDaysBefore,
          includeFirstPayment: subIncludeFirst,
          notes: notes.trim(),
          syncTask: taskPayload
            ? {
                title: taskPayload.title,
                notes: taskPayload.notes,
                listId: lists[0]?.id || "inbox",
                dueDate: taskPayload.dueDate,
                dueTime: taskPayload.dueTime,
                flagged: taskPayload.flagged,
                priority: 1,
                repeat: "none",
                advanceMinutes: taskPayload.advanceMinutes,
              }
            : null,
        });
      }

      setTitle("");
      setNotes("");
      await api.hideQuickAdd().catch(() => setError("已保存，无法自动关闭窗口"));
    } catch (reason) {
      setError("未保存，请重试 · " + String(reason));
    } finally {
      setSaving(false);
    }
  };

  const accentBg =
    activeMode === "ledger"
      ? "#34C759"
      : activeMode === "subscription"
      ? "#AF52DE"
      : "#007AFF";

  const option =
    "h-7 rounded-lg px-2 text-[12px] border cursor-pointer transition-colors " +
    (isDark
      ? "bg-[#303035] border-white/10 text-zinc-200 hover:bg-[#39393F]"
      : "bg-white border-black/10 text-zinc-700 hover:bg-zinc-50");
  const selected = "h-7 rounded-lg px-2 text-[12px] text-white cursor-pointer";

  const placeholder =
    activeMode === "ledger"
      ? "午饭 35 / 昨天 打车 42 / 咖啡 $5 / 工资 +12000"
      : activeMode === "subscription"
      ? "ChatGPT Plus 20美元 每月5号 / B站大会员 148 每年3月15日"
      : "明天下午3点开组会 提前1小时 #工作任务 !!（支持 /pay 记账、/sub 订阅）";

  const statusText = (() => {
    if (error) return error;
    if (activeMode === "task") {
      if (batchTasks.length > 0) {
        return `批量模式：已识别 ${batchTasks.length} 条待办（${batchTasks
          .slice(0, 2)
          .map((t) => t.title)
          .join("、")}${batchTasks.length > 2 ? "…" : ""}）`;
      }
      if (taskRecognized) {
        const adv = advanceMinutes.length
          ? ` · 提前 ${formatAdvanceSummary(advanceMinutes)}`
          : "";
        return `将保存为「${parsedTask.title}」${adv}`;
      }
      return smart
        ? "支持日期、时刻、提前提醒、重复、#清单、!!，粘贴多行可批量导入"
        : "按原文保存，可在下方手动设置";
    }
    if (activeMode === "ledger") {
      if (ledgerTitle && ledgerValidAmount) {
        const cny =
          ledgerCurrency !== "CNY"
            ? ` ≈ ${formatCNY(toCNY(ledgerAmount, ledgerCurrency, rates))}`
            : "";
        return `${ledgerType === "income" ? "收入" : "支出"}「${ledgerTitle}」${formatMoney(
          ledgerAmount,
          ledgerCurrency
        )}${cny} · ${getLedgerCategoryMeta(ledgerCategory).label}`;
      }
      return "输入项目与金额即可快速记账（支持昨天/前天、#分类、美元/港币等外币）";
    }
    if (subName && subValidPrice) {
      const cny =
        subCurrency !== "CNY"
          ? ` ≈ ${formatCNY(toCNY(subPrice, subCurrency, rates))}`
          : "";
      return `订阅「${subName}」${formatMoney(subPrice, subCurrency)}${cny} ${
        BILLING_CYCLES[subCycle].label
      } · 下次 ${subDate}`;
    }
    return "输入服务名、价格与周期即可创建订阅（如 ChatGPT 20美元 每月5号）";
  })();

  const hasManualOverrides =
    activeMode === "task"
      ? Object.keys(taskManual).length > 0
      : activeMode === "ledger"
      ? Object.keys(ledgerManual).length > 0
      : Object.keys(subManual).length > 0;

  return (
    <div className="h-full w-full p-2.5 flex items-center justify-center bg-transparent">
      <form
        onSubmit={handleSubmit}
        onKeyDown={(event) => {
          if (event.key === "Escape" && !event.nativeEvent.isComposing) close();
        }}
        className={
          "w-full max-h-full rounded-[20px] border overflow-y-auto " +
          (isDark
            ? "bg-[#232327]/95 border-white/14 text-zinc-100 [color-scheme:dark]"
            : "bg-white/95 border-black/10 text-zinc-800")
        }
      >
        <fieldset disabled={saving} className="min-w-0">
          {/* Top Mode Bar */}
          <div
            data-tauri-drag-region
            className="px-4 pt-2.5 pb-1 flex items-center justify-between gap-2"
          >
            <div className="flex items-center gap-1">
              {(
                [
                  ["task", "待办", Sparkles, "#007AFF"],
                  ["ledger", "记账 /pay", Wallet, "#34C759"],
                  ["subscription", "订阅 /sub", CreditCard, "#AF52DE"],
                ] as const
              ).map(([mode, label, Icon, color]) => {
                const active = activeMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => switchMode(mode)}
                    className={`h-6 px-2.5 rounded-full text-[11px] font-medium flex items-center gap-1 transition-all cursor-pointer ${
                      active
                        ? "text-white shadow-xs"
                        : isDark
                        ? "bg-white/[0.06] text-zinc-400 hover:bg-white/12 hover:text-zinc-200"
                        : "bg-black/[0.045] text-zinc-500 hover:bg-black/8 hover:text-zinc-800"
                    }`}
                    style={active ? { backgroundColor: color } : undefined}
                  >
                    <Icon size={11} />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={close}
              title="关闭 (Esc)"
              className="h-6 px-1.5 rounded-md flex items-center gap-1 text-[11px] border border-current/15 opacity-70 hover:opacity-100 cursor-pointer"
            >
              Esc <X size={11} />
            </button>
          </div>

          {/* Main Input Row */}
          <div className="px-4 pt-1 pb-1 flex items-center gap-2.5">
            <span
              className="size-7 rounded-full text-white grid place-items-center shrink-0 transition-colors"
              style={{ backgroundColor: accentBg }}
            >
              {activeMode === "ledger" ? (
                <Wallet size={14} />
              ) : activeMode === "subscription" ? (
                <CreditCard size={14} />
              ) : batchTasks.length > 0 ? (
                <Layers size={14} />
              ) : (
                <Sparkles size={15} />
              )}
            </span>

            {batchTasks.length > 0 ? (
              <div className="flex-1 flex items-center justify-between gap-2 min-w-0">
                <span className="text-[14px] font-medium truncate">
                  已粘贴 {batchTasks.length} 条待办，回车即可批量添加
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setBatchRaw(null);
                    inputRef.current?.focus();
                  }}
                  className="text-[11.5px] text-[#007AFF] hover:underline cursor-pointer shrink-0"
                >
                  改为单条
                </button>
              </div>
            ) : (
              <input
                ref={inputRef}
                type="text"
                aria-label="速记输入"
                autoFocus
                value={title}
                onPaste={handlePaste}
                onChange={(event) => {
                  setTitle(event.target.value);
                  setNow(new Date());
                  setError("");
                }}
                placeholder={placeholder}
                className="min-w-0 flex-1 bg-transparent text-[15.5px] font-medium outline-none placeholder:text-zinc-400"
              />
            )}
          </div>

          <input
            type="text"
            value={notes}
            aria-label="备注"
            onChange={(event) => setNotes(event.target.value)}
            placeholder="补充备注（可选）"
            className="w-full h-6 pl-[54px] pr-4 bg-transparent text-[12.5px] outline-none opacity-80 placeholder:text-zinc-400"
          />

          {/* Smart Recognition Preview Bar */}
          <div className="h-8 flex items-center gap-2 px-4 text-[11.5px]">
            {activeMode === "task" && !batchRaw && (
              <button
                type="button"
                aria-label="智能识别"
                aria-pressed={smart}
                onClick={() => setSmart(!smart)}
                title={smart ? "关闭识别，保留输入原文" : "启用智能识别"}
                className={
                  "rounded-md px-2 py-0.5 font-medium cursor-pointer shrink-0 " +
                  (smart
                    ? isDark
                      ? "bg-sky-500/15 text-sky-300"
                      : "bg-[#007AFF]/10 text-blue-600"
                    : "bg-zinc-500/10")
                }
              >
                {smart ? (taskRecognized ? "保留原文" : "智能识别") : "开启识别"}
              </button>
            )}
            <span
              role={error ? "alert" : "status"}
              title={statusText}
              className={
                "flex-1 truncate " +
                (error
                  ? "text-red-500"
                  : activeMode !== "task" || taskRecognized || batchTasks.length > 0
                  ? "font-medium"
                  : "opacity-65")
              }
            >
              {statusText}
            </span>
            {hasManualOverrides && (
              <button
                type="button"
                onClick={() => {
                  if (activeMode === "task") setTaskManual({});
                  else if (activeMode === "ledger") setLedgerManual({});
                  else setSubManual({});
                }}
                className="cursor-pointer opacity-70 hover:opacity-100 shrink-0"
              >
                重置修改
              </button>
            )}
          </div>

          {/* Contextual Controls Footer */}
          <div
            className={
              "border-t px-4 py-2 space-y-1.5 " +
              (isDark
                ? "border-white/10 bg-white/[0.03]"
                : "border-black/[0.06] bg-zinc-50/80")
            }
          >
            {activeMode === "task" && (
              <>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setTaskManual({ ...taskManual, dueDate: dueDate === today ? null : today })
                    }
                    className={(dueDate === today ? selected : option) + " flex items-center gap-1"}
                    style={dueDate === today ? { backgroundColor: "#007AFF" } : undefined}
                  >
                    <Calendar size={12} /> 今天
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setTaskManual({
                        ...taskManual,
                        dueDate: dueDate === tomorrow ? null : tomorrow,
                      })
                    }
                    className={dueDate === tomorrow ? selected : option}
                    style={dueDate === tomorrow ? { backgroundColor: "#007AFF" } : undefined}
                  >
                    明天
                  </button>
                  <input
                    aria-label="到期日期"
                    type="date"
                    className={option + " w-[140px]"}
                    value={dueDate || ""}
                    onChange={(event) =>
                      setTaskManual({ ...taskManual, dueDate: event.target.value || null })
                    }
                  />
                  <input
                    aria-label="提醒时间"
                    type="time"
                    className={option + " w-[116px]"}
                    value={dueTime}
                    onChange={(event) =>
                      setTaskManual({
                        ...taskManual,
                        dueTime: event.target.value,
                        ...(!dueDate && event.target.value ? { dueDate: today } : {}),
                      })
                    }
                  />
                  <select
                    aria-label="重复频率"
                    className={option + " ml-auto w-[108px]"}
                    value={repeat}
                    onChange={(event) =>
                      setTaskManual({
                        ...taskManual,
                        repeat: event.target.value as TaskOverrides["repeat"],
                        ...(!dueDate && event.target.value !== "none" ? { dueDate: today } : {}),
                      })
                    }
                  >
                    {Object.entries(repeatLabels).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-1.5">
                  <select
                    aria-label="选择清单"
                    value={listId}
                    onChange={(event) =>
                      setTaskManual({ ...taskManual, listId: event.target.value })
                    }
                    className={option + " min-w-[110px] max-w-[205px] truncate"}
                  >
                    {lists.map((list) => (
                      <option key={list.id} value={list.id}>
                        {list.name}
                      </option>
                    ))}
                    {!lists.length && <option value="inbox">提醒事项</option>}
                  </select>
                  <button
                    type="button"
                    onClick={() => setFlagged(!flagged)}
                    title="标记旗标"
                    aria-pressed={flagged}
                    className={flagged ? selected : option}
                    style={flagged ? { backgroundColor: "#F78A00" } : undefined}
                  >
                    <Flag size={13} fill={flagged ? "currentColor" : "none"} />
                  </button>
                  <select
                    aria-label="优先级"
                    className={option}
                    value={priority}
                    onChange={(event) =>
                      setTaskManual({
                        ...taskManual,
                        priority: Number(event.target.value) as ReminderTask["priority"],
                      })
                    }
                  >
                    <option value={0}>无优先级</option>
                    <option value={1}>! 低</option>
                    <option value={2}>!! 中</option>
                    <option value={3}>!!! 高</option>
                  </select>
                  <button
                    type="submit"
                    disabled={!canSubmit}
                    className={
                      selected +
                      " ml-auto !px-4 flex items-center gap-1 font-medium disabled:opacity-45"
                    }
                    style={{ backgroundColor: "#007AFF" }}
                  >
                    {saving
                      ? "保存中"
                      : batchTasks.length > 0
                      ? `批量添加 ${batchTasks.length} 条`
                      : "添加"}{" "}
                    <CornerDownLeft size={12} />
                  </button>
                </div>
              </>
            )}

            {activeMode === "ledger" && (
              <>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setLedgerManual({
                        ...ledgerManual,
                        type: ledgerType === "expense" ? "income" : "expense",
                        category: undefined,
                      })
                    }
                    className={selected + " font-semibold shrink-0"}
                    style={{
                      backgroundColor: ledgerType === "income" ? "#34C759" : "#FF3B30",
                    }}
                  >
                    {ledgerType === "income" ? "收入 +" : "支出 -"}
                  </button>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    aria-label="金额"
                    placeholder="金额"
                    value={ledgerAmountStr}
                    onChange={(e) => setLedgerManual({ ...ledgerManual, amount: e.target.value })}
                    className={option + " w-[96px] tabular-nums font-semibold"}
                  />
                  <select
                    aria-label="币种"
                    value={ledgerCurrency}
                    onChange={(e) =>
                      setLedgerManual({
                        ...ledgerManual,
                        currency: e.target.value as CurrencyCode,
                      })
                    }
                    className={option + " w-[84px]"}
                  >
                    {CURRENCIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="账单分类"
                    value={ledgerCategory}
                    onChange={(e) =>
                      setLedgerManual({
                        ...ledgerManual,
                        category: e.target.value as LedgerCategory,
                      })
                    }
                    className={option + " flex-1 min-w-[96px]"}
                  >
                    {ledgerCategoryList.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    aria-label="记账日期"
                    value={ledgerDate}
                    onChange={(e) => setLedgerManual({ ...ledgerManual, date: e.target.value })}
                    className={option + " w-[134px]"}
                  />
                </div>
                <div className="flex items-center justify-between gap-2 text-[11.5px]">
                  <span className="opacity-65">
                    将同步写入「收支记账」，支持外币按当前实时汇率折算 CNY
                  </span>
                  <button
                    type="submit"
                    disabled={!canSubmit}
                    className={
                      selected +
                      " !px-4 flex items-center gap-1 font-medium disabled:opacity-45 shrink-0"
                    }
                    style={{ backgroundColor: "#34C759" }}
                  >
                    {saving ? "保存中" : "记一笔"} <CornerDownLeft size={12} />
                  </button>
                </div>
              </>
            )}

            {activeMode === "subscription" && (
              <>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    aria-label="订阅价格"
                    placeholder="价格"
                    value={subPriceStr}
                    onChange={(e) => setSubManual({ ...subManual, price: e.target.value })}
                    className={option + " w-[92px] tabular-nums font-semibold"}
                  />
                  <select
                    aria-label="订阅币种"
                    value={subCurrency}
                    onChange={(e) =>
                      setSubManual({ ...subManual, currency: e.target.value as CurrencyCode })
                    }
                    className={option + " w-[82px]"}
                  >
                    {CURRENCIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="扣费周期"
                    value={subCycle}
                    onChange={(e) =>
                      setSubManual({ ...subManual, cycle: e.target.value as BillingCycle })
                    }
                    className={option + " w-[88px]"}
                  >
                    {CYCLE_LIST.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    aria-label="下次扣费日"
                    value={subDate}
                    onChange={(e) =>
                      setSubManual({ ...subManual, nextBillingDate: e.target.value })
                    }
                    className={option + " w-[134px]"}
                  />
                  <select
                    aria-label="订阅分类"
                    value={subCategory}
                    onChange={(e) =>
                      setSubManual({
                        ...subManual,
                        category: e.target.value as SubscriptionCategory,
                      })
                    }
                    className={option + " flex-1 min-w-[92px]"}
                  >
                    {CATEGORY_LIST.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11.5px]">
                  <div className="flex items-center gap-3">
                    <label className="inline-flex items-center gap-1 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={subIncludeFirst}
                        onChange={(e) => setSubIncludeFirst(e.target.checked)}
                        className="accent-[#34C759]"
                      />
                      <span>计入首期并记账</span>
                    </label>
                    <label className="inline-flex items-center gap-1 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={subSyncTask}
                        onChange={(e) => setSubSyncTask(e.target.checked)}
                        className="accent-[#007AFF]"
                      />
                      <BellRing size={11} className="text-[#007AFF]" />
                      <span>同步待办提醒</span>
                    </label>
                  </div>
                  <button
                    type="submit"
                    disabled={!canSubmit}
                    className={
                      selected +
                      " !px-4 flex items-center gap-1 font-medium disabled:opacity-45 shrink-0"
                    }
                    style={{ backgroundColor: "#AF52DE" }}
                  >
                    {saving ? "保存中" : "添加订阅"} <CornerDownLeft size={12} />
                  </button>
                </div>
              </>
            )}
          </div>
        </fieldset>
      </form>
    </div>
  );
}
