import { useEffect, useRef, useState } from "react";
import { BellRing, Sparkles, X } from "lucide-react";
import { getTodayISO } from "../lib/dateUtils";
import {
  CATEGORY_LIST,
  CURRENCIES,
  CYCLE_LIST,
  REMIND_DAY_OPTIONS,
  SUBSCRIPTION_CATEGORIES,
  SUBSCRIPTION_PRESETS,
  formatCNY,
  getCurrencySymbol,
  monthlyCNY,
  spentOriginal,
  toCNY,
  yearlyCNY,
} from "../lib/subscriptions";
import {
  APPLE_COLORS,
  type BillingCycle,
  type CurrencyCode,
  type Subscription,
  type SubscriptionCategory,
  type SubscriptionStatus,
} from "../types/todo";

export interface SubscriptionDraft {
  name: string;
  price: number;
  currency: CurrencyCode;
  cycle: BillingCycle;
  nextBillingDate: string;
  category: SubscriptionCategory;
  color: string;
  autoRenew: boolean;
  remindDaysBefore: number;
  status: SubscriptionStatus;
  totalSpent: number;
  billingCount: number;
  notes: string;
  syncToTask: boolean;
}

interface SubscriptionModalProps {
  open: boolean;
  editing: Subscription | null;
  hasSyncedTask: boolean;
  rates: Record<CurrencyCode, number>;
  isDark: boolean;
  onClose: () => void;
  onSave: (draft: SubscriptionDraft) => void;
}

export function SubscriptionModal({
  open,
  editing,
  hasSyncedTask,
  rates,
  isDark,
  onClose,
  onSave,
}: SubscriptionModalProps) {
  const [name, setName] = useState("");
  const [priceStr, setPriceStr] = useState("");
  const [currency, setCurrency] = useState<CurrencyCode>("CNY");
  const [cycle, setCycle] = useState<BillingCycle>("monthly");
  const [nextBillingDate, setNextBillingDate] = useState(getTodayISO);
  const [category, setCategory] = useState<SubscriptionCategory>("ai");
  const [color, setColor] = useState<string>("#5856D6");
  const [autoRenew, setAutoRenew] = useState(true);
  const [remindDaysBefore, setRemindDaysBefore] = useState(3);
  const [status, setStatus] = useState<SubscriptionStatus>("active");
  const [spentStr, setSpentStr] = useState("0");
  const [billingCountStr, setBillingCountStr] = useState("0");
  const [spentManual, setSpentManual] = useState(false);
  const [includeFirstPayment, setIncludeFirstPayment] = useState(true);
  const [notes, setNotes] = useState("");
  const [syncToTask, setSyncToTask] = useState(false);

  // Horizontal pill strip scroll (wheel + pointer drag), matching WidgetView smartPills
  const presetPillsRef = useRef<HTMLDivElement | null>(null);
  const suppressPresetClickRef = useRef(false);
  const [draggingPresets, setDraggingPresets] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setName(editing.name);
      setPriceStr(String(editing.price));
      setCurrency(editing.currency);
      setCycle(editing.cycle);
      setNextBillingDate(editing.nextBillingDate);
      setCategory(editing.category);
      setColor(editing.color);
      setAutoRenew(editing.autoRenew);
      setRemindDaysBefore(editing.remindDaysBefore);
      setStatus(editing.status);
      setSpentStr(String(spentOriginal(editing)));
      setBillingCountStr(String(Math.max(0, Math.round(editing.billingCount ?? 0))));
      setSpentManual(true);
      setIncludeFirstPayment(false);
      setNotes(editing.notes);
      setSyncToTask(hasSyncedTask);
    } else {
      setName("");
      setPriceStr("");
      setCurrency("CNY");
      setCycle("monthly");
      setNextBillingDate(getTodayISO());
      setCategory("ai");
      setColor(SUBSCRIPTION_CATEGORIES.ai.color);
      setAutoRenew(true);
      setRemindDaysBefore(3);
      setStatus("active");
      setSpentStr("0");
      setBillingCountStr("1");
      setSpentManual(false);
      setIncludeFirstPayment(true);
      setNotes("");
      setSyncToTask(true);
    }
  }, [open, editing, hasSyncedTask]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.isComposing) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // Non-passive wheel listener so vertical mouse wheel scrolls the preset pill strip horizontally without scrolling the form
  useEffect(() => {
    if (!open || editing) return;
    const el = presetPillsRef.current;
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
  }, [open, editing]);

  const handlePresetPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const el = presetPillsRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    const startX = e.clientX;
    const startScroll = el.scrollLeft;
    let moved = false;
    suppressPresetClickRef.current = false;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      if (!moved && Math.abs(dx) >= 5) {
        moved = true;
        setDraggingPresets(true);
      }
      if (moved) {
        el.scrollLeft = startScroll - dx;
      }
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      if (moved) {
        suppressPresetClickRef.current = true;
        window.setTimeout(() => {
          suppressPresetClickRef.current = false;
        }, 80);
      }
      setDraggingPresets(false);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  if (!open) return null;

  const parsedPrice = Number(priceStr);
  const validPrice = Number.isFinite(parsedPrice) && parsedPrice >= 0 && priceStr.trim() !== "";
  const parsedSpent = Number(spentStr);
  const validSpent = Number.isFinite(parsedSpent) && parsedSpent >= 0 && spentStr.trim() !== "";
  const parsedCount = Math.max(0, Math.round(Number(billingCountStr) || 0));
  const canSubmit = name.trim().length > 0 && validPrice && validSpent && Boolean(nextBillingDate);

  const previewMonthly = validPrice
    ? monthlyCNY({ price: parsedPrice, currency, cycle }, rates)
    : 0;
  const previewYearly = validPrice
    ? yearlyCNY({ price: parsedPrice, currency, cycle }, rates)
    : 0;
  const previewSpentCNY = validSpent ? toCNY(parsedSpent, currency, rates) : 0;

  const inputCls =
    "w-full rounded-xl px-2.5 py-1.5 text-[12.5px] border outline-none transition-colors " +
    (isDark
      ? "bg-white/[0.06] border-white/10 text-zinc-100 focus:border-[#007AFF] [color-scheme:dark]"
      : "bg-zinc-50 border-black/10 text-zinc-800 focus:bg-white focus:border-[#007AFF]");

  const labelCls =
    "block text-[11px] font-medium mb-1 " + (isDark ? "text-zinc-400" : "text-zinc-500");

  const syncPriceChange = (nextPriceStr: string) => {
    setPriceStr(nextPriceStr);
    if (!editing && !spentManual && includeFirstPayment) {
      const n = Number(nextPriceStr);
      if (Number.isFinite(n) && n >= 0 && nextPriceStr.trim() !== "") {
        setSpentStr(String(n));
        setBillingCountStr("1");
      } else {
        setSpentStr("0");
        setBillingCountStr("0");
      }
    }
  };

  const applyPreset = (preset: (typeof SUBSCRIPTION_PRESETS)[number]) => {
    setName(preset.name);
    setCurrency(preset.currency);
    setCycle(preset.cycle);
    setCategory(preset.category);
    setColor(preset.color);
    setRemindDaysBefore(preset.remindDaysBefore);
    syncPriceChange(String(preset.price));
  };

  const handleToggleFirstPayment = (checked: boolean) => {
    setIncludeFirstPayment(checked);
    setSpentManual(false);
    if (checked && validPrice) {
      setSpentStr(String(parsedPrice));
      setBillingCountStr("1");
    } else if (!checked) {
      setSpentStr("0");
      setBillingCountStr("0");
    }
  };

  const handleAddOneCycleSpent = () => {
    const base = validSpent ? parsedSpent : 0;
    const add = validPrice ? parsedPrice : 0;
    setSpentManual(true);
    setSpentStr(String(Math.round((base + add) * 100) / 100));
    setBillingCountStr(String(parsedCount + 1));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    onSave({
      name: name.trim(),
      price: Math.round(parsedPrice * 100) / 100,
      currency,
      cycle,
      nextBillingDate,
      category,
      color,
      autoRenew,
      remindDaysBefore,
      status,
      totalSpent: Math.round(parsedSpent * 100) / 100,
      billingCount: parsedCount,
      notes: notes.trim(),
      syncToTask,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 p-3 bg-black/30 backdrop-blur-xs flex items-center justify-center"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={editing ? "编辑订阅" : "添加订阅"}
        className={`w-full max-w-[468px] max-h-full overflow-hidden flex flex-col rounded-2xl border shadow-2xl animate-fade-up ${
          isDark
            ? "bg-[#242428] border-white/12 text-zinc-100"
            : "bg-white border-black/10 text-zinc-800"
        }`}
      >
        <header
          className={`px-4 py-3 flex items-center justify-between border-b shrink-0 ${
            isDark ? "border-white/8" : "border-black/[0.06]"
          }`}
        >
          <h3 className="text-[14px] font-semibold">
            {editing ? "编辑订阅" : "添加新订阅"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className={`w-6 h-6 rounded-full flex items-center justify-center cursor-pointer ${
              isDark
                ? "bg-white/8 hover:bg-white/15 text-zinc-300"
                : "bg-black/[0.05] hover:bg-black/10 text-zinc-500"
            }`}
          >
            <X size={13} />
          </button>
        </header>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
          {/* Quick Presets (Wheel horizontal scroll + Pointer drag, same UX as main pills) */}
          {!editing && (
            <div>
              <div
                className={`flex items-center justify-between gap-1 text-[11px] font-medium mb-1.5 ${
                  isDark ? "text-zinc-400" : "text-zinc-500"
                }`}
              >
                <span className="flex items-center gap-1">
                  <Sparkles size={11} className="text-[#FF9500]" />
                  常用服务模板（点击快速填充）
                </span>
                <span className="text-[10px] opacity-70">滚轮或拖动横向滑动</span>
              </div>
              <div
                ref={presetPillsRef}
                onPointerDown={handlePresetPointerDown}
                onClickCapture={(e) => {
                  if (suppressPresetClickRef.current) {
                    e.preventDefault();
                    e.stopPropagation();
                  }
                }}
                title="点击快速填充，支持鼠标滚轮横向滚动或按住拖动"
                className={`flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 select-none ${
                  draggingPresets ? "cursor-grabbing" : "cursor-grab"
                }`}
              >
                {SUBSCRIPTION_PRESETS.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    draggable={false}
                    onClick={() => applyPreset(p)}
                    className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-medium border transition-colors cursor-pointer ${
                      name === p.name
                        ? "border-[#007AFF] bg-[#007AFF]/12 text-[#007AFF]"
                        : isDark
                        ? "bg-white/[0.05] border-white/8 text-zinc-300 hover:bg-white/10"
                        : "bg-zinc-50 border-black/[0.07] text-zinc-600 hover:bg-zinc-100"
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: p.color }}
                    />
                    {p.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Name & Category */}
          <div className="grid grid-cols-[1.4fr_1fr] gap-2.5">
            <div>
              <label className={labelCls}>服务名称</label>
              <input
                type="text"
                autoFocus
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如：ChatGPT Plus、iCloud+"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>分类</label>
              <select
                value={category}
                onChange={(e) => {
                  const next = e.target.value as SubscriptionCategory;
                  setCategory(next);
                  if (!editing) setColor(SUBSCRIPTION_CATEGORIES[next].color);
                }}
                className={inputCls}
              >
                {CATEGORY_LIST.map((cat) => (
                  <option
                    key={cat.id}
                    value={cat.id}
                    className={isDark ? "bg-zinc-800 text-zinc-100" : "bg-white text-zinc-800"}
                  >
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Price, Currency, Next Billing Date */}
          <div className="grid grid-cols-[1fr_0.9fr_1.1fr] gap-2.5">
            <div>
              <label className={labelCls}>单期金额</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={priceStr}
                onChange={(e) => syncPriceChange(e.target.value)}
                placeholder="20.00"
                className={inputCls + " tabular-nums"}
              />
            </div>
            <div>
              <label className={labelCls}>币种</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className={inputCls}
              >
                {CURRENCIES.map((c) => (
                  <option
                    key={c.code}
                    value={c.code}
                    className={isDark ? "bg-zinc-800 text-zinc-100" : "bg-white text-zinc-800"}
                  >
                    {c.code} ({c.symbol})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>下次扣费日</label>
              <input
                type="date"
                required
                value={nextBillingDate}
                onChange={(e) => setNextBillingDate(e.target.value)}
                className={inputCls + " tabular-nums"}
              />
            </div>
          </div>

          {/* Billing Cycle */}
          <div>
            <label className={labelCls}>扣费周期</label>
            <div
              className={`grid grid-cols-5 gap-1 p-1 rounded-xl ${
                isDark ? "bg-white/[0.06]" : "bg-black/[0.045]"
              }`}
            >
              {CYCLE_LIST.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCycle(item.id)}
                  className={`py-1 rounded-lg text-[11.5px] font-medium transition-all cursor-pointer ${
                    cycle === item.id
                      ? isDark
                        ? "bg-[#007AFF] text-white shadow-xs"
                        : "bg-white text-[#007AFF] shadow-xs"
                      : isDark
                      ? "text-zinc-400 hover:text-zinc-200"
                      : "text-zinc-600 hover:text-zinc-900"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Historical Spent Amount */}
          <div
            className={`rounded-xl border p-2.5 space-y-2 ${
              isDark ? "bg-white/[0.03] border-white/8" : "bg-zinc-50/80 border-black/[0.06]"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className={`text-[11px] font-medium ${isDark ? "text-zinc-300" : "text-zinc-600"}`}>
                当前累计已支出（{getCurrencySymbol(currency)} {currency}）
              </span>
              {!editing ? (
                <label className="inline-flex items-center gap-1 text-[11px] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeFirstPayment}
                    onChange={(e) => handleToggleFirstPayment(e.target.checked)}
                    className="accent-[#34C759] cursor-pointer"
                  />
                  <span>计入首期</span>
                </label>
              ) : (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={handleAddOneCycleSpent}
                    className="px-2 py-0.5 rounded-md text-[10.5px] font-medium bg-[#34C759]/15 text-[#34C759] hover:bg-[#34C759]/25 cursor-pointer"
                  >
                    +1 期
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSpentManual(true);
                      setSpentStr("0");
                      setBillingCountStr("0");
                    }}
                    className={`px-2 py-0.5 rounded-md text-[10.5px] cursor-pointer ${
                      isDark ? "bg-white/8 text-zinc-400 hover:bg-white/14" : "bg-black/[0.05] text-zinc-500 hover:bg-black/10"
                    }`}
                  >
                    清零
                  </button>
                </div>
              )}
            </div>
            <div className="grid grid-cols-[1.2fr_0.75fr_auto] items-center gap-2">
              <input
                type="number"
                step="0.01"
                min="0"
                required
                aria-label="当前累计已支出金额"
                value={spentStr}
                onChange={(e) => {
                  setSpentManual(true);
                  setIncludeFirstPayment(false);
                  setSpentStr(e.target.value);
                }}
                className={inputCls + " tabular-nums"}
              />
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  step="1"
                  min="0"
                  aria-label="已扣期数"
                  value={billingCountStr}
                  onChange={(e) => {
                    setSpentManual(true);
                    setBillingCountStr(e.target.value);
                  }}
                  className={inputCls + " tabular-nums text-center"}
                />
                <span className={`text-[11px] shrink-0 ${isDark ? "text-zinc-400" : "text-zinc-500"}`}>
                  期
                </span>
              </div>
              <span className="text-[11px] tabular-nums text-[#34C759] font-semibold whitespace-nowrap">
                ≈ {formatCNY(previewSpentCNY)}
              </span>
            </div>
          </div>

          {/* Remind Days & Status */}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className={labelCls}>提前预警天数</label>
              <div className="flex gap-1">
                {REMIND_DAY_OPTIONS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setRemindDaysBefore(d)}
                    className={`flex-1 py-1 rounded-lg text-[11.5px] font-medium border transition-colors cursor-pointer ${
                      remindDaysBefore === d
                        ? "border-[#007AFF] bg-[#007AFF]/12 text-[#007AFF]"
                        : isDark
                        ? "border-white/10 text-zinc-400 hover:bg-white/6"
                        : "border-black/8 text-zinc-600 hover:bg-black/4"
                    }`}
                  >
                    {d === 0 ? "当天" : `${d}天`}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className={labelCls}>订阅状态</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as SubscriptionStatus)}
                className={inputCls}
              >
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
          </div>

          {/* Color & Switches */}
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <div className="flex items-center gap-1.5">
              {APPLE_COLORS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  title={c.name}
                  onClick={() => setColor(c.value)}
                  className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                    color.toLowerCase() === c.value.toLowerCase()
                      ? "scale-115 ring-2 ring-offset-1 ring-[#007AFF]"
                      : "hover:scale-105"
                  }`}
                  style={{ backgroundColor: c.value }}
                />
              ))}
            </div>

            <label className="inline-flex items-center gap-1.5 text-[12px] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoRenew}
                onChange={(e) => setAutoRenew(e.target.checked)}
                className="accent-[#007AFF] rounded cursor-pointer"
              />
              <span>自动续费</span>
            </label>
          </div>

          {/* Notes */}
          <div>
            <label className={labelCls}>备注（账号、付款方式或退订提示）</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="例如：绑定的招商银行 Visa 卡，试用期结束前取消"
              className={inputCls}
            />
          </div>

          {/* Sync to Reminders Task */}
          <label
            className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-[12px] cursor-pointer select-none ${
              isDark
                ? "bg-white/[0.04] border-white/8 text-zinc-200"
                : "bg-[#007AFF]/[0.04] border-[#007AFF]/15 text-zinc-700"
            }`}
          >
            <input
              type="checkbox"
              checked={syncToTask}
              onChange={(e) => setSyncToTask(e.target.checked)}
              className="accent-[#007AFF] cursor-pointer"
            />
            <BellRing size={13} className="text-[#007AFF] shrink-0" />
            <span className="flex-1">
              {hasSyncedTask
                ? "同时更新关联待办的到期提醒"
                : "同步生成待办提醒（复用系统通知与倒计时）"}
            </span>
          </label>

          {/* Live Conversion Preview & Actions */}
          <div
            className={`flex items-center justify-between pt-2 border-t ${
              isDark ? "border-white/8" : "border-black/[0.06]"
            }`}
          >
            <div className="text-[11.5px] tabular-nums">
              <span className={isDark ? "text-zinc-400" : "text-zinc-500"}>折合：</span>
              <span className="font-semibold text-[#007AFF]">{formatCNY(previewMonthly)}</span>
              <span className={isDark ? "text-zinc-500" : "text-zinc-400"}>/月 · </span>
              <span className="font-medium">{formatCNY(previewYearly)}</span>
              <span className={isDark ? "text-zinc-500" : "text-zinc-400"}>/年</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className={`px-3 py-1.5 rounded-xl text-[12px] font-medium cursor-pointer ${
                  isDark
                    ? "bg-white/8 text-zinc-300 hover:bg-white/14"
                    : "bg-black/[0.05] text-zinc-600 hover:bg-black/10"
                }`}
              >
                取消
              </button>
              <button
                type="submit"
                disabled={!canSubmit}
                className="px-4 py-1.5 rounded-xl text-[12px] font-semibold text-white bg-[#007AFF] hover:bg-[#0066D6] disabled:opacity-45 cursor-pointer shadow-xs"
              >
                {editing ? "保存修改" : "添加订阅"}
              </button>
            </div>
          </div>
        </form>
      </section>
    </div>
  );
}
