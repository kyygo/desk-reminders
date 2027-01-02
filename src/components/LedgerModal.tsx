import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { getTodayISO } from "../lib/dateUtils";
import { getLedgerCategories } from "../lib/ledger";
import { CURRENCIES, formatCNY, toCNY } from "../lib/subscriptions";
import type {
  CurrencyCode,
  LedgerCategory,
  LedgerEntry,
  LedgerType,
} from "../types/todo";

export interface LedgerDraft {
  type: LedgerType;
  amount: number;
  currency: CurrencyCode;
  category: LedgerCategory;
  title: string;
  date: string;
  notes: string;
}

interface LedgerModalProps {
  open: boolean;
  editing: LedgerEntry | null;
  defaultDate?: string;
  rates: Record<CurrencyCode, number>;
  isDark: boolean;
  onClose: () => void;
  onSave: (draft: LedgerDraft) => void;
}

export function LedgerModal({
  open,
  editing,
  defaultDate,
  rates,
  isDark,
  onClose,
  onSave,
}: LedgerModalProps) {
  const [type, setType] = useState<LedgerType>("expense");
  const [amountStr, setAmountStr] = useState("");
  const [currency, setCurrency] = useState<CurrencyCode>("CNY");
  const [category, setCategory] = useState<LedgerCategory>("food");
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(getTodayISO);
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setType(editing.type);
      setAmountStr(String(editing.amount));
      setCurrency(editing.currency);
      setCategory(editing.category);
      setTitle(editing.title);
      setDate(editing.date);
      setNotes(editing.notes);
    } else {
      setType("expense");
      setAmountStr("");
      setCurrency("CNY");
      setCategory("food");
      setTitle("");
      setDate(defaultDate || getTodayISO());
      setNotes("");
    }
  }, [open, editing, defaultDate]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.isComposing) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const categories = getLedgerCategories(type);
  const parsedAmount = Number(amountStr);
  const validAmount = Number.isFinite(parsedAmount) && parsedAmount >= 0 && amountStr.trim() !== "";
  const canSubmit = validAmount && title.trim().length > 0 && Boolean(date);
  const previewCNY = validAmount ? toCNY(parsedAmount, currency, rates) : 0;

  const inputCls =
    "w-full rounded-xl px-2.5 py-1.5 text-[12.5px] border outline-none transition-colors " +
    (isDark
      ? "bg-white/[0.06] border-white/10 text-zinc-100 focus:border-[#34C759] [color-scheme:dark]"
      : "bg-zinc-50 border-black/10 text-zinc-800 focus:bg-white focus:border-[#34C759]");
  const labelCls =
    "block text-[11px] font-medium mb-1 " + (isDark ? "text-zinc-400" : "text-zinc-500");

  const switchType = (next: LedgerType) => {
    setType(next);
    const list = getLedgerCategories(next);
    if (!list.some((c) => c.id === category)) {
      setCategory(list[0].id);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    onSave({
      type,
      amount: Math.round(parsedAmount * 100) / 100,
      currency,
      category,
      title: title.trim(),
      date,
      notes: notes.trim(),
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
        aria-label={editing ? "编辑账单" : "记一笔"}
        className={`w-full max-w-[430px] max-h-full overflow-hidden flex flex-col rounded-2xl border shadow-2xl animate-fade-up ${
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
            {editing ? "编辑账单记录" : "记一笔"}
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
          {/* Expense / Income Toggle */}
          <div
            className={`grid grid-cols-2 p-1 rounded-xl text-[12.5px] font-semibold ${
              isDark ? "bg-white/[0.06]" : "bg-black/[0.045]"
            }`}
          >
            <button
              type="button"
              onClick={() => switchType("expense")}
              className={`py-1.5 rounded-lg transition-all cursor-pointer ${
                type === "expense"
                  ? "bg-[#FF3B30] text-white shadow-xs"
                  : isDark
                  ? "text-zinc-400 hover:text-zinc-200"
                  : "text-zinc-600 hover:text-zinc-900"
              }`}
            >
              支出
            </button>
            <button
              type="button"
              onClick={() => switchType("income")}
              className={`py-1.5 rounded-lg transition-all cursor-pointer ${
                type === "income"
                  ? "bg-[#34C759] text-white shadow-xs"
                  : isDark
                  ? "text-zinc-400 hover:text-zinc-200"
                  : "text-zinc-600 hover:text-zinc-900"
              }`}
            >
              收入
            </button>
          </div>

          {/* Amount, Currency, Date */}
          <div className="grid grid-cols-[1.1fr_0.85fr_1.15fr] gap-2">
            <div>
              <label className={labelCls}>金额</label>
              <input
                type="number"
                step="0.01"
                min="0"
                autoFocus
                required
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                placeholder="35.00"
                className={inputCls + " tabular-nums font-semibold"}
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
                    className={isDark ? "bg-zinc-800" : "bg-white"}
                  >
                    {c.code} ({c.symbol})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>日期</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={inputCls + " tabular-nums"}
              />
            </div>
          </div>

          {/* Title */}
          <div>
            <label className={labelCls}>项目名称</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={type === "expense" ? "例如：午饭、打车、买书" : "例如：月薪、差旅报销"}
              className={inputCls}
            />
          </div>

          {/* Category Grid */}
          <div>
            <label className={labelCls}>分类</label>
            <div className="grid grid-cols-4 gap-1.5">
              {categories.map((cat) => {
                const active = category === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategory(cat.id)}
                    className={`px-2 py-1.5 rounded-xl text-[11.5px] font-medium border flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                      active
                        ? "text-white border-transparent shadow-xs"
                        : isDark
                        ? "bg-white/[0.04] border-white/8 text-zinc-300 hover:bg-white/10"
                        : "bg-zinc-50 border-black/[0.06] text-zinc-600 hover:bg-zinc-100"
                    }`}
                    style={active ? { backgroundColor: cat.color } : undefined}
                  >
                    {!active && (
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: cat.color }}
                      />
                    )}
                    <span className="truncate">{cat.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className={labelCls}>备注（可选）</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="补充支付方式、商家或事由"
              className={inputCls}
            />
          </div>

          {/* Footer */}
          <div
            className={`flex items-center justify-between pt-2 border-t ${
              isDark ? "border-white/8" : "border-black/[0.06]"
            }`}
          >
            <div className="text-[11.5px] tabular-nums">
              {currency !== "CNY" && validAmount ? (
                <span className={isDark ? "text-zinc-400" : "text-zinc-500"}>
                  按当前汇率折合{" "}
                  <strong className="text-[#34C759]">{formatCNY(previewCNY)}</strong>
                </span>
              ) : (
                <span className={isDark ? "text-zinc-500" : "text-zinc-400"}>
                  与订阅雷达共用实时汇率
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className={`px-3 py-1.5 rounded-xl text-[12px] cursor-pointer ${
                  isDark ? "bg-white/8 text-zinc-300" : "bg-black/[0.05] text-zinc-600"
                }`}
              >
                取消
              </button>
              <button
                type="submit"
                disabled={!canSubmit}
                className={`px-4 py-1.5 rounded-xl text-[12px] font-semibold text-white disabled:opacity-45 cursor-pointer ${
                  type === "income"
                    ? "bg-[#34C759] hover:bg-[#28B34B]"
                    : "bg-[#FF3B30] hover:bg-[#E02E24]"
                }`}
              >
                {editing ? "保存修改" : "保存记录"}
              </button>
            </div>
          </div>
        </form>
      </section>
    </div>
  );
}
