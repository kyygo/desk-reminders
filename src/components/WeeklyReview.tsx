import { useMemo, useState } from "react";
import { ChartColumn, X } from "lucide-react";
import { formatDateISO, getTodayISO, parseISODate } from "../lib/dateUtils";
import type { StoreData } from "../types/todo";

interface Props {
  store: StoreData;
  isDark: boolean;
  onClose: () => void;
}

const weeks = 18;
const weekday = ["日", "一", "二", "三", "四", "五", "六"];

function summarize(tasks: StoreData["tasks"], lists: StoreData["lists"], today: string) {
  // Shift calendar dates in local time, including across year and daylight saving boundaries.
  const end = parseISODate(today);
  const at = (offset: number) => new Date(end.getFullYear(), end.getMonth(), end.getDate() + offset);
  const start = formatDateISO(at(-6));
  const counts = new Map<string, number>();
  const totals = new Map<string, number>();
  let total = 0;
  for (const task of tasks) {
    if (!task.completed || task.completedAt == null) continue;
    const date = new Date(task.completedAt);
    if (!Number.isFinite(date.getTime())) continue;
    const day = formatDateISO(date);
    if (day > today) continue;
    counts.set(day, (counts.get(day) ?? 0) + 1);
    if (day >= start) {
      totals.set(task.listId, (totals.get(task.listId) ?? 0) + 1);
      total++;
    }
  }
  let streak = 0;
  while (counts.has(formatDateISO(at(-streak)))) streak++;
  const dayAt = (offset: number) => {
    const date = at(offset);
    const iso = formatDateISO(date);
    const count = counts.get(iso) ?? 0;
    return { iso, count, date, label: date.getMonth() + 1 + "月" + date.getDate() + "日 · " + count + " 项" };
  };
  const days = Array.from({ length: 7 }, (_, i) => dayAt(i - 6));
  const max = Math.max(1, ...days.map((d) => d.count));
  const first = -(weeks - 1) * 7 - ((end.getDay() + 6) % 7);
  const calendar = Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, i) => dayAt(first + w * 7 + i))
  );
  const groups = lists.map((list) => ({ ...list, count: totals.get(list.id) ?? 0 }))
    .filter((list) => list.count > 0)
    .sort((a, b) => b.count - a.count);
  return { streak, total, days, max, calendar, groups };
}

export function WeeklyReview({ store, isDark, onClose }: Props) {
  const today = getTodayISO();
  const { streak, total, days, max, calendar, groups } = useMemo(
    () => summarize(store.tasks, store.lists, today), [store.tasks, store.lists, today],
  );
  const [detail, setDetail] = useState("");
  const muted = isDark ? "text-zinc-400" : "text-zinc-500";
  const track = isDark ? "bg-white/8" : "bg-zinc-100";
  const colors = isDark
    ? ["#39393F", "#204D75", "#2677BB", "#469EF4", "#8ECFFF"]
    : ["#EDEFF2", "#C6E2FF", "#8FC8FF", "#419CF9", "#0069D6"];
  const heading = "font-semibold text-[12.5px]";
  return (
    <div className="fixed inset-0 z-50 p-2 bg-black/25 backdrop-blur-xs flex items-center justify-center"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <section role="dialog" aria-modal="true" aria-label="完成统计"
        className={"max-h-full w-full max-w-[412px] overflow-hidden flex flex-col border rounded-2xl shadow-2xl animate-fade-up text-[12px] tabular-nums " +
          (isDark ? "bg-[#252529] border-white/12 text-zinc-100" : "bg-white border-black/10 text-zinc-800")}>
        <div className="flex items-center justify-between px-4 pt-3.5 pb-3 shrink-0">
          <h3 className="flex items-center gap-1.5 text-[14px] font-semibold">
            <ChartColumn size={16} className="text-[#348CF4]" /> 完成统计
          </h3>
          <button type="button" autoFocus aria-label="关闭" onClick={onClose}
            className={"rounded-full p-1.5 cursor-pointer hover:opacity-75 " + track}><X size={14} /></button>
        </div>
        <div className="min-h-0 overflow-y-auto px-4 pb-4 space-y-4">
          <dl className={"grid grid-cols-3 py-2.5 rounded-xl text-center " + (isDark ? "bg-white/5" : "bg-[#F4F7FC]")}>
            {[
              { label: "今天完成", value: days[6].count, unit: "项" },
              { label: "近 7 天", value: total, unit: "项" },
              { label: "连续完成", value: streak, unit: "天", tip: "从今天往前，每天至少完成一项" },
            ].map(({ label, value, unit, tip }) => (
              <div key={label} title={tip}>
                <dt className={"text-[11px] " + muted}>{label}</dt>
                <dd className="font-semibold text-[21px] tracking-tight leading-tight mt-1">
                  {value}<span className={"ml-1 font-normal text-[11px] " + muted}>{unit}</span>
                </dd>
              </div>
            ))}
          </dl>
          <div>
            <h4 className={heading}>近 7 天完成趋势</h4>
            <div className="grid grid-cols-7 mt-1">
              {days.map(({ iso, count, label, date }) => (
                <div key={iso} title={label} className="text-[10.5px] text-center">
                  <div className="h-[72px] flex flex-col justify-end items-center gap-1">
                    <span className={count ? "font-medium" : muted}>{count}</span>
                    <div className="rounded-t-md w-[54%] max-w-7"
                      style={{ height: count ? Math.max(4, 49 * count / max) : 2,
                        backgroundColor: !count ? colors[0] : iso === today ? colors[4] : colors[2] }} />
                  </div>
                  <div className={"pt-1.5 " + (iso === today ? "font-medium" : muted)}>
                    {iso === today ? "今天" : "周" + weekday[date.getDay()]}
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <h4 className={heading}>近 7 天清单分布</h4>
            {!groups.length && <p className={"text-[11px] " + muted}>这 7 天还没有完成记录。</p>}
            {groups.map((list) => (
              <div key={list.id} className="grid grid-cols-[32%_1fr_auto] items-center gap-2 text-[11.5px]">
                <span title={list.name} className="truncate">{list.name}</span>
                <div className={"overflow-hidden rounded-full h-1.5 " + track}>
                  <div className="h-full min-w-px rounded-full" style={{ backgroundColor: list.color, width: list.count / total * 100 + "%" }} />
                </div>
                <span className={muted}>{list.count} 项</span>
              </div>
            ))}
          </div>
          <div>
            <div className="flex items-center justify-between gap-2">
              <h4 className={heading}>近 {weeks} 周记录</h4>
              <span className={"text-[11px] " + muted}>{detail || days[6].label}</span>
            </div>
            <div className="grid gap-[3px] mt-1.5 text-[10px]" onMouseLeave={() => setDetail("")}
              style={{ gridTemplateColumns: "14px repeat(" + weeks + ", minmax(0, 1fr))" }}>
              <div className={"grid grid-rows-[16px_repeat(7,1fr)] gap-[3px] leading-none items-center " + muted}>
                {["", "一", "", "三", "", "五", "", "日"].map((label, i) => <span key={i}>{label}</span>)}
              </div>
              {calendar.map((column, i) => {
                const first = column.find(({ iso, date }) => iso <= today && date.getDate() === 1);
                return (
                  <div key={column[0].iso} className="flex flex-col gap-[3px] min-w-0">
                    <span className={"h-4 whitespace-nowrap " + muted}>
                      {first && i < weeks - 1 ? first.date.getMonth() + 1 + "月" : ""}
                    </span>
                    {column.map(({ iso, label, count }) => (
                      iso > today ? <span key={iso} className="aspect-square" />
                        : <span key={iso} title={label} aria-label={label} role="img" onMouseEnter={() => setDetail(label)}
                            className={"aspect-square rounded-[3px] hover:outline hover:outline-[#438FDE] " +
                              (iso === today ? "ring-1 ring-[#438FDE]" : "")}
                            style={{ backgroundColor: colors[Math.min(count, 4)] }} />
                    ))}
                  </div>
                );
              })}
            </div>
            <div className={"mt-2 flex items-center gap-1 text-[10px] " + muted}>
              周一至周日<span className="ml-auto">0</span>
              {colors.map((color) => <span key={color} className="size-2.5 rounded-[2px]" style={{ backgroundColor: color }} />)}
              4 项及以上
            </div>
          </div>
          <p className={"text-[11px] leading-relaxed " + muted}>
            仅统计有完成时间且尚未清除的记录。删除或清空已完成任务后，统计会随之更新。
          </p>
        </div>
      </section>
    </div>
  );
}
