import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { buildMonthGrid, getTodayISO, parseISODate } from "../lib/dateUtils";

interface MiniCalendarProps {
  selectedDate: string | null;
  onSelectDate: (iso: string) => void;
  taskCountByDate?: Record<string, number>;
  isDark: boolean;
  compact?: boolean;
}

const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"];

export function MiniCalendar({
  selectedDate,
  onSelectDate,
  taskCountByDate,
  isDark,
  compact = false,
}: MiniCalendarProps) {
  const initialDate = useMemo(
    () => parseISODate(selectedDate || getTodayISO()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());

  // Sync displayed month when selectedDate jumps externally
  useEffect(() => {
    if (!selectedDate) return;
    const d = parseISODate(selectedDate);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  }, [selectedDate]);

  const todayISO = getTodayISO();
  const cells = useMemo(
    () => buildMonthGrid(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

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

  const goToday = () => {
    const now = new Date();
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    onSelectDate(todayISO);
  };

  return (
    <div className="w-full select-none">
      {/* Month Header */}
      <div
        className={`flex items-center justify-between ${
          compact ? "mb-1.5" : "mb-2.5"
        }`}
      >
        <span
          className={`font-semibold tracking-tight tabular-nums ${
            compact ? "text-[12.5px]" : "text-[13.5px]"
          } ${isDark ? "text-zinc-100" : "text-zinc-800"}`}
        >
          {viewYear}年{viewMonth + 1}月
        </span>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={goToday}
            className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
              isDark
                ? "text-[#5AC8FA] hover:bg-white/10"
                : "text-[#007AFF] hover:bg-[#007AFF]/10"
            }`}
          >
            今天
          </button>
          <button
            type="button"
            onClick={goPrevMonth}
            title="上个月"
            className={`w-6 h-6 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
              isDark
                ? "text-zinc-300 hover:bg-white/10"
                : "text-zinc-600 hover:bg-black/6"
            }`}
          >
            <ChevronLeft size={14} />
          </button>
          <button
            type="button"
            onClick={goNextMonth}
            title="下个月"
            className={`w-6 h-6 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
              isDark
                ? "text-zinc-300 hover:bg-white/10"
                : "text-zinc-600 hover:bg-black/6"
            }`}
          >
            <ChevronRight size={14} />
          </button>
        </div>
      </div>

      {/* Weekday Row */}
      <div className="grid grid-cols-7 mb-1">
        {WEEKDAYS.map((w, idx) => (
          <div
            key={w}
            className={`text-center text-[10.5px] font-medium ${
              idx >= 5
                ? isDark
                  ? "text-zinc-500"
                  : "text-zinc-400"
                : isDark
                ? "text-zinc-400"
                : "text-zinc-500"
            }`}
          >
            {w}
          </div>
        ))}
      </div>

      {/* Day Grid */}
      <div className="grid grid-cols-7 gap-y-0.5">
        {cells.map((cell) => {
          const isSelected = selectedDate === cell.iso;
          const isToday = cell.iso === todayISO;
          const count = taskCountByDate?.[cell.iso] || 0;

          return (
            <button
              key={cell.iso}
              type="button"
              onClick={() => onSelectDate(cell.iso)}
              className={`relative mx-auto flex flex-col items-center justify-center rounded-xl transition-all cursor-pointer tabular-nums ${
                compact ? "w-7 h-7 text-[11.5px]" : "w-8 h-8 text-[12.5px]"
              } ${
                isSelected
                  ? "bg-[#007AFF] text-white font-semibold shadow-sm"
                  : isToday
                  ? isDark
                    ? "bg-[#FF3B30]/20 text-[#FF6961] font-semibold"
                    : "bg-[#FF3B30]/12 text-[#FF3B30] font-semibold"
                  : cell.inMonth
                  ? isDark
                    ? "text-zinc-200 hover:bg-white/10"
                    : "text-zinc-700 hover:bg-black/[0.06]"
                  : isDark
                  ? "text-zinc-600 hover:bg-white/6"
                  : "text-zinc-300 hover:bg-black/[0.04]"
              }`}
            >
              <span className="leading-none">{cell.day}</span>
              {count > 0 && (
                <span
                  className={`mt-0.5 rounded-full ${
                    compact ? "w-1 h-1" : "w-1.5 h-1.5"
                  }`}
                  style={{
                    backgroundColor: isSelected
                      ? "#FFFFFF"
                      : isToday
                      ? "#FF3B30"
                      : "#007AFF",
                  }}
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
