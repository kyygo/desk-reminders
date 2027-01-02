import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRightLeft,
  BellRing,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Download,
  FileJson,
  FileSpreadsheet,
  Globe,
  ListFilter,
  PauseCircle,
  Pencil,
  PieChart,
  PlayCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  Wallet,
  X,
} from "lucide-react";
import { buildMonthGrid, formatShortDateLabel, parseISODate } from "../lib/dateUtils";
import {
  BILLING_CYCLES,
  CATEGORY_LIST,
  CURRENCIES,
  DEFAULT_EXCHANGE_RATES,
  SUBSCRIPTION_CATEGORIES,
  buildMonthBillingCalendar,
  daysUntilBilling,
  exportSubscriptionsCSV,
  exportSubscriptionsICS,
  exportSubscriptionsJSON,
  fetchLiveExchangeRates,
  formatCNY,
  formatDaysRemaining,
  formatMoney,
  formatRatesUpdatedAt,
  monthlyCNY,
  parseImportedSubscriptionsJSON,
  resolveExchangeRates,
  spentCNY,
  spentOriginal,
  subscriptionTaskSourceKey,
  summarizeByCategory,
  summarizeSubscriptions,
  summarizeUpcomingMonths,
  toCNY,
  triggerDownload,
  yearlyCNY,
} from "../lib/subscriptions";
import type {
  ReminderTask,
  Subscription,
  SubscriptionCategory,
  SubscriptionStatus,
} from "../types/todo";
import { SubscriptionModal, type SubscriptionDraft } from "./SubscriptionModal";

type SubTab = "list" | "calendar" | "stats";

interface SubscriptionViewProps {
  subscriptions: Subscription[];
  tasks: ReminderTask[];
  exchangeRates?: Record<string, number>;
  exchangeRatesUpdatedAt?: number | null;
  clock: string;
  isDark: boolean;
  compact?: boolean;
  onAddSubscription: (draft: SubscriptionDraft) => void;
  onUpdateSubscription: (id: string, draft: SubscriptionDraft) => void;
  onDeleteSubscription: (id: string) => void;
  onToggleSubscriptionStatus: (id: string, status: SubscriptionStatus) => void;
  onRenewSubscription: (id: string) => void;
  onSyncSubscriptionToTask: (sub: Subscription) => void;
  onImportSubscriptions: (
    incoming: Subscription[],
    rates?: Record<string, number>
  ) => void;
  onUpdateExchangeRates: (rates: Record<string, number>, updatedAt?: number | null) => void;
  onShowBanner: (msg: string) => void;
}

const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"];

export function SubscriptionView({
  subscriptions,
  tasks,
  exchangeRates,
  exchangeRatesUpdatedAt,
  clock,
  isDark,
  compact = false,
  onAddSubscription,
  onUpdateSubscription,
  onDeleteSubscription,
  onToggleSubscriptionStatus,
  onRenewSubscription,
  onSyncSubscriptionToTask,
  onImportSubscriptions,
  onUpdateExchangeRates,
  onShowBanner,
}: SubscriptionViewProps) {
  const [activeTab, setActiveTab] = useState<SubTab>("list");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<SubscriptionCategory | "all">("all");
  const [statusFilter, setStatusFilter] = useState<SubscriptionStatus | "all">("all");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingSub, setEditingSub] = useState<Subscription | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [ratesOpen, setRatesOpen] = useState(false);
  const [draftRates, setDraftRates] = useState<Record<string, string>>({});
  const [fetchingRates, setFetchingRates] = useState(false);
  const [rateSourceLabel, setRateSourceLabel] = useState<string>("");
  const [ioMenuOpen, setIoMenuOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Horizontal pill strip scroll for category filter (wheel + drag, matching WidgetView)
  const catPillsRef = useRef<HTMLDivElement | null>(null);
  const suppressCatClickRef = useRef(false);
  const [draggingCats, setDraggingCats] = useState(false);

  useEffect(() => {
    if (activeTab !== "list") return;
    const el = catPillsRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        el.scrollLeft += e.deltaY * 0.85;
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [activeTab]);

  const handleCatPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const el = catPillsRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    const startX = e.clientX;
    const startScroll = el.scrollLeft;
    let moved = false;
    suppressCatClickRef.current = false;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      if (!moved && Math.abs(dx) >= 5) {
        moved = true;
        setDraggingCats(true);
      }
      if (moved) el.scrollLeft = startScroll - dx;
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      if (moved) {
        suppressCatClickRef.current = true;
        window.setTimeout(() => {
          suppressCatClickRef.current = false;
        }, 80);
      }
      setDraggingCats(false);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  // Calendar state
  const todayDate = useMemo(() => parseISODate(clock), [clock]);
  const [calYear, setCalYear] = useState(() => todayDate.getFullYear());
  const [calMonth, setCalMonth] = useState(() => todayDate.getMonth());
  const [selectedCalDate, setSelectedCalDate] = useState<string>(clock);

  const rates = useMemo(() => resolveExchangeRates(exchangeRates), [exchangeRates]);
  const formattedRateTime = useMemo(
    () => formatRatesUpdatedAt(exchangeRatesUpdatedAt),
    [exchangeRatesUpdatedAt]
  );

  const syncedSubIds = useMemo(() => {
    const set = new Set<string>();
    for (const t of tasks) {
      if (!t.completed && t.sourceKey?.startsWith("sub:")) {
        set.add(t.sourceKey.slice(4));
      }
    }
    return set;
  }, [tasks]);

  const overview = useMemo(
    () => summarizeSubscriptions(subscriptions, rates, clock),
    [subscriptions, rates, clock]
  );

  const categoryStats = useMemo(
    () => summarizeByCategory(subscriptions, rates),
    [subscriptions, rates]
  );

  const cashflowBars = useMemo(
    () => summarizeUpcomingMonths(subscriptions, rates, clock, 6),
    [subscriptions, rates, clock]
  );

  const monthCalendar = useMemo(
    () => buildMonthBillingCalendar(subscriptions, calYear, calMonth, rates),
    [subscriptions, calYear, calMonth, rates]
  );

  const calendarCells = useMemo(
    () => buildMonthGrid(calYear, calMonth),
    [calYear, calMonth]
  );

  const filteredSubs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return subscriptions
      .filter((s) => {
        if (categoryFilter !== "all" && s.category !== categoryFilter) return false;
        if (statusFilter !== "all" && s.status !== statusFilter) return false;
        if (q) {
          const catLabel = SUBSCRIPTION_CATEGORIES[s.category]?.label ?? "";
          if (
            !s.name.toLowerCase().includes(q) &&
            !s.notes.toLowerCase().includes(q) &&
            !catLabel.toLowerCase().includes(q)
          ) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => {
        const rank = (st: SubscriptionStatus) => (st === "active" ? 0 : st === "paused" ? 1 : 2);
        const rDiff = rank(a.status) - rank(b.status);
        if (rDiff !== 0) return rDiff;
        return daysUntilBilling(a.nextBillingDate, clock) - daysUntilBilling(b.nextBillingDate, clock);
      });
  }, [subscriptions, categoryFilter, statusFilter, search, clock]);

  const topSubscriptions = useMemo(() => {
    return subscriptions
      .filter((s) => s.status === "active" || spentOriginal(s) > 0)
      .map((s) => ({
        sub: s,
        monthly: s.status === "active" ? monthlyCNY(s, rates) : 0,
        yearly: s.status === "active" ? yearlyCNY(s, rates) : 0,
        spent: spentCNY(s, rates),
      }))
      .sort((a, b) => b.yearly - a.yearly || b.spent - a.spent)
      .slice(0, 5);
  }, [subscriptions, rates]);

  const openRatesEditor = () => {
    const next: Record<string, string> = {};
    for (const c of CURRENCIES) {
      if (c.code !== "CNY") next[c.code] = String(rates[c.code]);
    }
    setDraftRates(next);
    setIoMenuOpen(false);
    setRatesOpen(true);
  };

  const handleFetchLiveRates = async () => {
    if (fetchingRates) return;
    setFetchingRates(true);
    try {
      const live = await fetchLiveExchangeRates();
      const nextDraft: Record<string, string> = {};
      for (const c of CURRENCIES) {
        if (c.code !== "CNY") {
          nextDraft[c.code] = String(live.rates[c.code] ?? rates[c.code]);
        }
      }
      setDraftRates(nextDraft);
      setRateSourceLabel(live.source);
      onUpdateExchangeRates(live.rates, live.updatedAt);
      onShowBanner(
        `实时汇率已更新（1 USD ≈ ¥${live.rates.USD?.toFixed(3) ?? rates.USD.toFixed(3)}）`
      );
    } catch (err) {
      onShowBanner(err instanceof Error ? err.message : "实时汇率更新失败");
    } finally {
      setFetchingRates(false);
    }
  };

  const saveRates = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned: Record<string, number> = {};
    for (const c of CURRENCIES) {
      if (c.code === "CNY") continue;
      const v = Number(draftRates[c.code]);
      if (!Number.isFinite(v) || v <= 0) {
        onShowBanner(`${c.code} 汇率必须是大于 0 的数字`);
        return;
      }
      cleaned[c.code] = v;
    }
    onUpdateExchangeRates(cleaned, Date.now());
    setRatesOpen(false);
    onShowBanner("自定义汇率已保存");
  };

  const resetRates = () => {
    const defaults: Record<string, string> = {};
    for (const c of CURRENCIES) {
      if (c.code !== "CNY") defaults[c.code] = String(DEFAULT_EXCHANGE_RATES[c.code]);
    }
    setDraftRates(defaults);
    setRateSourceLabel("");
    onUpdateExchangeRates({}, null);
    onShowBanner("已恢复默认参考汇率");
  };

  const handleExportICS = () => {
    setIoMenuOpen(false);
    if (overview.activeCount === 0) {
      onShowBanner("暂无生效中的订阅可导出");
      return;
    }
    const content = exportSubscriptionsICS(subscriptions, rates);
    triggerDownload(
      `desk-reminders-subscriptions-${clock}.ics`,
      content,
      "text/calendar;charset=utf-8"
    );
    onShowBanner("已导出 .ics 日历文件，可导入系统或手机日历");
  };

  const handleExportCSV = () => {
    setIoMenuOpen(false);
    if (subscriptions.length === 0) {
      onShowBanner("暂无订阅数据可导出");
      return;
    }
    const content = exportSubscriptionsCSV(subscriptions, rates);
    triggerDownload(
      `desk-reminders-subscriptions-${clock}.csv`,
      content,
      "text/csv;charset=utf-8"
    );
    onShowBanner("已导出 CSV 表格");
  };

  const handleExportJSON = () => {
    setIoMenuOpen(false);
    const content = exportSubscriptionsJSON(
      subscriptions,
      exchangeRates,
      exchangeRatesUpdatedAt
    );
    triggerDownload(
      `desk-reminders-subscriptions-${clock}.json`,
      content,
      "application/json;charset=utf-8"
    );
    onShowBanner("已导出 JSON 备份");
  };

  const handleImportFile = async (file: File) => {
    try {
      const text = await file.text();
      const { subscriptions: imported, exchangeRates: importedRates, skipped } =
        parseImportedSubscriptionsJSON(text);
      if (imported.length === 0) {
        onShowBanner("未找到可导入的有效订阅记录");
        return;
      }
      onImportSubscriptions(imported, importedRates);
      onShowBanner(
        skipped > 0
          ? `已导入 ${imported.length} 条订阅（跳过 ${skipped} 条无效记录）`
          : `成功导入 ${imported.length} 条订阅`
      );
    } catch (err) {
      onShowBanner(err instanceof Error ? err.message : "导入失败");
    }
  };

  const goPrevMonth = () => {
    if (calMonth === 0) {
      setCalYear((y) => y - 1);
      setCalMonth(11);
    } else {
      setCalMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (calMonth === 11) {
      setCalYear((y) => y + 1);
      setCalMonth(0);
    } else {
      setCalMonth((m) => m + 1);
    }
  };

  const goTodayMonth = () => {
    setCalYear(todayDate.getFullYear());
    setCalMonth(todayDate.getMonth());
    setSelectedCalDate(clock);
  };

  const muted = isDark ? "text-zinc-400" : "text-zinc-500";
  const cardCls = isDark
    ? "bg-white/[0.05] border-white/8"
    : "bg-black/[0.025] border-black/[0.06]";
  const btnGhost = isDark
    ? "bg-white/[0.07] hover:bg-white/12 text-zinc-200 border-white/8"
    : "bg-black/[0.045] hover:bg-black/[0.08] text-zinc-700 border-transparent";

  // SVG Donut chart segments
  const donutSegments = useMemo(() => {
    const r = 42;
    const circumference = 2 * Math.PI * r;
    let offset = 0;
    return categoryStats.map((item) => {
      const length = (item.share / 100) * circumference;
      const seg = {
        ...item,
        dashArray: `${Math.max(2, length)} ${circumference}`,
        dashOffset: -offset,
      };
      offset += length;
      return seg;
    });
  }, [categoryStats]);

  const maxCashflow = useMemo(
    () => Math.max(1, ...cashflowBars.map((b) => b.totalCNY)),
    [cashflowBars]
  );

  const selectedDaySubs = monthCalendar.byDate[selectedCalDate] ?? [];
  const monthAgendaList = useMemo(() => {
    return Object.entries(monthCalendar.byDate)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([iso, items]) => ({
        iso,
        items,
        totalCNY: items.reduce((acc, s) => acc + toCNY(s.price, s.currency, rates), 0),
      }));
  }, [monthCalendar.byDate, rates]);

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden relative">
      {/* Hidden JSON Import Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => {
          const f = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (f) void handleImportFile(f);
        }}
      />

      {/* Header */}
      <div className={`${compact ? "px-3.5 pt-0.5 pb-2" : "px-5 pt-1.5 pb-2.5"} shrink-0`}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h1
              className={`${
                compact ? "text-[20px]" : "text-[22px]"
              } font-bold tracking-tight leading-none text-[#AF52DE] flex items-center gap-1.5`}
            >
              <CreditCard size={compact ? 18 : 20} strokeWidth={2.2} />
              订阅雷达
            </h1>
            <div className={`text-[11px] mt-1 flex items-center gap-1.5 flex-wrap ${muted}`}>
              <span className="truncate">
                {overview.activeCount} 项生效
                {overview.pausedCount > 0 ? ` · ${overview.pausedCount} 项暂停` : ""}
                {formattedRateTime ? ` · 汇率 ${formattedRateTime.slice(5)}` : " · 默认参考汇率"}
              </span>
              <button
                type="button"
                disabled={fetchingRates}
                onClick={() => void handleFetchLiveRates()}
                title="联网获取最新实时汇率（CNY 基准）"
                className="inline-flex items-center gap-0.5 text-[10.5px] text-[#007AFF] hover:underline disabled:opacity-50 cursor-pointer shrink-0"
              >
                <RefreshCw size={10} className={fetchingRates ? "animate-spin" : ""} />
                {fetchingRates ? "更新中…" : "实时更新"}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={openRatesEditor}
              title={
                formattedRateTime
                  ? `管理多币种汇率（上次更新：${formattedRateTime}）`
                  : "获取实时汇率或手动设置汇率"
              }
              className={`h-7 px-2 rounded-xl text-[11.5px] font-medium border flex items-center gap-1 cursor-pointer transition-colors ${btnGhost}`}
            >
              <ArrowRightLeft size={12} />
              {!compact && <span>汇率</span>}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setIoMenuOpen((v) => !v)}
                title="导出日历提醒 (.ics)、CSV 或 JSON 备份"
                className={`h-7 px-2 rounded-xl text-[11.5px] font-medium border flex items-center gap-1 cursor-pointer transition-colors ${btnGhost}`}
              >
                <Download size={12} />
                {!compact && <span>导入/导出</span>}
              </button>

              {ioMenuOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setIoMenuOpen(false)} />
                  <div
                    className={`absolute right-0 top-8 z-40 w-48 rounded-2xl border p-1.5 shadow-xl text-[12px] animate-fade-up ${
                      isDark
                        ? "bg-[#2C2C32] border-white/12 text-zinc-100"
                        : "bg-white border-black/10 text-zinc-700"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={handleExportICS}
                      className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-left cursor-pointer ${
                        isDark ? "hover:bg-white/10" : "hover:bg-black/[0.05]"
                      }`}
                    >
                      <CalendarPlus size={13.5} className="text-[#5856D6]" />
                      导出日历提醒 (.ics)
                    </button>
                    <button
                      type="button"
                      onClick={handleExportCSV}
                      className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-left cursor-pointer ${
                        isDark ? "hover:bg-white/10" : "hover:bg-black/[0.05]"
                      }`}
                    >
                      <FileSpreadsheet size={13.5} className="text-[#34C759]" />
                      导出表格 (.csv)
                    </button>
                    <button
                      type="button"
                      onClick={handleExportJSON}
                      className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-left cursor-pointer ${
                        isDark ? "hover:bg-white/10" : "hover:bg-black/[0.05]"
                      }`}
                    >
                      <FileJson size={13.5} className="text-[#007AFF]" />
                      导出完整备份 (.json)
                    </button>
                    <div
                      className={`my-1 border-t ${
                        isDark ? "border-white/10" : "border-black/[0.06]"
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setIoMenuOpen(false);
                        fileInputRef.current?.click();
                      }}
                      className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-left cursor-pointer ${
                        isDark ? "hover:bg-white/10" : "hover:bg-black/[0.05]"
                      }`}
                    >
                      <Upload size={13.5} className="text-[#FF9500]" />
                      从 JSON 导入订阅
                    </button>
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setEditingSub(null);
                setModalOpen(true);
              }}
              className="h-7 px-2.5 rounded-xl text-[11.5px] font-semibold text-white bg-[#AF52DE] hover:bg-[#9B3FD0] flex items-center gap-1 cursor-pointer shadow-xs transition-colors"
            >
              <Plus size={13} strokeWidth={2.5} />
              <span>{compact ? "添加" : "添加订阅"}</span>
            </button>
          </div>
        </div>

        {/* KPI Summary Cards */}
        <div
          className={`grid ${
            compact ? "grid-cols-3" : "grid-cols-4"
          } gap-2 mt-2.5 tabular-nums`}
        >
          <div className={`rounded-2xl border ${compact ? "px-2.5 py-2" : "px-3 py-2"} ${cardCls}`}>
            <div className={`text-[10.5px] font-medium ${muted}`}>月均折合</div>
            <div
              className={`${
                compact ? "text-[15px]" : "text-[17px]"
              } font-bold tracking-tight mt-0.5 text-[#AF52DE] truncate`}
            >
              {formatCNY(overview.monthlyTotalCNY, compact)}
            </div>
          </div>

          <div className={`rounded-2xl border ${compact ? "px-2.5 py-2" : "px-3 py-2"} ${cardCls}`}>
            <div className={`text-[10.5px] font-medium ${muted}`}>年度预计</div>
            <div
              className={`${
                compact ? "text-[15px]" : "text-[17px]"
              } font-bold tracking-tight mt-0.5 truncate`}
            >
              {formatCNY(overview.yearlyTotalCNY, compact)}
            </div>
          </div>

          <div
            className={`rounded-2xl border ${compact ? "px-2.5 py-2" : "px-3 py-2"} ${cardCls}`}
            title="全部订阅历史累计已支出总金额（折合人民币）"
          >
            <div className={`text-[10.5px] font-medium flex items-center gap-1 ${muted}`}>
              <Wallet size={10.5} className="text-[#34C759] shrink-0" />
              <span className="truncate">累计已支出</span>
            </div>
            <div
              className={`${
                compact ? "text-[15px]" : "text-[17px]"
              } font-bold tracking-tight mt-0.5 text-[#34C759] truncate`}
            >
              {formatCNY(overview.totalSpentCNY, compact)}
            </div>
            {!compact && (
              <div className={`text-[10px] mt-0.5 ${muted}`}>
                共记 {overview.totalBillingCount} 期扣费
              </div>
            )}
          </div>

          {!compact && (
            <div className={`rounded-2xl border px-3 py-2 ${cardCls}`}>
              <div className={`text-[10.5px] font-medium ${muted}`}>近期续费预警</div>
              {overview.nextUpcoming ? (
                <div className="mt-0.5 flex items-baseline justify-between gap-1">
                  <span className="text-[12.5px] font-semibold truncate">
                    {overview.nextUpcoming.sub.name}
                  </span>
                  <span
                    className={`text-[10.5px] font-semibold shrink-0 ${
                      overview.nextUpcoming.days <= 3 ? "text-[#FF3B30]" : "text-[#FF9500]"
                    }`}
                  >
                    {formatDaysRemaining(overview.nextUpcoming.days).text}
                  </span>
                </div>
              ) : (
                <div className={`text-[12px] mt-1 ${muted}`}>暂无扣费计划</div>
              )}
              {overview.dueSoon.length > 0 && (
                <div className={`text-[10px] mt-0.5 ${muted}`}>
                  近期 {overview.dueSoon.length} 项待续费
                </div>
              )}
            </div>
          )}
        </div>

        {/* Due Soon Banner */}
        {overview.dueSoon.length > 0 && (
          <div
            className={`mt-2 px-3 py-1.5 rounded-xl border flex items-center gap-2 text-[11.5px] ${
              isDark
                ? "bg-[#FF9500]/12 border-[#FF9500]/25 text-orange-200"
                : "bg-[#FF9500]/10 border-[#FF9500]/25 text-orange-800"
            }`}
          >
            <AlertTriangle size={13} className="text-[#FF9500] shrink-0" />
            <span className="truncate flex-1">
              即将扣费：
              {overview.dueSoon
                .slice(0, 2)
                .map(({ sub, days }) => `${sub.name}（${formatDaysRemaining(days).text}）`)
                .join("、")}
              {overview.dueSoon.length > 2 ? ` 等 ${overview.dueSoon.length} 项` : ""}
            </span>
            <button
              type="button"
              onClick={() => onRenewSubscription(overview.dueSoon[0].sub.id)}
              className="shrink-0 px-2 py-0.5 rounded-lg bg-[#FF9500] text-white text-[10.5px] font-semibold hover:opacity-90 cursor-pointer"
              title="记录本期已扣费并将下次扣费日顺延一周期"
            >
              确认续费
            </button>
          </div>
        )}

        {/* Segmented Control */}
        <div
          className={`mt-2.5 grid grid-cols-3 p-0.5 rounded-xl text-[12px] font-medium ${
            isDark ? "bg-white/[0.07]" : "bg-black/[0.05]"
          }`}
        >
          {(
            [
              ["list", "订阅清单", ListFilter],
              ["calendar", "扣费日历", CalendarDays],
              ["stats", "支出统计", PieChart],
            ] as const
          ).map(([id, label, Icon]) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`py-1.5 rounded-[10px] flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  active
                    ? isDark
                      ? "bg-[#3A3A40] text-white shadow-xs"
                      : "bg-white text-zinc-900 shadow-xs"
                    : muted
                }`}
              >
                <Icon size={13} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Scrollable Content */}
      <div className={`flex-1 overflow-y-auto ${compact ? "px-3.5" : "px-5"} pb-4`}>
        {/* TAB 1: LIST */}
        {activeTab === "list" && (
          <div className="space-y-2.5">
            {/* Search & Filters */}
            <div className="flex flex-wrap items-center gap-1.5">
              <div
                className={`flex-1 min-w-[140px] flex items-center gap-1.5 px-2.5 h-7 rounded-xl border ${
                  isDark
                    ? "bg-white/[0.05] border-white/8 focus-within:border-[#AF52DE]"
                    : "bg-black/[0.035] border-transparent focus-within:bg-white focus-within:border-[#AF52DE]/60"
                }`}
              >
                <Search size={12} className={muted} />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="筛选订阅名称或备注…"
                  className="flex-1 bg-transparent text-[12px] outline-none min-w-0"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    className="opacity-60 hover:opacity-100 cursor-pointer"
                  >
                    <X size={11} />
                  </button>
                )}
              </div>

              <select
                value={statusFilter}
                aria-label="筛选状态"
                onChange={(e) => setStatusFilter(e.target.value as SubscriptionStatus | "all")}
                className={`h-7 px-2 rounded-xl text-[11.5px] border outline-none cursor-pointer ${
                  isDark
                    ? "bg-white/[0.06] border-white/8 text-zinc-200"
                    : "bg-black/[0.04] border-transparent text-zinc-700"
                }`}
              >
                <option value="all" className={isDark ? "bg-zinc-800" : "bg-white"}>
                  全部状态
                </option>
                <option value="active" className={isDark ? "bg-zinc-800" : "bg-white"}>
                  生效中
                </option>
                <option value="paused" className={isDark ? "bg-zinc-800" : "bg-white"}>
                  已暂停
                </option>
                <option value="cancelled" className={isDark ? "bg-zinc-800" : "bg-white"}>
                  已取消
                </option>
              </select>
            </div>

            {/* Category Filter Pills (Wheel + Drag horizontal scroll) */}
            <div
              ref={catPillsRef}
              onPointerDown={handleCatPointerDown}
              onClickCapture={(e) => {
                if (suppressCatClickRef.current) {
                  e.preventDefault();
                  e.stopPropagation();
                }
              }}
              title="支持鼠标滚轮横向滚动或按住拖动"
              className={`flex items-center gap-1 overflow-x-auto no-scrollbar select-none ${
                draggingCats ? "cursor-grabbing" : "cursor-grab"
              }`}
            >
              <button
                type="button"
                draggable={false}
                onClick={() => setCategoryFilter("all")}
                className={`shrink-0 px-2.5 py-0.5 rounded-full text-[11px] font-medium cursor-pointer transition-colors ${
                  categoryFilter === "all"
                    ? "bg-[#AF52DE] text-white"
                    : isDark
                    ? "bg-white/[0.06] text-zinc-300 hover:bg-white/12"
                    : "bg-black/[0.045] text-zinc-600 hover:bg-black/8"
                }`}
              >
                全部分类
              </button>
              {CATEGORY_LIST.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  draggable={false}
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`shrink-0 px-2.5 py-0.5 rounded-full text-[11px] font-medium cursor-pointer transition-colors flex items-center gap-1 ${
                    categoryFilter === cat.id
                      ? "text-white"
                      : isDark
                      ? "bg-white/[0.06] text-zinc-300 hover:bg-white/12"
                      : "bg-black/[0.045] text-zinc-600 hover:bg-black/8"
                  }`}
                  style={categoryFilter === cat.id ? { backgroundColor: cat.color } : undefined}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {/* Empty State */}
            {filteredSubs.length === 0 ? (
              <div
                className={`rounded-2xl border py-10 px-4 text-center flex flex-col items-center justify-center ${cardCls}`}
              >
                <CreditCard size={28} className={`mb-2 opacity-40 ${muted}`} />
                <p className="text-[13px] font-semibold">
                  {subscriptions.length === 0 ? "还没有记录任何订阅" : "没有符合筛选条件的订阅"}
                </p>
                <p className={`text-[11.5px] mt-1 max-w-[280px] ${muted}`}>
                  {subscriptions.length === 0
                    ? "记录视频会员、AI 工具、云服务和域名续费，自动折算月均开销、追踪累计已支出并提前预警。"
                    : "尝试清空搜索词或切换分类筛选。"}
                </p>
                {subscriptions.length === 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSub(null);
                      setModalOpen(true);
                    }}
                    className="mt-3 px-3.5 py-1.5 rounded-xl bg-[#AF52DE] text-white text-[12px] font-semibold hover:bg-[#9B3FD0] cursor-pointer flex items-center gap-1"
                  >
                    <Plus size={13} /> 添加第一条订阅
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {filteredSubs.map((sub) => {
                  const days = daysUntilBilling(sub.nextBillingDate, clock);
                  const remain = formatDaysRemaining(days);
                  const cat = SUBSCRIPTION_CATEGORIES[sub.category] ?? SUBSCRIPTION_CATEGORIES.other;
                  const cycleMeta = BILLING_CYCLES[sub.cycle];
                  const convertedSingle = toCNY(sub.price, sub.currency, rates);
                  const itemSpentOrig = spentOriginal(sub);
                  const itemSpentCNY = spentCNY(sub, rates);
                  const itemCount = Math.max(0, Math.round(sub.billingCount ?? 0));
                  const isSynced = syncedSubIds.has(sub.id);
                  const isInactive = sub.status !== "active";

                  const badgeColor =
                    isInactive
                      ? isDark
                        ? "bg-white/8 text-zinc-400"
                        : "bg-black/[0.06] text-zinc-500"
                      : remain.urgency === "overdue" || remain.urgency === "urgent"
                      ? "bg-[#FF3B30]/14 text-[#FF3B30]"
                      : remain.urgency === "soon"
                      ? "bg-[#FF9500]/16 text-[#FF9500]"
                      : isDark
                      ? "bg-white/8 text-zinc-300"
                      : "bg-black/[0.05] text-zinc-600";

                  return (
                    <div
                      key={sub.id}
                      className={`group rounded-2xl border px-3 py-2.5 transition-all ${
                        isInactive ? "opacity-65" : ""
                      } ${
                        isDark
                          ? "bg-white/[0.045] hover:bg-white/[0.07] border-white/8"
                          : "bg-white/90 hover:bg-white border-black/[0.06] shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        {/* Brand Avatar */}
                        <div
                          className="w-9 h-9 rounded-xl flex items-center justify-center text-white font-bold text-[14px] shrink-0 shadow-xs"
                          style={{ backgroundColor: sub.color || cat.color }}
                        >
                          {sub.name.slice(0, 1).toUpperCase()}
                        </div>

                        {/* Info */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[13.5px] font-semibold truncate">{sub.name}</span>
                            <span
                              className="text-[10px] px-1.5 py-0.5 rounded-md font-medium shrink-0"
                              style={{
                                backgroundColor: cat.color + "1A",
                                color: cat.color,
                              }}
                            >
                              {cat.label}
                            </span>
                            {sub.status === "paused" && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-zinc-500/15 text-zinc-400">
                                已暂停
                              </span>
                            )}
                            {sub.status === "cancelled" && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-red-500/15 text-red-400">
                                已取消
                              </span>
                            )}
                            {sub.status === "active" && sub.autoRenew && (
                              <span
                                className={`text-[10px] px-1.5 py-0.5 rounded-md ${
                                  isDark ? "bg-white/8 text-zinc-400" : "bg-black/[0.05] text-zinc-500"
                                }`}
                              >
                                自动续费
                              </span>
                            )}
                            {isSynced && (
                              <span
                                title="已同步到待办提醒"
                                className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded-md bg-[#007AFF]/12 text-[#007AFF]"
                              >
                                <BellRing size={9.5} /> 已提醒
                              </span>
                            )}
                          </div>

                          <div className={`text-[11px] mt-0.5 flex items-center gap-2 flex-wrap ${muted}`}>
                            <span className="tabular-nums">
                              下次：{formatShortDateLabel(sub.nextBillingDate)} ({sub.nextBillingDate})
                            </span>
                            <span
                              className={`inline-flex items-center gap-0.5 tabular-nums font-medium ${
                                itemSpentOrig > 0 ? "text-[#34C759]" : muted
                              }`}
                            >
                              <Wallet size={10} />
                              已支出 {formatMoney(itemSpentOrig, sub.currency)}
                              {sub.currency !== "CNY" && itemSpentOrig > 0
                                ? ` (≈ ${formatCNY(itemSpentCNY)})`
                                : ""}
                              {itemCount > 0 ? ` · ${itemCount}期` : ""}
                            </span>
                            {sub.notes && <span className="truncate">· {sub.notes}</span>}
                          </div>
                        </div>

                        {/* Price & Countdown */}
                        <div className="text-right shrink-0 tabular-nums">
                          <div className="text-[14px] font-bold leading-tight">
                            {formatMoney(sub.price, sub.currency)}
                            <span className={`text-[10.5px] font-normal ${muted}`}>
                              {cycleMeta.shortLabel}
                            </span>
                          </div>
                          {sub.currency !== "CNY" && (
                            <div className={`text-[10.5px] ${muted}`}>
                              ≈ {formatCNY(convertedSingle)}
                            </div>
                          )}
                          <div className="mt-1">
                            <span
                              className={`inline-block text-[10.5px] font-semibold px-1.5 py-0.5 rounded-md ${badgeColor}`}
                            >
                              {sub.status === "active"
                                ? remain.text
                                : sub.status === "paused"
                                ? "暂停中"
                                : "已退订"}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Quick Action Strip */}
                      <div
                        className={`mt-2 pt-1.5 border-t flex items-center justify-between gap-1 text-[11px] ${
                          isDark ? "border-white/6" : "border-black/[0.05]"
                        }`}
                      >
                        <div className="flex items-center gap-1 flex-wrap">
                          {sub.status === "active" && (
                            <button
                              type="button"
                              onClick={() => onRenewSubscription(sub.id)}
                              title="确认本期已扣费，累加已支出金额并推算下个扣费日"
                              className={`px-2 py-0.5 rounded-lg flex items-center gap-1 font-medium cursor-pointer transition-colors ${
                                isDark
                                  ? "bg-[#34C759]/15 text-[#34C759] hover:bg-[#34C759]/25"
                                  : "bg-[#34C759]/12 text-[#248A3D] hover:bg-[#34C759]/20"
                              }`}
                            >
                              <RefreshCw size={10.5} />
                              确认续费
                            </button>
                          )}

                          {sub.status === "active" && (
                            <button
                              type="button"
                              onClick={() => onSyncSubscriptionToTask(sub)}
                              title="生成或更新关联的待办提醒（支持系统通知）"
                              className={`px-2 py-0.5 rounded-lg flex items-center gap-1 font-medium cursor-pointer transition-colors ${
                                isDark
                                  ? "bg-[#007AFF]/15 text-[#5AC8FA] hover:bg-[#007AFF]/25"
                                  : "bg-[#007AFF]/10 text-[#007AFF] hover:bg-[#007AFF]/18"
                              }`}
                            >
                              <BellRing size={10.5} />
                              {isSynced ? "更新待办" : "同步待办"}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              onToggleSubscriptionStatus(
                                sub.id,
                                sub.status === "active" ? "paused" : "active"
                              )
                            }
                            className={`px-2 py-0.5 rounded-lg flex items-center gap-1 cursor-pointer transition-colors ${
                              isDark
                                ? "hover:bg-white/10 text-zinc-300"
                                : "hover:bg-black/[0.06] text-zinc-600"
                            }`}
                          >
                            {sub.status === "active" ? (
                              <>
                                <PauseCircle size={11} /> 暂停
                              </>
                            ) : (
                              <>
                                <PlayCircle size={11} /> 恢复
                              </>
                            )}
                          </button>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSub(sub);
                              setModalOpen(true);
                            }}
                            title="编辑订阅（可修改已支出金额）"
                            className={`w-6 h-6 rounded-lg flex items-center justify-center cursor-pointer ${
                              isDark
                                ? "hover:bg-white/10 text-zinc-400"
                                : "hover:bg-black/[0.06] text-zinc-500"
                            }`}
                          >
                            <Pencil size={11.5} />
                          </button>
                          {confirmDeleteId === sub.id ? (
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteSubscription(sub.id);
                                setConfirmDeleteId(null);
                              }}
                              onMouseLeave={() => setConfirmDeleteId(null)}
                              className="px-2 h-6 rounded-lg bg-[#FF3B30] text-white text-[10.5px] font-semibold cursor-pointer"
                            >
                              确认删除
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(sub.id)}
                              title="删除订阅"
                              className={`w-6 h-6 rounded-lg flex items-center justify-center cursor-pointer ${
                                isDark
                                  ? "hover:bg-red-500/20 text-zinc-400 hover:text-red-400"
                                  : "hover:bg-red-500/10 text-zinc-400 hover:text-red-500"
                              }`}
                            >
                              <Trash2 size={11.5} />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: BILLING CALENDAR */}
        {activeTab === "calendar" && (
          <div className="space-y-3">
            <div className={`rounded-2xl border p-3 ${cardCls}`}>
              {/* Month Navigation */}
              <div className="flex items-center justify-between mb-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-[14px] font-bold tabular-nums">
                    {calYear}年{calMonth + 1}月
                  </span>
                  <span
                    className={`text-[11px] px-2 py-0.5 rounded-full font-medium tabular-nums ${
                      isDark ? "bg-[#AF52DE]/20 text-purple-300" : "bg-[#AF52DE]/12 text-[#AF52DE]"
                    }`}
                  >
                    本月预计 {formatCNY(monthCalendar.monthTotalCNY)} · {monthCalendar.occurrenceCount} 笔
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={goTodayMonth}
                    className="px-2 py-0.5 rounded-lg text-[11px] font-medium text-[#007AFF] hover:bg-[#007AFF]/10 cursor-pointer"
                  >
                    本月
                  </button>
                  <button
                    type="button"
                    onClick={goPrevMonth}
                    aria-label="上个月"
                    className={`w-6 h-6 rounded-lg flex items-center justify-center cursor-pointer ${
                      isDark ? "hover:bg-white/10" : "hover:bg-black/6"
                    }`}
                  >
                    <ChevronLeft size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={goNextMonth}
                    aria-label="下个月"
                    className={`w-6 h-6 rounded-lg flex items-center justify-center cursor-pointer ${
                      isDark ? "hover:bg-white/10" : "hover:bg-black/6"
                    }`}
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>
              </div>

              {/* Weekday Headers */}
              <div className="grid grid-cols-7 mb-1">
                {WEEKDAYS.map((w) => (
                  <div key={w} className={`text-center text-[10.5px] font-medium py-0.5 ${muted}`}>
                    {w}
                  </div>
                ))}
              </div>

              {/* Day Cells */}
              <div className="grid grid-cols-7 gap-1 tabular-nums">
                {calendarCells.map((cell) => {
                  const items = cell.inMonth ? monthCalendar.byDate[cell.iso] ?? [] : [];
                  const dayTotal = items.reduce(
                    (sum, s) => sum + toCNY(s.price, s.currency, rates),
                    0
                  );
                  const isToday = cell.iso === clock;
                  const isSelected = cell.iso === selectedCalDate;

                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      onClick={() => {
                        setSelectedCalDate(cell.iso);
                        if (!cell.inMonth) {
                          const d = parseISODate(cell.iso);
                          setCalYear(d.getFullYear());
                          setCalMonth(d.getMonth());
                        }
                      }}
                      className={`min-h-[46px] p-1 rounded-xl flex flex-col items-center justify-between border transition-all cursor-pointer ${
                        isSelected
                          ? "bg-[#AF52DE] text-white border-transparent shadow-sm"
                          : isToday
                          ? isDark
                            ? "bg-[#007AFF]/18 border-[#007AFF]/40 text-blue-200"
                            : "bg-[#007AFF]/10 border-[#007AFF]/30 text-[#007AFF]"
                          : items.length > 0
                          ? isDark
                            ? "bg-white/[0.06] border-white/10 hover:bg-white/12"
                            : "bg-white border-black/[0.07] hover:border-[#AF52DE]/40"
                          : cell.inMonth
                          ? isDark
                            ? "border-transparent hover:bg-white/[0.05] text-zinc-300"
                            : "border-transparent hover:bg-black/[0.04] text-zinc-700"
                          : "border-transparent opacity-30"
                      }`}
                    >
                      <span className="text-[11.5px] font-semibold leading-none">{cell.day}</span>
                      {items.length > 0 ? (
                        <div className="w-full flex flex-col items-center gap-0.5 mt-0.5">
                          <div className="flex items-center gap-0.5">
                            {items.slice(0, 3).map((s) => (
                              <span
                                key={s.id}
                                className="w-1.5 h-1.5 rounded-full"
                                style={{ backgroundColor: isSelected ? "#FFFFFF" : s.color }}
                              />
                            ))}
                          </div>
                          {!compact && (
                            <span
                              className={`text-[9.5px] leading-none truncate max-w-full font-medium ${
                                isSelected ? "text-white/95" : "text-[#AF52DE]"
                              }`}
                            >
                              ¥{Math.round(dayTotal)}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="h-2.5" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Selected Day / Month Agenda Details */}
            <div className={`rounded-2xl border p-3 ${cardCls}`}>
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-[12.5px] font-semibold">
                  {selectedDaySubs.length > 0
                    ? `${selectedCalDate} 扣费明细（${selectedDaySubs.length} 笔）`
                    : `${calYear}年${calMonth + 1}月全部扣费日程`}
                </h4>
                {selectedDaySubs.length > 0 && (
                  <span className="text-[12px] font-bold text-[#AF52DE] tabular-nums">
                    小计{" "}
                    {formatCNY(
                      selectedDaySubs.reduce(
                        (acc, s) => acc + toCNY(s.price, s.currency, rates),
                        0
                      )
                    )}
                  </span>
                )}
              </div>

              {selectedDaySubs.length > 0 ? (
                <div className="space-y-1.5">
                  {selectedDaySubs.map((sub) => (
                    <div
                      key={sub.id}
                      onClick={() => {
                        setEditingSub(sub);
                        setModalOpen(true);
                      }}
                      className={`flex items-center justify-between px-2.5 py-2 rounded-xl cursor-pointer transition-colors ${
                        isDark ? "bg-white/[0.05] hover:bg-white/10" : "bg-white hover:bg-zinc-50"
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: sub.color }}
                        />
                        <span className="text-[12.5px] font-medium truncate">{sub.name}</span>
                        <span className={`text-[10.5px] ${muted}`}>
                          {BILLING_CYCLES[sub.cycle].label}
                        </span>
                      </div>
                      <div className="text-right tabular-nums shrink-0">
                        <span className="text-[12.5px] font-semibold">
                          {formatMoney(sub.price, sub.currency)}
                        </span>
                        {sub.currency !== "CNY" && (
                          <span className={`text-[10.5px] ml-1 ${muted}`}>
                            ≈ {formatCNY(toCNY(sub.price, sub.currency, rates))}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : monthAgendaList.length === 0 ? (
                <p className={`text-[12px] py-4 text-center ${muted}`}>
                  本月没有计划扣费的活跃订阅
                </p>
              ) : (
                <div className="space-y-1.5">
                  {monthAgendaList.map(({ iso, items, totalCNY }) => (
                    <button
                      key={iso}
                      type="button"
                      onClick={() => setSelectedCalDate(iso)}
                      className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-left cursor-pointer transition-colors ${
                        isDark ? "bg-white/[0.04] hover:bg-white/9" : "bg-white hover:bg-zinc-50"
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[11.5px] font-semibold tabular-nums text-[#AF52DE] w-[62px] shrink-0">
                          {formatShortDateLabel(iso)}
                        </span>
                        <span className="text-[12px] truncate">
                          {items.map((s) => s.name).join("、")}
                        </span>
                      </div>
                      <span className="text-[12px] font-semibold tabular-nums shrink-0 ml-2">
                        {formatCNY(totalCNY)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: STATISTICS & CHARTS */}
        {activeTab === "stats" && (
          <div className="space-y-3">
            {/* Category Breakdown + Donut */}
            <div className={`rounded-2xl border p-3.5 ${cardCls}`}>
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-[13px] font-semibold">按分类支出占比（月均折合 CNY）</h4>
                <span className="text-[11px] font-medium text-[#34C759] tabular-nums">
                  累计总支出 {formatCNY(overview.totalSpentCNY)}
                </span>
              </div>
              {categoryStats.length === 0 ? (
                <p className={`text-[12px] py-6 text-center ${muted}`}>
                  添加生效中的订阅后，这里将展示分类占比图表
                </p>
              ) : (
                <div className={`flex ${compact ? "flex-col" : "items-center"} gap-4`}>
                  {/* SVG Donut Chart */}
                  <div className="relative w-[118px] h-[118px] shrink-0 mx-auto">
                    <svg viewBox="0 0 110 110" className="w-full h-full -rotate-90">
                      <circle
                        cx="55"
                        cy="55"
                        r="42"
                        fill="none"
                        stroke={isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.06)"}
                        strokeWidth="14"
                      />
                      {donutSegments.map((seg) => (
                        <circle
                          key={seg.category}
                          cx="55"
                          cy="55"
                          r="42"
                          fill="none"
                          stroke={seg.color}
                          strokeWidth="14"
                          strokeDasharray={seg.dashArray}
                          strokeDashoffset={seg.dashOffset}
                          strokeLinecap="butt"
                        >
                          <title>
                            {seg.label}：{formatCNY(seg.monthlyCNY)}/月（{seg.share.toFixed(1)}%），累计已支出{" "}
                            {formatCNY(seg.spentCNY)}
                          </title>
                        </circle>
                      ))}
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none tabular-nums">
                      <span className={`text-[10px] ${muted}`}>月均总计</span>
                      <span className="text-[13px] font-bold">
                        {formatCNY(overview.monthlyTotalCNY, true)}
                      </span>
                    </div>
                  </div>

                  {/* Category Bars */}
                  <div className="flex-1 min-w-0 space-y-2 tabular-nums">
                    {categoryStats.map((item) => (
                      <div key={item.category} className="space-y-1">
                        <div className="flex items-center justify-between text-[11.5px] gap-2">
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: item.color }}
                            />
                            <span className="font-medium truncate">{item.label}</span>
                            <span className={`text-[10.5px] ${muted}`}>{item.count} 项</span>
                          </span>
                          <span className="font-semibold shrink-0">
                            {formatCNY(item.monthlyCNY)}/月
                            <span className={`font-normal text-[10.5px] ml-1 ${muted}`}>
                              ({item.share.toFixed(0)}%)
                            </span>
                            {item.spentCNY > 0 && (
                              <span className="text-[10px] font-medium text-[#34C759] ml-1.5">
                                已花 {formatCNY(item.spentCNY, true)}
                              </span>
                            )}
                          </span>
                        </div>
                        <div
                          className={`h-1.5 rounded-full overflow-hidden ${
                            isDark ? "bg-white/8" : "bg-black/[0.06]"
                          }`}
                        >
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${Math.max(3, item.share)}%`,
                              backgroundColor: item.color,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Upcoming 6 Months Cashflow Bar Chart */}
            <div className={`rounded-2xl border p-3.5 ${cardCls}`}>
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-[13px] font-semibold">未来 6 个月预计扣费现金流</h4>
                <span className={`text-[10.5px] ${muted}`}>点击柱条跳至对应月份日历</span>
              </div>

              <div className="grid grid-cols-6 gap-2 pt-2 tabular-nums">
                {cashflowBars.map((bar, idx) => {
                  const pct =
                    bar.totalCNY > 0 ? Math.max(8, (bar.totalCNY / maxCashflow) * 100) : 3;
                  return (
                    <button
                      key={bar.key}
                      type="button"
                      onClick={() => {
                        setCalYear(bar.year);
                        setCalMonth(bar.monthIndex);
                        setSelectedCalDate(`${bar.key}-01`);
                        setActiveTab("calendar");
                      }}
                      title={`${bar.year}年${bar.monthIndex + 1}月：预计 ${formatCNY(bar.totalCNY)}（${bar.count} 笔）`}
                      className="flex flex-col items-center group cursor-pointer"
                    >
                      <span
                        className={`text-[10px] mb-1 truncate max-w-full ${
                          bar.totalCNY > 0 ? "font-medium" : muted
                        }`}
                      >
                        {bar.totalCNY > 0 ? `¥${Math.round(bar.totalCNY)}` : "¥0"}
                      </span>
                      <div className="w-full h-[88px] flex items-end justify-center">
                        <div
                          className="w-[62%] max-w-[30px] rounded-t-lg transition-all group-hover:opacity-85"
                          style={{
                            height: `${pct}%`,
                            backgroundColor:
                              bar.totalCNY === 0
                                ? isDark
                                  ? "rgba(255,255,255,0.08)"
                                  : "rgba(0,0,0,0.07)"
                                : idx === 0
                                ? "#AF52DE"
                                : "#007AFF",
                          }}
                        />
                      </div>
                      <span className={`text-[11px] mt-1.5 ${idx === 0 ? "font-semibold" : muted}`}>
                        {bar.label}
                      </span>
                      <span className={`text-[9.5px] ${muted}`}>{bar.count}笔</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Top Subscriptions by Yearly Cost & Cumulative Spent */}
            {topSubscriptions.length > 0 && (
              <div className={`rounded-2xl border p-3.5 ${cardCls}`}>
                <h4 className="text-[13px] font-semibold mb-2">
                  项目支出明细排行 Top {topSubscriptions.length}
                </h4>
                <div className="space-y-1.5 tabular-nums">
                  {topSubscriptions.map(({ sub, yearly, spent }, i) => (
                    <div
                      key={sub.id}
                      className={`flex items-center justify-between px-2.5 py-1.5 rounded-xl text-[12px] ${
                        isDark ? "bg-white/[0.04]" : "bg-white"
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`w-4 text-[11px] font-bold ${muted}`}>{i + 1}</span>
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: sub.color }}
                        />
                        <span className="font-medium truncate">{sub.name}</span>
                      </div>
                      <div className="text-right shrink-0 ml-2 flex items-center gap-2">
                        <span className="text-[11px] font-medium text-[#34C759]">
                          已花 {formatCNY(spent)}
                        </span>
                        {yearly > 0 && (
                          <span className={`text-[11px] ${muted}`}>
                            年均 {formatCNY(yearly)}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Add / Edit Subscription Modal */}
      <SubscriptionModal
        open={modalOpen}
        editing={editingSub}
        hasSyncedTask={Boolean(
          editingSub &&
            tasks.some(
              (t) =>
                !t.completed &&
                t.sourceKey === subscriptionTaskSourceKey(editingSub.id)
            )
        )}
        rates={rates}
        isDark={isDark}
        onClose={() => {
          setModalOpen(false);
          setEditingSub(null);
        }}
        onSave={(draft) => {
          if (editingSub) {
            onUpdateSubscription(editingSub.id, draft);
          } else {
            onAddSubscription(draft);
          }
          setModalOpen(false);
          setEditingSub(null);
        }}
      />

      {/* Exchange Rates Modal */}
      {ratesOpen && (
        <div
          className="fixed inset-0 z-50 p-3 bg-black/30 backdrop-blur-xs flex items-center justify-center"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setRatesOpen(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-label="多币种汇率设置"
            className={`w-full max-w-[380px] rounded-2xl border shadow-2xl animate-fade-up p-4 ${
              isDark
                ? "bg-[#242428] border-white/12 text-zinc-100"
                : "bg-white border-black/10 text-zinc-800"
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-[14px] font-semibold flex items-center gap-1.5">
                <ArrowRightLeft size={15} className="text-[#AF52DE]" />
                多币种汇率设置（兑 CNY）
              </h3>
              <button
                type="button"
                onClick={() => setRatesOpen(false)}
                className={`w-6 h-6 rounded-full flex items-center justify-center cursor-pointer ${
                  isDark ? "bg-white/8 hover:bg-white/14" : "bg-black/[0.05] hover:bg-black/10"
                }`}
              >
                <X size={13} />
              </button>
            </div>

            {/* Live Fetch Bar */}
            <div
              className={`mb-3 p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                isDark
                  ? "bg-[#007AFF]/10 border-[#007AFF]/25"
                  : "bg-[#007AFF]/[0.05] border-[#007AFF]/15"
              }`}
            >
              <div className="min-w-0">
                <div className="text-[11.5px] font-semibold flex items-center gap-1">
                  <Globe size={12} className="text-[#007AFF] shrink-0" />
                  <span>实时参考汇率</span>
                </div>
                <div className={`text-[10.5px] truncate mt-0.5 ${muted}`}>
                  {formattedRateTime
                    ? `更新于 ${formattedRateTime}${rateSourceLabel ? ` · ${rateSourceLabel}` : ""}`
                    : "当前使用内置参考汇率，点击右侧联网更新"}
                </div>
              </div>
              <button
                type="button"
                disabled={fetchingRates}
                onClick={() => void handleFetchLiveRates()}
                className="shrink-0 px-2.5 py-1.5 rounded-xl text-[11.5px] font-semibold bg-[#007AFF] text-white hover:bg-[#0066D6] disabled:opacity-55 cursor-pointer flex items-center gap-1"
              >
                <RefreshCw size={11.5} className={fetchingRates ? "animate-spin" : ""} />
                {fetchingRates ? "获取中…" : "获取实时汇率"}
              </button>
            </div>

            <form onSubmit={saveRates} className="space-y-2">
              {CURRENCIES.filter((c) => c.code !== "CNY").map((c) => (
                <label
                  key={c.code}
                  className="flex items-center justify-between gap-2 text-[12.5px]"
                >
                  <span className="font-medium">
                    1 {c.code} <span className={`text-[11px] ${muted}`}>({c.symbol})</span>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className={muted}>=</span>
                    <input
                      type="number"
                      step="0.0001"
                      min="0.0001"
                      required
                      value={draftRates[c.code] ?? ""}
                      onChange={(e) =>
                        setDraftRates((prev) => ({ ...prev, [c.code]: e.target.value }))
                      }
                      className={`w-24 rounded-xl px-2.5 py-1 text-right text-[12.5px] tabular-nums border outline-none ${
                        isDark
                          ? "bg-white/[0.06] border-white/10 focus:border-[#AF52DE]"
                          : "bg-zinc-50 border-black/10 focus:bg-white focus:border-[#AF52DE]"
                      }`}
                    />
                    <span className={`text-[11.5px] ${muted}`}>CNY</span>
                  </div>
                </label>
              ))}

              <div
                className={`pt-3 mt-2 flex items-center justify-between border-t ${
                  isDark ? "border-white/8" : "border-black/[0.06]"
                }`}
              >
                <button
                  type="button"
                  onClick={resetRates}
                  className={`text-[11.5px] flex items-center gap-1 cursor-pointer ${muted} hover:opacity-80`}
                >
                  <RotateCcw size={12} /> 恢复默认
                </button>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setRatesOpen(false)}
                    className={`px-3 py-1.5 rounded-xl text-[12px] cursor-pointer ${
                      isDark ? "bg-white/8" : "bg-black/[0.05]"
                    }`}
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 rounded-xl text-[12px] font-semibold bg-[#AF52DE] text-white hover:bg-[#9B3FD0] cursor-pointer flex items-center gap-1"
                  >
                    <CheckCircle2 size={12.5} /> 保存汇率
                  </button>
                </div>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
