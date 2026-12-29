import { Clock, X } from "lucide-react";
import {
  getDayAfterTomorrowISO,
  getNextWeekISO,
  getTodayISO,
  getTomorrowISO,
} from "../lib/dateUtils";
import { MiniCalendar } from "./MiniCalendar";

interface DatePickerPopoverProps {
  open: boolean;
  onClose: () => void;
  selectedDate: string | null;
  selectedTime: string | null;
  onChangeDate: (date: string | null) => void;
  onChangeTime: (time: string | null) => void;
  taskCountByDate?: Record<string, number>;
  isDark: boolean;
}

export function DatePickerPopover({
  open,
  onClose,
  selectedDate,
  selectedTime,
  onChangeDate,
  onChangeTime,
  taskCountByDate,
  isDark,
}: DatePickerPopoverProps) {
  if (!open) return null;

  const quickChips = [
    { label: "今天", value: getTodayISO() },
    { label: "明天", value: getTomorrowISO() },
    { label: "后天", value: getDayAfterTomorrowISO() },
    { label: "下周", value: getNextWeekISO() },
  ];

  return (
    <>
      {/* Click-outside backdrop */}
      <div
        className="fixed inset-0 z-40"
        onMouseDown={onClose}
      />

      <div
        className={`absolute bottom-full right-0 mb-2 z-50 w-[252px] rounded-2xl border p-3 shadow-2xl backdrop-blur-2xl space-y-2.5 animate-fade-up ${
          isDark
            ? "bg-[#242428]/98 border-white/14 text-zinc-100"
            : "bg-white/98 border-black/10 text-zinc-800"
        }`}
      >
        {/* Quick Chips */}
        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center gap-1 flex-wrap">
            {quickChips.map((chip) => {
              const active = selectedDate === chip.value;
              return (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => onChangeDate(chip.value)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                    active
                      ? "bg-[#007AFF] text-white"
                      : isDark
                      ? "bg-white/8 text-zinc-300 hover:bg-white/14"
                      : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200/80"
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>

          {selectedDate && (
            <button
              type="button"
              onClick={() => {
                onChangeDate(null);
                onChangeTime(null);
              }}
              title="清除日期"
              className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 cursor-pointer ${
                isDark
                  ? "text-zinc-400 hover:bg-white/10 hover:text-zinc-200"
                  : "text-zinc-400 hover:bg-black/6 hover:text-zinc-700"
              }`}
            >
              <X size={12} />
            </button>
          )}
        </div>

        {/* Mini Month Calendar */}
        <MiniCalendar
          selectedDate={selectedDate}
          onSelectDate={(iso) => onChangeDate(iso)}
          taskCountByDate={taskCountByDate}
          isDark={isDark}
          compact
        />

        {/* Optional Reminder Time */}
        <div
          className={`pt-2 border-t flex items-center justify-between gap-2 ${
            isDark ? "border-white/8" : "border-black/[0.06]"
          }`}
        >
          <label
            className={`flex items-center gap-1.5 text-[11.5px] ${
              isDark ? "text-zinc-400" : "text-zinc-500"
            }`}
          >
            <Clock size={12} />
            <span>提醒时间</span>
          </label>
          <div className="flex items-center gap-1.5">
            <input
              type="time"
              value={selectedTime || ""}
              onChange={(e) => {
                const v = e.target.value || null;
                onChangeTime(v);
                if (v && !selectedDate) {
                  onChangeDate(getTodayISO());
                }
              }}
              className={`px-2 py-0.5 rounded-lg text-[11.5px] border outline-none ${
                isDark
                  ? "bg-white/6 border-white/10 text-zinc-200 [color-scheme:dark]"
                  : "bg-zinc-50 border-black/8 text-zinc-700"
              }`}
            />
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 py-1 rounded-lg bg-[#007AFF] hover:bg-[#0066D6] text-white text-[11px] font-medium cursor-pointer"
            >
              确定
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
