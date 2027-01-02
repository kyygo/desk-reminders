import { useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CornerDownLeft,
  CreditCard,
  Download,
  FileJson,
  FileSpreadsheet,
  ListFilter,
  Pencil,
  PieChart,
  Plus,
  Search,
  Sparkles,
  Target,
  Trash2,
  Upload,
  Wallet,
  X,
} from "lucide-react";
import { buildMonthGrid, formatShortDateLabel, parseISODate } from "../lib/dateUtils";
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  entryCNY,
  exportLedgerCSV,
  exportLedgerJSON,
  getLedgerCategoryMeta,
  groupEntriesByDate,
  parseImportedLedgerJSON,
  summarizeLedgerByCategory,
  summarizeMonthLedger,
} from "../lib/ledger";
import { parseQuickLedger } from "../lib/quickParse";
import {
  formatCNY,
  formatMoney,
  resolveExchangeRates,
  toCNY,
  triggerDownload,
} from "../lib/subscriptions";
import type {
  LedgerCategory,
  LedgerEntry,
  LedgerType,
} from "../types/todo";
import { LedgerModal, type LedgerDraft } from "./LedgerModal";

type LedgerTab = "list" | "calendar" | "stats";

interface LedgerViewProps {
  entries: LedgerEntry[];
  exchangeRates?: Record<string, number>;
  monthlyBudget?: number | null;
  clock: string;
  isDark: boolean;
  compact?: boolean;
  onAddEntry: (draft: LedgerDraft) => void;
  onUpdateEntry: (id: string, draft: LedgerDraft) => void;
  onDeleteEntry: (id: string) => void;
  onImportEntries: (entries: LedgerEntry[], budget?: number | null) => void;
  onUpdateBudget: (budget: number | null) => void;
  onShowBanner: (msg: string) => void;
}

const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"];

export function LedgerView({
  entries,
  exchangeRates,
  monthlyBudget,
  clock,
  isDark,
  compact = false,
  onAddEntry,
  onUpdateEntry,
  onDeleteEntry,
  onImportEntries,
  onUpdateBudget,
  onShowBanner,
}: LedgerViewProps) {
  const todayDate = useMemo(() => parseISODate(clock), [clock]);
  const [viewYear, setViewYear] = useState(() => todayDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(() => todayDate.getMonth());
  const [activeTab, setActiveTab] = useState<LedgerTab>("list");
  const [selectedCalDate, setSelectedCalDate] = useState(clock);

  const [quickInput, setQuickInput] = useState("");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<LedgerType | "all">("all");
  const [catFilter, setCatFilter] = useState<LedgerCategory | "all">("all");
  const [statsType, setStatsType] = useState<LedgerType>("expense");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<LedgerEntry | null>(null);
  const [modalDefaultDate, setModalDefaultDate] = useState<string | undefined>(undefined);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [budgetOpen, setBudgetOpen] = useState(false);
  const [budgetStr, setBudgetStr] = useState("");
  const [ioMenuOpen, setIoMenuOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Horizontal pill strip scroll (wheel + pointer drag), matching main page pills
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

  const rates = useMemo(() => resolveExchangeRates(exchangeRates), [exchangeRates]);
  const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-`;

  const monthSummary = useMemo(
    () => summarizeMonthLedger(entries, viewYear, viewMonth, rates, monthlyBudget),
    [entries, viewYear, viewMonth, rates, monthlyBudget]
  );

  const monthEntries = useMemo(
    () => entries.filter((e) => e.date.startsWith(monthPrefix)),
    [entries, monthPrefix]
  );

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return monthEntries.filter((e) => {
      if (typeFilter !== "all" && e.type !== typeFilter) return false;
      if (catFilter !== "all" && e.category !== catFilter) return false;
      if (q) {
        const catLabel = getLedgerCategoryMeta(e.category).label;
        if (
          !e.title.toLowerCase().includes(q) &&
          !e.notes.toLowerCase().includes(q) &&
          !catLabel.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [monthEntries, typeFilter, catFilter, search]);

  const groupedDays = useMemo(
    () => groupEntriesByDate(filteredEntries, rates),
    [filteredEntries, rates]
  );

  const calendarCells = useMemo(
    () => buildMonthGrid(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const categoryStats = useMemo(
    () => summarizeLedgerByCategory(entries, viewYear, viewMonth, statsType, rates),
    [entries, viewYear, viewMonth, statsType, rates]
  );

  const quickParsed = useMemo(
    () => (quickInput.trim() ? parseQuickLedger(quickInput, parseISODate(clock)) : null),
    [quickInput, clock]
  );

  const handleQuickSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickParsed || quickParsed.amount === null) return;
    onAddEntry({
      type: quickParsed.type,
      amount: quickParsed.amount,
      currency: quickParsed.currency,
      category: quickParsed.category,
      title: quickParsed.title,
      date: quickParsed.date,
      notes: "",
    });
    setQuickInput("");
  };

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const goThisMonth = () => {
    setViewYear(todayDate.getFullYear());
    setViewMonth(todayDate.getMonth());
    setSelectedCalDate(clock);
  };

  const openBudgetModal = () => {
    setBudgetStr(monthlyBudget ? String(monthlyBudget) : "");
    setIoMenuOpen(false);
    setBudgetOpen(true);
  };

  const handleSaveBudget = (e: React.FormEvent) => {
    e.preventDefault();
    if (!budgetStr.trim()) {
      onUpdateBudget(null);
      setBudgetOpen(false);
      onShowBanner("已取消月度预算上限");
      return;
    }
    const val = Number(budgetStr);
    if (!Number.isFinite(val) || val <= 0) {
      onShowBanner("月度预算必须是大于 0 的数字");
      return;
    }
    onUpdateBudget(Math.round(val * 100) / 100);
    setBudgetOpen(false);
    onShowBanner(`月度预算已设为 ${formatCNY(val)}`);
  };

  const handleExportCSV = () => {
    setIoMenuOpen(false);
    if (entries.length === 0) {
      onShowBanner("暂无账单记录可导出");
      return;
    }
    triggerDownload(
      `desk-reminders-ledger-${clock}.csv`,
      exportLedgerCSV(entries, rates),
      "text/csv;charset=utf-8"
    );
    onShowBanner("已导出账单 CSV 表格");
  };

  const handleExportJSON = () => {
    setIoMenuOpen(false);
    triggerDownload(
      `desk-reminders-ledger-${clock}.json`,
      exportLedgerJSON(entries, monthlyBudget),
      "application/json;charset=utf-8"
    );
    onShowBanner("已导出账单 JSON 备份");
  };

  const handleImportFile = async (file: File) => {
    try {
      const text = await file.text();
      const { entries: imported, monthlyBudget: importedBudget, skipped } =
        parseImportedLedgerJSON(text);
      if (imported.length === 0) {
        onShowBanner("未找到可导入的有效账单记录");
        return;
      }
      onImportEntries(imported, importedBudget);
      onShowBanner(
        skipped > 0
          ? `已导入 ${imported.length} 笔账单（跳过 ${skipped} 条无效记录）`
          : `成功导入 ${imported.length} 笔账单`
      );
    } catch (err) {
      onShowBanner(err instanceof Error ? err.message : "导入失败");
    }
  };

  const muted = isDark ? "text-zinc-400" : "text-zinc-500";
  const cardCls = isDark
    ? "bg-white/[0.05] border-white/8"
    : "bg-black/[0.025] border-black/[0.06]";
  const btnGhost = isDark
    ? "bg-white/[0.07] hover:bg-white/12 text-zinc-200 border-white/8"
    : "bg-black/[0.045] hover:bg-black/[0.08] text-zinc-700 border-transparent";

  const pillCategories =
    typeFilter === "income"
      ? INCOME_CATEGORIES
      : typeFilter === "expense"
      ? EXPENSE_CATEGORIES
      : [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES];

  // Donut segments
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

  const maxDailyExpense = useMemo(
    () => Math.max(1, ...monthSummary.dailyBars.map((b) => b.expenseCNY)),
    [monthSummary.dailyBars]
  );

  const selectedDayBucket = monthSummary.byDate[selectedCalDate];
  const budgetPctClamped = Math.min(100, Math.max(0, monthSummary.budgetUsagePct));
  const budgetBarColor =
    monthSummary.budgetUsagePct >= 100
      ? "#FF3B30"
      : monthSummary.budgetUsagePct >= 80
      ? "#FF9500"
      : "#34C759";

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden relative">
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
              } font-bold tracking-tight leading-none text-[#34C759] flex items-center gap-1.5`}
            >
              <Wallet size={compact ? 18 : 20} strokeWidth={2.2} />
              收支记账
            </h1>
            <div className={`text-[11px] mt-1 flex items-center gap-1.5 tabular-nums ${muted}`}>
              <button
                type="button"
                onClick={goPrevMonth}
                aria-label="上个月"
                className="p-0.5 rounded hover:bg-zinc-500/15 cursor-pointer"
              >
                <ChevronLeft size={12} />
              </button>
              <span className="font-semibold">
                {viewYear}年{viewMonth + 1}月
              </span>
              <button
                type="button"
                onClick={goNextMonth}
                aria-label="下个月"
                className="p-0.5 rounded hover:bg-zinc-500/15 cursor-pointer"
              >
                <ChevronRight size={12} />
              </button>
              {(viewYear !== todayDate.getFullYear() || viewMonth !== todayDate.getMonth()) && (
                <button
                  type="button"
                  onClick={goThisMonth}
                  className="text-[10.5px] text-[#007AFF] hover:underline cursor-pointer"
                >
                  回本月
                </button>
              )}
              <span>· {monthSummary.count} 笔</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={openBudgetModal}
              title="设置月度支出预算"
              className={`h-7 px-2 rounded-xl text-[11.5px] font-medium border flex items-center gap-1 cursor-pointer transition-colors ${btnGhost}`}
            >
              <Target size={12} />
              {!compact && <span>预算</span>}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setIoMenuOpen((v) => !v)}
                title="导入或导出账单"
                className={`h-7 px-2 rounded-xl text-[11.5px] font-medium border flex items-center gap-1 cursor-pointer transition-colors ${btnGhost}`}
              >
                <Download size={12} />
                {!compact && <span>导入/导出</span>}
              </button>
              {ioMenuOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setIoMenuOpen(false)} />
                  <div
                    className={`absolute right-0 top-8 z-40 w-44 rounded-2xl border p-1.5 shadow-xl text-[12px] animate-fade-up ${
                      isDark
                        ? "bg-[#2C2C32] border-white/12 text-zinc-100"
                        : "bg-white border-black/10 text-zinc-700"
                    }`}
                  >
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
                      导出备份 (.json)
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
                      从 JSON 导入
                    </button>
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setEditingEntry(null);
                setModalDefaultDate(clock);
                setModalOpen(true);
              }}
              className="h-7 px-2.5 rounded-xl text-[11.5px] font-semibold text-white bg-[#34C759] hover:bg-[#28B34B] flex items-center gap-1 cursor-pointer shadow-xs transition-colors"
            >
              <Plus size={13} strokeWidth={2.5} />
              <span>{compact ? "记账" : "记一笔"}</span>
            </button>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-3 gap-2 mt-2.5 tabular-nums">
          <div className={`rounded-2xl border ${compact ? "px-2.5 py-2" : "px-3 py-2"} ${cardCls}`}>
            <div className={`text-[10.5px] font-medium ${muted}`}>本月支出</div>
            <div
              className={`${
                compact ? "text-[15px]" : "text-[18px]"
              } font-bold tracking-tight mt-0.5 text-[#FF3B30] truncate`}
            >
              {formatCNY(monthSummary.expenseCNY, compact)}
            </div>
            {!compact && monthSummary.subscriptionExpenseCNY > 0 && (
              <div className={`text-[10px] mt-0.5 truncate ${muted}`}>
                含订阅 {formatCNY(monthSummary.subscriptionExpenseCNY)}
              </div>
            )}
          </div>

          <div className={`rounded-2xl border ${compact ? "px-2.5 py-2" : "px-3 py-2"} ${cardCls}`}>
            <div className={`text-[10.5px] font-medium ${muted}`}>本月收入</div>
            <div
              className={`${
                compact ? "text-[15px]" : "text-[18px]"
              } font-bold tracking-tight mt-0.5 text-[#34C759] truncate`}
            >
              {formatCNY(monthSummary.incomeCNY, compact)}
            </div>
            {!compact && (
              <div className={`text-[10px] mt-0.5 ${muted}`}>
                共 {monthSummary.incomeCount} 笔入账
              </div>
            )}
          </div>

          <div className={`rounded-2xl border ${compact ? "px-2.5 py-2" : "px-3 py-2"} ${cardCls}`}>
            <div className={`text-[10.5px] font-medium ${muted}`}>本月结余</div>
            <div
              className={`${
                compact ? "text-[15px]" : "text-[18px]"
              } font-bold tracking-tight mt-0.5 truncate ${
                monthSummary.balanceCNY >= 0 ? "text-[#007AFF]" : "text-[#FF9500]"
              }`}
            >
              {monthSummary.balanceCNY >= 0 ? "+" : "-"}
              {formatCNY(Math.abs(monthSummary.balanceCNY), compact)}
            </div>
            {!compact && (
              <div className={`text-[10px] mt-0.5 ${muted}`}>
                支出 {monthSummary.expenseCount} 笔
              </div>
            )}
          </div>
        </div>

        {/* Budget Progress Bar */}
        {monthSummary.budget !== null && (
          <div className={`mt-2 px-3 py-2 rounded-xl border tabular-nums ${cardCls}`}>
            <div className="flex items-center justify-between text-[11px] mb-1">
              <span className="font-medium flex items-center gap-1">
                <Target size={11} style={{ color: budgetBarColor }} />
                月度预算 {formatCNY(monthSummary.budget)}
              </span>
              <span style={{ color: budgetBarColor }} className="font-semibold">
                {monthSummary.budgetRemaining !== null && monthSummary.budgetRemaining >= 0
                  ? `剩余 ${formatCNY(monthSummary.budgetRemaining)} (${monthSummary.budgetUsagePct.toFixed(0)}%)`
                  : `已超支 ${formatCNY(Math.abs(monthSummary.budgetRemaining ?? 0))}`}
              </span>
            </div>
            <div
              className={`h-1.5 rounded-full overflow-hidden ${
                isDark ? "bg-white/10" : "bg-black/[0.07]"
              }`}
            >
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${budgetPctClamped}%`, backgroundColor: budgetBarColor }}
              />
            </div>
          </div>
        )}

        {/* Quick Natural-Language Inline Entry */}
        <form onSubmit={handleQuickSubmit} className="mt-2">
          <div
            className={`flex items-center gap-1.5 px-2.5 h-8 rounded-xl border transition-colors ${
              isDark
                ? "bg-white/[0.06] border-white/10 focus-within:border-[#34C759]"
                : "bg-black/[0.035] border-transparent focus-within:bg-white focus-within:border-[#34C759]/60"
            }`}
          >
            <Sparkles size={12.5} className="text-[#34C759] shrink-0" />
            <input
              type="text"
              value={quickInput}
              onChange={(e) => setQuickInput(e.target.value)}
              placeholder="极速记账：午饭 35 / 昨天 打车 42 / 咖啡 $5 / 工资 +12000 ↵"
              className="flex-1 bg-transparent text-[12px] outline-none min-w-0 placeholder:text-zinc-400"
            />
            {quickParsed?.recognized && (
              <button
                type="submit"
                className={`shrink-0 px-2 py-0.5 rounded-lg text-[11px] font-semibold text-white flex items-center gap-1 cursor-pointer ${
                  quickParsed.type === "income" ? "bg-[#34C759]" : "bg-[#FF3B30]"
                }`}
              >
                {quickParsed.type === "income" ? "+" : "-"}
                {formatMoney(quickParsed.amount ?? 0, quickParsed.currency)}
                <CornerDownLeft size={10} />
              </button>
            )}
          </div>
          {quickParsed && (
            <div className={`mt-1 px-1 text-[10.5px] flex items-center gap-1.5 flex-wrap ${muted}`}>
              {quickParsed.recognized ? (
                <>
                  <span
                    className="px-1.5 py-0.5 rounded-md font-medium"
                    style={{
                      backgroundColor: getLedgerCategoryMeta(quickParsed.category).color + "1F",
                      color: getLedgerCategoryMeta(quickParsed.category).color,
                    }}
                  >
                    {getLedgerCategoryMeta(quickParsed.category).label}
                  </span>
                  <span>「{quickParsed.title}」</span>
                  <span className="tabular-nums">
                    {quickParsed.type === "income" ? "收入" : "支出"}{" "}
                    {formatMoney(quickParsed.amount ?? 0, quickParsed.currency)}
                    {quickParsed.currency !== "CNY"
                      ? ` ≈ ${formatCNY(toCNY(quickParsed.amount ?? 0, quickParsed.currency, rates))}`
                      : ""}
                  </span>
                  <span>· {formatShortDateLabel(quickParsed.date)}</span>
                </>
              ) : (
                <span>输入金额即可回车记账（支持 #分类、昨天/前天、外币符号）</span>
              )}
            </div>
          )}
        </form>

        {/* Segmented Control */}
        <div
          className={`mt-2.5 grid grid-cols-3 p-0.5 rounded-xl text-[12px] font-medium ${
            isDark ? "bg-white/[0.07]" : "bg-black/[0.05]"
          }`}
        >
          {(
            [
              ["list", "收支明细", ListFilter],
              ["calendar", "日历账单", CalendarDays],
              ["stats", "分类统计", PieChart],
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

      {/* Scrollable Body */}
      <div className={`flex-1 overflow-y-auto ${compact ? "px-3.5" : "px-5"} pb-4`}>
        {/* TAB 1: LIST */}
        {activeTab === "list" && (
          <div className="space-y-2.5">
            {/* Search & Type Filter */}
            <div className="flex items-center gap-1.5">
              <div
                className={`flex-1 flex items-center gap-1.5 px-2.5 h-7 rounded-xl border ${
                  isDark
                    ? "bg-white/[0.05] border-white/8 focus-within:border-[#34C759]"
                    : "bg-black/[0.035] border-transparent focus-within:bg-white focus-within:border-[#34C759]/60"
                }`}
              >
                <Search size={12} className={muted} />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="搜索账单项目、分类或备注…"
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
                value={typeFilter}
                aria-label="筛选收支类型"
                onChange={(e) => {
                  setTypeFilter(e.target.value as LedgerType | "all");
                  setCatFilter("all");
                }}
                className={`h-7 px-2 rounded-xl text-[11.5px] border outline-none cursor-pointer ${
                  isDark
                    ? "bg-white/[0.06] border-white/8 text-zinc-200"
                    : "bg-black/[0.04] border-transparent text-zinc-700"
                }`}
              >
                <option value="all" className={isDark ? "bg-zinc-800" : "bg-white"}>
                  全部收支
                </option>
                <option value="expense" className={isDark ? "bg-zinc-800" : "bg-white"}>
                  仅看支出
                </option>
                <option value="income" className={isDark ? "bg-zinc-800" : "bg-white"}>
                  仅看收入
                </option>
              </select>
            </div>

            {/* Category Filter Pills (Wheel + Drag) */}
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
                onClick={() => setCatFilter("all")}
                className={`shrink-0 px-2.5 py-0.5 rounded-full text-[11px] font-medium cursor-pointer transition-colors ${
                  catFilter === "all"
                    ? "bg-[#34C759] text-white"
                    : isDark
                    ? "bg-white/[0.06] text-zinc-300 hover:bg-white/12"
                    : "bg-black/[0.045] text-zinc-600 hover:bg-black/8"
                }`}
              >
                全部分类
              </button>
              {pillCategories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  draggable={false}
                  onClick={() => setCatFilter(cat.id)}
                  className={`shrink-0 px-2.5 py-0.5 rounded-full text-[11px] font-medium cursor-pointer transition-colors ${
                    catFilter === cat.id
                      ? "text-white"
                      : isDark
                      ? "bg-white/[0.06] text-zinc-300 hover:bg-white/12"
                      : "bg-black/[0.045] text-zinc-600 hover:bg-black/8"
                  }`}
                  style={catFilter === cat.id ? { backgroundColor: cat.color } : undefined}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {groupedDays.length === 0 ? (
              <div
                className={`rounded-2xl border py-10 px-4 text-center flex flex-col items-center justify-center ${cardCls}`}
              >
                <Wallet size={28} className={`mb-2 opacity-40 ${muted}`} />
                <p className="text-[13px] font-semibold">
                  {monthEntries.length === 0
                    ? `${viewYear}年${viewMonth + 1}月暂无账单记录`
                    : "没有符合筛选条件的记录"}
                </p>
                <p className={`text-[11.5px] mt-1 max-w-[280px] ${muted}`}>
                  可在上方输入框直接输入「午饭 35」回车秒记，或按全局快捷键用 /pay 快速记账。
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {groupedDays.map((group) => (
                  <div key={group.iso} className="space-y-1.5">
                    <div className="flex items-center justify-between px-1 text-[11px] tabular-nums">
                      <span className="font-semibold">
                        {formatShortDateLabel(group.iso)}{" "}
                        <span className={`font-normal ${muted}`}>{group.iso}</span>
                      </span>
                      <span className={`flex items-center gap-2 ${muted}`}>
                        {group.expenseCNY > 0 && (
                          <span>支 {formatCNY(group.expenseCNY)}</span>
                        )}
                        {group.incomeCNY > 0 && (
                          <span className="text-[#34C759]">收 {formatCNY(group.incomeCNY)}</span>
                        )}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      {group.entries.map((entry) => {
                        const cat = getLedgerCategoryMeta(entry.category);
                        const cny = entryCNY(entry, rates);
                        const isIncome = entry.type === "income";
                        return (
                          <div
                            key={entry.id}
                            className={`group flex items-center gap-2.5 px-3 py-2 rounded-2xl border transition-all ${
                              isDark
                                ? "bg-white/[0.045] hover:bg-white/[0.075] border-white/8"
                                : "bg-white/90 hover:bg-white border-black/[0.06] shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
                            }`}
                          >
                            <span
                              className="w-8 h-8 rounded-xl flex items-center justify-center text-white text-[12px] font-bold shrink-0"
                              style={{ backgroundColor: cat.color }}
                            >
                              {cat.label.slice(0, 1)}
                            </span>

                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[13px] font-semibold truncate">
                                  {entry.title}
                                </span>
                                <span
                                  className="text-[10px] px-1.5 py-0.5 rounded-md font-medium shrink-0"
                                  style={{
                                    backgroundColor: cat.color + "1A",
                                    color: cat.color,
                                  }}
                                >
                                  {cat.label}
                                </span>
                                {entry.subscriptionId && (
                                  <span
                                    title="来自订阅雷达自动记账"
                                    className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded-md bg-[#AF52DE]/14 text-[#AF52DE] shrink-0"
                                  >
                                    <CreditCard size={9} /> 订阅
                                  </span>
                                )}
                              </div>
                              {entry.notes && (
                                <p className={`text-[11px] truncate mt-0.5 ${muted}`}>
                                  {entry.notes}
                                </p>
                              )}
                            </div>

                            <div className="text-right shrink-0 tabular-nums">
                              <div
                                className={`text-[13.5px] font-bold ${
                                  isIncome ? "text-[#34C759]" : ""
                                }`}
                              >
                                {isIncome ? "+" : "-"}
                                {formatMoney(entry.amount, entry.currency)}
                              </div>
                              {entry.currency !== "CNY" && (
                                <div className={`text-[10px] ${muted}`}>≈ {formatCNY(cny)}</div>
                              )}
                            </div>

                            <div className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingEntry(entry);
                                  setModalOpen(true);
                                }}
                                title="编辑账单"
                                className={`w-6 h-6 rounded-lg flex items-center justify-center cursor-pointer ${
                                  isDark
                                    ? "hover:bg-white/10 text-zinc-400"
                                    : "hover:bg-black/[0.06] text-zinc-500"
                                }`}
                              >
                                <Pencil size={11} />
                              </button>
                              {confirmDeleteId === entry.id ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteEntry(entry.id);
                                    setConfirmDeleteId(null);
                                  }}
                                  onMouseLeave={() => setConfirmDeleteId(null)}
                                  className="px-1.5 h-6 rounded-lg bg-[#FF3B30] text-white text-[10px] font-semibold cursor-pointer"
                                >
                                  删除
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(entry.id)}
                                  title="删除账单"
                                  className={`w-6 h-6 rounded-lg flex items-center justify-center cursor-pointer ${
                                    isDark
                                      ? "hover:bg-red-500/20 text-zinc-400 hover:text-red-400"
                                      : "hover:bg-red-500/10 text-zinc-400 hover:text-red-500"
                                  }`}
                                >
                                  <Trash2 size={11} />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: CALENDAR */}
        {activeTab === "calendar" && (
          <div className="space-y-3">
            <div className={`rounded-2xl border p-3 ${cardCls}`}>
              <div className="grid grid-cols-7 mb-1">
                {WEEKDAYS.map((w) => (
                  <div key={w} className={`text-center text-[10.5px] font-medium py-0.5 ${muted}`}>
                    {w}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1 tabular-nums">
                {calendarCells.map((cell) => {
                  const bucket = cell.inMonth ? monthSummary.byDate[cell.iso] : undefined;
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
                          setViewYear(d.getFullYear());
                          setViewMonth(d.getMonth());
                        }
                      }}
                      className={`min-h-[48px] p-1 rounded-xl flex flex-col items-center justify-between border transition-all cursor-pointer ${
                        isSelected
                          ? "bg-[#34C759] text-white border-transparent shadow-sm"
                          : isToday
                          ? isDark
                            ? "bg-[#007AFF]/18 border-[#007AFF]/40 text-blue-200"
                            : "bg-[#007AFF]/10 border-[#007AFF]/30 text-[#007AFF]"
                          : bucket
                          ? isDark
                            ? "bg-white/[0.06] border-white/10 hover:bg-white/12"
                            : "bg-white border-black/[0.07] hover:border-[#34C759]/40"
                          : cell.inMonth
                          ? isDark
                            ? "border-transparent hover:bg-white/[0.05] text-zinc-300"
                            : "border-transparent hover:bg-black/[0.04] text-zinc-700"
                          : "border-transparent opacity-30"
                      }`}
                    >
                      <span className="text-[11.5px] font-semibold leading-none">{cell.day}</span>
                      {bucket ? (
                        <div className="w-full flex flex-col items-center leading-tight">
                          {bucket.expenseCNY > 0 && (
                            <span
                              className={`text-[9px] truncate max-w-full font-medium ${
                                isSelected ? "text-white/95" : "text-[#FF3B30]"
                              }`}
                            >
                              -{Math.round(bucket.expenseCNY)}
                            </span>
                          )}
                          {bucket.incomeCNY > 0 && (
                            <span
                              className={`text-[9px] truncate max-w-full font-medium ${
                                isSelected ? "text-white/95" : "text-[#34C759]"
                              }`}
                            >
                              +{Math.round(bucket.incomeCNY)}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="h-3" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className={`rounded-2xl border p-3 ${cardCls}`}>
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-[12.5px] font-semibold">
                  {selectedCalDate} 收支明细
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    setEditingEntry(null);
                    setModalDefaultDate(selectedCalDate);
                    setModalOpen(true);
                  }}
                  className="text-[11px] text-[#34C759] font-medium hover:underline cursor-pointer flex items-center gap-0.5"
                >
                  <Plus size={11} /> 补记一笔
                </button>
              </div>
              {selectedDayBucket && selectedDayBucket.entries.length > 0 ? (
                <div className="space-y-1.5">
                  {selectedDayBucket.entries.map((entry) => {
                    const cat = getLedgerCategoryMeta(entry.category);
                    return (
                      <div
                        key={entry.id}
                        onClick={() => {
                          setEditingEntry(entry);
                          setModalOpen(true);
                        }}
                        className={`flex items-center justify-between px-2.5 py-2 rounded-xl cursor-pointer ${
                          isDark ? "bg-white/[0.05] hover:bg-white/10" : "bg-white hover:bg-zinc-50"
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: cat.color }}
                          />
                          <span className="text-[12.5px] font-medium truncate">{entry.title}</span>
                          <span className={`text-[10.5px] ${muted}`}>{cat.label}</span>
                        </div>
                        <span
                          className={`text-[12.5px] font-semibold tabular-nums shrink-0 ${
                            entry.type === "income" ? "text-[#34C759]" : ""
                          }`}
                        >
                          {entry.type === "income" ? "+" : "-"}
                          {formatMoney(entry.amount, entry.currency)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className={`text-[12px] py-4 text-center ${muted}`}>当日暂无记账记录</p>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: STATISTICS */}
        {activeTab === "stats" && (
          <div className="space-y-3">
            {/* Fixed Subscription vs Daily Spending */}
            {monthSummary.expenseCNY > 0 && (
              <div className={`rounded-2xl border p-3.5 tabular-nums ${cardCls}`}>
                <div className="flex items-center justify-between text-[12px] mb-1.5">
                  <span className="font-semibold">本月支出结构：日常消费 vs 订阅服务</span>
                  <span className={muted}>{formatCNY(monthSummary.expenseCNY)}</span>
                </div>
                <div className="h-2 rounded-full overflow-hidden flex bg-zinc-500/15">
                  <div
                    className="h-full bg-[#FF9500]"
                    style={{
                      width: `${(monthSummary.dailyExpenseCNY / monthSummary.expenseCNY) * 100}%`,
                    }}
                  />
                  <div
                    className="h-full bg-[#AF52DE]"
                    style={{
                      width: `${
                        (monthSummary.subscriptionExpenseCNY / monthSummary.expenseCNY) * 100
                      }%`,
                    }}
                  />
                </div>
                <div className={`flex items-center justify-between text-[11px] mt-1.5 ${muted}`}>
                  <span className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#FF9500]" />
                    日常消费 {formatCNY(monthSummary.dailyExpenseCNY)}
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#AF52DE]" />
                    订阅服务 {formatCNY(monthSummary.subscriptionExpenseCNY)}
                  </span>
                </div>
              </div>
            )}

            {/* Category Donut */}
            <div className={`rounded-2xl border p-3.5 ${cardCls}`}>
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-[13px] font-semibold">分类占比</h4>
                <div
                  className={`flex p-0.5 rounded-lg text-[11px] ${
                    isDark ? "bg-white/8" : "bg-black/[0.05]"
                  }`}
                >
                  {(
                    [
                      ["expense", "支出"],
                      ["income", "收入"],
                    ] as const
                  ).map(([t, label]) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setStatsType(t)}
                      className={`px-2 py-0.5 rounded-md cursor-pointer ${
                        statsType === t
                          ? isDark
                            ? "bg-zinc-600 text-white"
                            : "bg-white text-zinc-900 shadow-xs"
                          : muted
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {categoryStats.length === 0 ? (
                <p className={`text-[12px] py-6 text-center ${muted}`}>
                  本月暂无{statsType === "expense" ? "支出" : "收入"}数据
                </p>
              ) : (
                <div className={`flex ${compact ? "flex-col" : "items-center"} gap-4`}>
                  <div className="relative w-[114px] h-[114px] shrink-0 mx-auto">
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
                        >
                          <title>
                            {seg.label}：{formatCNY(seg.totalCNY)}（{seg.share.toFixed(1)}%）
                          </title>
                        </circle>
                      ))}
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none tabular-nums">
                      <span className={`text-[10px] ${muted}`}>
                        {statsType === "expense" ? "总支出" : "总收入"}
                      </span>
                      <span className="text-[12.5px] font-bold">
                        {formatCNY(
                          statsType === "expense"
                            ? monthSummary.expenseCNY
                            : monthSummary.incomeCNY,
                          true
                        )}
                      </span>
                    </div>
                  </div>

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
                            <span className={`text-[10px] ${muted}`}>{item.count}笔</span>
                          </span>
                          <span className="font-semibold shrink-0">
                            {formatCNY(item.totalCNY)}{" "}
                            <span className={`font-normal text-[10px] ${muted}`}>
                              ({item.share.toFixed(0)}%)
                            </span>
                          </span>
                        </div>
                        <div
                          className={`h-1.5 rounded-full overflow-hidden ${
                            isDark ? "bg-white/8" : "bg-black/[0.06]"
                          }`}
                        >
                          <div
                            className="h-full rounded-full"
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

            {/* Daily Expense Bars */}
            <div className={`rounded-2xl border p-3.5 ${cardCls}`}>
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-[13px] font-semibold">本月每日支出趋势</h4>
                <span className={`text-[10.5px] ${muted}`}>点击查看当日账单</span>
              </div>
              <div
                className="grid gap-[3px] items-end h-[88px] pt-2"
                style={{
                  gridTemplateColumns: `repeat(${monthSummary.dailyBars.length}, minmax(0, 1fr))`,
                }}
              >
                {monthSummary.dailyBars.map((bar) => {
                  const pct =
                    bar.expenseCNY > 0 ? Math.max(8, (bar.expenseCNY / maxDailyExpense) * 100) : 3;
                  return (
                    <button
                      key={bar.iso}
                      type="button"
                      onClick={() => {
                        setSelectedCalDate(bar.iso);
                        setActiveTab("calendar");
                      }}
                      title={`${bar.iso}：支出 ${formatCNY(bar.expenseCNY)}${
                        bar.incomeCNY > 0 ? `，收入 ${formatCNY(bar.incomeCNY)}` : ""
                      }`}
                      className="h-full flex items-end cursor-pointer group"
                    >
                      <span
                        className="w-full rounded-t-sm transition-all group-hover:opacity-80"
                        style={{
                          height: `${pct}%`,
                          backgroundColor:
                            bar.expenseCNY === 0
                              ? isDark
                                ? "rgba(255,255,255,0.08)"
                                : "rgba(0,0,0,0.07)"
                              : bar.iso === clock
                              ? "#34C759"
                              : "#FF9500",
                        }}
                      />
                    </button>
                  );
                })}
              </div>
              <div className={`flex justify-between text-[10px] mt-1 tabular-nums ${muted}`}>
                <span>1日</span>
                <span>15日</span>
                <span>{monthSummary.dailyBars.length}日</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      <LedgerModal
        open={modalOpen}
        editing={editingEntry}
        defaultDate={modalDefaultDate}
        rates={rates}
        isDark={isDark}
        onClose={() => {
          setModalOpen(false);
          setEditingEntry(null);
        }}
        onSave={(draft) => {
          if (editingEntry) onUpdateEntry(editingEntry.id, draft);
          else onAddEntry(draft);
          setModalOpen(false);
          setEditingEntry(null);
        }}
      />

      {/* Monthly Budget Modal */}
      {budgetOpen && (
        <div
          className="fixed inset-0 z-50 p-3 bg-black/30 backdrop-blur-xs flex items-center justify-center"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setBudgetOpen(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-label="设置月度预算"
            className={`w-full max-w-[330px] rounded-2xl border shadow-2xl animate-fade-up p-4 ${
              isDark
                ? "bg-[#242428] border-white/12 text-zinc-100"
                : "bg-white border-black/10 text-zinc-800"
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-[14px] font-semibold flex items-center gap-1.5">
                <Target size={15} className="text-[#34C759]" />
                月度支出预算（CNY）
              </h3>
              <button
                type="button"
                onClick={() => setBudgetOpen(false)}
                className={`w-6 h-6 rounded-full flex items-center justify-center cursor-pointer ${
                  isDark ? "bg-white/8" : "bg-black/[0.05]"
                }`}
              >
                <X size={13} />
              </button>
            </div>
            <p className={`text-[11px] mb-3 ${muted}`}>
              设置每月总支出目标（含日常消费与订阅服务），留空保存则关闭预算条。
            </p>
            <form onSubmit={handleSaveBudget} className="space-y-3">
              <input
                type="number"
                step="10"
                min="0"
                autoFocus
                value={budgetStr}
                onChange={(e) => setBudgetStr(e.target.value)}
                placeholder="例如：3000"
                className={`w-full rounded-xl px-3 py-2 text-[14px] font-semibold tabular-nums border outline-none ${
                  isDark
                    ? "bg-white/[0.06] border-white/10 focus:border-[#34C759]"
                    : "bg-zinc-50 border-black/10 focus:bg-white focus:border-[#34C759]"
                }`}
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setBudgetOpen(false)}
                  className={`px-3 py-1.5 rounded-xl text-[12px] cursor-pointer ${
                    isDark ? "bg-white/8" : "bg-black/[0.05]"
                  }`}
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 rounded-xl text-[12px] font-semibold bg-[#34C759] text-white hover:bg-[#28B34B] cursor-pointer flex items-center gap-1"
                >
                  <CheckCircle2 size={12.5} /> 保存预算
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
