import { useEffect, useRef, useState } from "react";
import { Calendar, Clock, CornerDownLeft, Flag, Sparkles, X } from "lucide-react";
import { getTodayISO, getTomorrowISO } from "../lib/dateUtils";
import * as api from "../lib/tauriApi";
import type { ReminderList, StoreData } from "../types/todo";

export function QuickAddOverlay() {
  const [lists, setLists] = useState<ReminderList[]>([]);
  const [isDark, setIsDark] = useState(false);
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [listId, setListId] = useState("inbox");
  const [dueDate, setDueDate] = useState<string | null>(getTodayISO());
  const [dueTime, setDueTime] = useState<string>("");
  const [flagged, setFlagged] = useState(false);
  const [priority, setPriority] = useState<0 | 1 | 2 | 3>(0);
  const [saving, setSaving] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);

  const syncFromStore = (store: StoreData) => {
    setLists(store.lists);
    if (store.lists.length > 0) {
      setListId((prev) =>
        store.lists.some((l) => l.id === prev) ? prev : store.lists[0].id
      );
    }
    const sysDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    setIsDark(
      store.settings.theme === "dark" ||
        (store.settings.theme === "system" && sysDark)
    );
  };

  useEffect(() => {
    let unlistenOpen: (() => void) | null = null;
    let unlistenStore: (() => void) | null = null;

    async function init() {
      if (api.isTauriEnv()) {
        try {
          const data = await api.loadStore();
          syncFromStore(data);
        } catch {
          // ignore
        }
        unlistenOpen = await api.onQuickAddOpened(() => {
          setTitle("");
          setNotes("");
          setDueDate(getTodayISO());
          setDueTime("");
          setFlagged(false);
          setPriority(0);
          window.setTimeout(() => inputRef.current?.focus(), 30);
        });
        unlistenStore = await api.onStoreUpdated(syncFromStore);
      }
      window.setTimeout(() => inputRef.current?.focus(), 40);
    }

    init();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        api.hideQuickAdd().catch(() => {});
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      unlistenOpen?.();
      unlistenStore?.();
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    try {
      if (api.isTauriEnv()) {
        await api.addQuickTask({
          title: title.trim(),
          notes: notes.trim(),
          listId,
          dueDate,
          dueTime: dueDate && dueTime ? dueTime : null,
          flagged,
          priority,
        });
        await api.hideQuickAdd();
      }
      setTitle("");
      setNotes("");
    } finally {
      setSaving(false);
    }
  };

  const today = getTodayISO();
  const tomorrow = getTomorrowISO();

  return (
    <div className="h-full w-full p-2.5 flex items-center justify-center bg-transparent">
      <form
        onSubmit={handleSubmit}
        className={`w-full rounded-[20px] border shadow-[0_18px_48px_rgba(0,0,0,0.28)] backdrop-blur-2xl overflow-hidden transition-colors ${
          isDark
            ? "bg-[#232327]/95 border-white/14 text-zinc-100"
            : "bg-white/95 border-black/10 text-zinc-800"
        }`}
      >
        {/* Spotlight Input Row */}
        <div
          data-tauri-drag-region
          className="px-4 pt-3.5 pb-2 flex items-center gap-2.5"
        >
          <span className="w-7 h-7 rounded-full bg-[#007AFF] text-white flex items-center justify-center shrink-0 shadow-sm">
            <Sparkles size={14} />
          </span>
          <input
            ref={inputRef}
            type="text"
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="快速记一条待办事项…"
            className={`flex-1 bg-transparent text-[16px] font-medium outline-none ${
              isDark
                ? "text-white placeholder:text-zinc-500"
                : "text-zinc-900 placeholder:text-zinc-400"
            }`}
          />
          <button
            type="button"
            onClick={() => api.hideQuickAdd().catch(() => {})}
            title="关闭 (Esc)"
            className={`h-6 px-1.5 rounded-lg flex items-center gap-1 text-[11px] border transition-colors cursor-pointer ${
              isDark
                ? "border-white/10 text-zinc-400 hover:bg-white/10 hover:text-zinc-200"
                : "border-black/8 text-zinc-400 hover:bg-black/6 hover:text-zinc-700"
            }`}
          >
            <span>Esc</span>
            <X size={11} />
          </button>
        </div>

        {/* Subtle Notes Row */}
        <div className="px-4 pb-2.5 pl-[54px]">
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="补充备注（可选）"
            className={`w-full bg-transparent text-[12.5px] outline-none ${
              isDark
                ? "text-zinc-300 placeholder:text-zinc-500"
                : "text-zinc-600 placeholder:text-zinc-400"
            }`}
          />
        </div>

        {/* Bottom Quick Options Bar */}
        <div
          className={`px-3.5 py-2.5 border-t flex items-center justify-between gap-2 ${
            isDark
              ? "border-white/8 bg-white/[0.03]"
              : "border-black/[0.06] bg-zinc-50/80"
          }`}
        >
          <div className="flex items-center gap-1.5 flex-wrap">
            {/* List selector */}
            <select
              value={listId}
              onChange={(e) => setListId(e.target.value)}
              className={`h-7 px-2 rounded-lg text-[11.5px] font-medium border outline-none cursor-pointer ${
                isDark
                  ? "bg-[#2D2D32] border-white/10 text-zinc-200"
                  : "bg-white border-black/8 text-zinc-700"
              }`}
            >
              {lists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>

            {/* Today / Tomorrow */}
            <button
              type="button"
              onClick={() => setDueDate(dueDate === today ? null : today)}
              className={`h-7 px-2 rounded-lg text-[11.5px] font-medium flex items-center gap-1 cursor-pointer transition-colors ${
                dueDate === today
                  ? "bg-[#007AFF] text-white"
                  : isDark
                  ? "bg-white/8 text-zinc-300 hover:bg-white/14"
                  : "bg-white border border-black/8 text-zinc-600 hover:bg-zinc-100"
              }`}
            >
              <Calendar size={11.5} /> 今天
            </button>

            <button
              type="button"
              onClick={() => setDueDate(dueDate === tomorrow ? null : tomorrow)}
              className={`h-7 px-2 rounded-lg text-[11.5px] font-medium cursor-pointer transition-colors ${
                dueDate === tomorrow
                  ? "bg-[#FF3B30] text-white"
                  : isDark
                  ? "bg-white/8 text-zinc-300 hover:bg-white/14"
                  : "bg-white border border-black/8 text-zinc-600 hover:bg-zinc-100"
              }`}
            >
              明天
            </button>

            {/* Custom Date Picker */}
            <label
              title="选择任意日期"
              className={`h-7 px-2 rounded-lg text-[11.5px] flex items-center gap-1 border cursor-pointer ${
                dueDate && dueDate !== today && dueDate !== tomorrow
                  ? "bg-[#5856D6] border-[#5856D6] text-white"
                  : isDark
                  ? "bg-white/6 border-white/10 text-zinc-300"
                  : "bg-white border-black/8 text-zinc-600"
              }`}
            >
              <input
                type="date"
                value={dueDate || ""}
                onChange={(e) => setDueDate(e.target.value || null)}
                className={`bg-transparent outline-none text-[11px] w-[96px] cursor-pointer ${
                  isDark || (dueDate && dueDate !== today && dueDate !== tomorrow)
                    ? "[color-scheme:dark]"
                    : ""
                }`}
              />
            </label>

            {/* Optional reminder time */}
            <label
              className={`h-7 px-2 rounded-lg text-[11.5px] flex items-center gap-1 border ${
                isDark
                  ? "bg-white/6 border-white/10 text-zinc-300"
                  : "bg-white border-black/8 text-zinc-600"
              }`}
            >
              <Clock size={11.5} className="opacity-70" />
              <input
                type="time"
                value={dueTime}
                onChange={(e) => {
                  setDueTime(e.target.value);
                  if (e.target.value && !dueDate) setDueDate(today);
                }}
                className={`bg-transparent outline-none text-[11.5px] w-[62px] ${
                  isDark ? "[color-scheme:dark]" : ""
                }`}
              />
            </label>

            {/* Flag */}
            <button
              type="button"
              onClick={() => setFlagged((v) => !v)}
              title="标记旗标"
              className={`h-7 w-7 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
                flagged
                  ? "bg-[#FF9500] text-white"
                  : isDark
                  ? "bg-white/8 text-zinc-300 hover:bg-white/14"
                  : "bg-white border border-black/8 text-zinc-500 hover:bg-zinc-100"
              }`}
            >
              <Flag size={12} fill={flagged ? "white" : "none"} />
            </button>

            {/* Priority cycle */}
            <button
              type="button"
              onClick={() =>
                setPriority((p) => ((p + 1) % 4) as 0 | 1 | 2 | 3)
              }
              title="点击切换优先级"
              className={`h-7 px-2 rounded-lg text-[11.5px] font-bold cursor-pointer transition-colors ${
                priority > 0
                  ? "bg-[#007AFF]/15 text-[#007AFF]"
                  : isDark
                  ? "bg-white/8 text-zinc-400 hover:bg-white/14"
                  : "bg-white border border-black/8 text-zinc-400 hover:bg-zinc-100"
              }`}
            >
              {priority === 0 ? "!" : "!".repeat(priority)}
            </button>
          </div>

          <button
            type="submit"
            disabled={!title.trim() || saving}
            className="h-7 px-3 rounded-lg bg-[#007AFF] hover:bg-[#0066D6] disabled:opacity-40 text-white text-[12px] font-medium flex items-center gap-1 shrink-0 transition-colors cursor-pointer"
          >
            添加
            <CornerDownLeft size={12} />
          </button>
        </div>
      </form>
    </div>
  );
}
