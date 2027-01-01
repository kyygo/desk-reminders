import { useEffect, useRef, useState } from "react";
import { Calendar, CornerDownLeft, Flag, Sparkles, X } from "lucide-react";
import { formatDateISO } from "../lib/dateUtils";
import { parseQuickTask } from "../lib/quickParse";
import { repeatLabels } from "../lib/repeat";
import * as api from "../lib/tauriApi";
import type { ReminderList, ReminderTask, StoreData } from "../types/todo";

type Overrides = Partial<Pick<ReminderTask, "dueDate" | "dueTime" | "priority" | "listId" | "repeat">>;

export function QuickAddOverlay() {
  const [lists, setLists] = useState<ReminderList[]>([]);
  const [isDark, setIsDark] = useState(false);
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [lastList, setLastList] = useState("inbox");
  const [flagged, setFlagged] = useState(false);
  const [manual, setManual] = useState<Overrides>({});
  const [smart, setSmart] = useState(true);
  const [now, setNow] = useState(() => new Date());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!api.isTauriEnv()) return;
    let active = true;
    let generation = 0;
    const sync = (store: StoreData) => {
      if (!active) return;
      setLists(store.lists);
      setIsDark(
        store.settings.theme === "dark" ||
        (store.settings.theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches)
      );
    };
    const refresh = () => {
      const request = ++generation;
      api.loadStore().then((store) => {
        if (request === generation) sync(store);
      }).catch(() => {
        if (active && request === generation) setError("清单加载失败，请重新打开速记窗口");
      });
    };
    const listeners = [
      api.onQuickAddOpened(() => {
        if (!active) return;
        setTitle("");
        setNotes("");
        setManual({});
        setSmart(true);
        setNow(new Date());
        setFlagged(false);
        setError("");
        refresh();
        window.requestAnimationFrame(() => { if (active) inputRef.current?.focus(); });
      }),
      api.onStoreUpdated((store) => {
        generation++;
        sync(store);
      }),
    ];
    for (const listener of listeners) {
      listener.catch(() => { if (active) setError("速记窗口未连接，请重新启动应用"); });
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

  const today = formatDateISO(now);
  const tomorrow = formatDateISO(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  const parsed = smart ? parseQuickTask(title, lists, now) : { title: title.trim() };
  const recognized = parsed.title !== title.trim();
  const listId = [manual.listId, parsed.listId, lastList].find((id) =>
    lists.some((list) => list.id === id)
  ) ?? lists[0]?.id ?? "inbox";
  const dueDate = manual.dueDate === undefined ? parsed.dueDate ?? today : manual.dueDate;
  const dueTime = dueDate ? manual.dueTime ?? parsed.dueTime ?? "" : "";
  const priority = manual.priority ?? parsed.priority ?? 0;
  const repeat = dueDate ? manual.repeat ?? parsed.repeat ?? "none" : "none";

  const changeDate = (date: string | null) => {
    setManual({ ...manual, dueDate: date });
  };

  const close = () => {
    if (api.isTauriEnv() && !saving) {
      api.hideQuickAdd().catch(() => setError("无法关闭速记窗口"));
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!parsed.title || saving) return;
    if (!api.isTauriEnv()) {
      setError("请在桌面客户端中保存速记");
      return;
    }
    setError("");
    setSaving(true);
    try {
      await api.addQuickTask({
        title: parsed.title,
        notes: notes.trim(),
        listId,
        dueDate,
        dueTime: dueTime || null,
        flagged,
        priority,
        repeat,
      });
      setLastList(listId);
      setTitle("");
      setNotes("");
      await api.hideQuickAdd().catch(() => setError("已保存，无法自动关闭窗口"));
    } catch (reason) {
      setError("未保存，请重试 · " + String(reason));
    } finally {
      setSaving(false);
    }
  };

  const option = "h-7 rounded-lg px-2 text-[12px] border cursor-pointer transition-colors " +
    (isDark
      ? "bg-[#303035] border-white/10 text-zinc-200 hover:bg-[#39393F]"
      : "bg-white border-black/10 text-zinc-700 hover:bg-zinc-50");
  const selected = "h-7 rounded-lg px-2 text-[12px] bg-[#007AFF] text-white cursor-pointer";
  const summary = recognized ? "将保存为「" + parsed.title + "」" :
    smart ? "可识别日期、时间、重复、#清单 和 !! 优先级" : "按原文保存，可在下方手动设置";

  return (
    <div className="h-full w-full p-2.5 flex items-center justify-center bg-transparent">
      <form
        onSubmit={handleSubmit}
        onKeyDown={(event) => {
          if (event.key === "Escape" && !event.nativeEvent.isComposing) close();
        }}
        className={
          "w-full max-h-full rounded-[20px] border shadow-[0_10px_24px_rgba(0,0,0,0.18)] backdrop-blur-2xl overflow-y-auto " +
          (isDark
            ? "bg-[#232327]/95 border-white/14 text-zinc-100 [color-scheme:dark]"
            : "bg-white/95 border-black/10 text-zinc-800")
        }
      >
        <fieldset disabled={saving} className="min-w-0">
          <div data-tauri-drag-region className="px-4 pt-3 pb-1 flex items-center gap-2.5">
            <span className="size-7 rounded-full bg-[#007AFF] text-white grid place-items-center shrink-0">
              <Sparkles size={15} />
            </span>
            <input
              ref={inputRef}
              type="text"
              aria-label="待办标题"
              autoFocus
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                setNow(new Date());
                setError("");
              }}
              placeholder="明天下午3点开组会 #工作任务 !!"
              className="min-w-0 flex-1 bg-transparent text-[16px] font-medium outline-none placeholder:text-zinc-400"
            />
            <button
              type="button"
              onClick={close}
              title="关闭 (Esc)"
              className="h-6 px-1.5 rounded-md flex items-center gap-1 text-[11px] border border-current/15 opacity-70 hover:opacity-100 cursor-pointer"
            >
              Esc <X size={11} />
            </button>
          </div>
          <input
            type="text"
            value={notes}
            aria-label="备注"
            onChange={(event) => setNotes(event.target.value)}
            placeholder="补充备注（可选）"
            className="w-full h-6 pl-[54px] pr-4 bg-transparent text-[12.5px] outline-none opacity-80 placeholder:text-zinc-400"
          />

          <div className="h-9 flex items-center gap-2 px-4 text-[11.5px]">
            <button
              type="button"
              aria-label="智能识别"
              aria-pressed={smart}
              onClick={() => setSmart(!smart)}
              title={smart ? "关闭识别，保留输入原文" : "启用智能识别"}
              className={"rounded-md px-2 py-1 font-medium cursor-pointer " + (smart
                ? isDark ? "bg-sky-500/15 text-sky-300" : "bg-[#007AFF]/10 text-blue-600"
                : "bg-zinc-500/10")}
            >
              {smart ? recognized ? "保留原文" : "智能识别" : "开启识别"}
            </button>
            <span
              role={error ? "alert" : "status"}
              title={error || summary}
              className={"flex-1 truncate " + (error ? "text-red-500" : recognized ? "font-medium" : "opacity-65")}
            >
              {error || summary}
            </span>
            {Object.keys(manual).length > 0 && (
              <button
                type="button"
                onClick={() => setManual({})}
                className="cursor-pointer opacity-70 hover:opacity-100"
              >
                重置手动修改
              </button>
            )}
          </div>

          <div className={"border-t px-4 py-2 space-y-1.5 " + (isDark
            ? "border-white/10 bg-white/[0.03]" : "border-black/[0.06] bg-zinc-50/80")}>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => changeDate(dueDate === today ? null : today)}
                className={(dueDate === today ? selected : option) + " flex items-center gap-1"}
              >
                <Calendar size={12} /> 今天
              </button>
              <button
                type="button"
                onClick={() => changeDate(dueDate === tomorrow ? null : tomorrow)}
                className={dueDate === tomorrow ? selected : option}
              >
                明天
              </button>
              <input
                aria-label="到期日期"
                type="date"
                className={option + " w-[140px]"}
                value={dueDate || ""}
                onChange={(event) => changeDate(event.target.value || null)}
              />
              <input
                aria-label="提醒时间"
                type="time"
                className={option + " w-[120px]"}
                value={dueTime}
                onChange={(event) => setManual({
                  ...manual, dueTime: event.target.value,
                  ...(!dueDate && event.target.value ? { dueDate: today } : {}),
                })}
              />
              <select
                aria-label="重复频率"
                className={option + " ml-auto w-[112px]"}
                value={repeat}
                onChange={(event) => setManual({
                  ...manual, repeat: event.target.value as Overrides["repeat"],
                  ...(!dueDate && event.target.value !== "none" ? { dueDate: today } : {}),
                })}
              >
                {Object.entries(repeatLabels).map(([key, label]) =>
                  <option key={key} value={key}>{label}</option>
                )}
              </select>
            </div>
            <div className="flex items-center gap-1.5">
              <select
                aria-label="选择清单"
                value={listId}
                onChange={(event) => setManual({ ...manual, listId: event.target.value })}
                className={option + " min-w-[110px] max-w-[215px] truncate"}
              >
                {lists.map((list) => <option key={list.id} value={list.id}>{list.name}</option>)}
                {!lists.length && <option value="inbox">提醒事项</option>}
              </select>
              <button
                type="button"
                onClick={() => setFlagged(!flagged)}
                title="标记旗标"
                aria-pressed={flagged}
                className={flagged ? selected + " !bg-[#F78A00]" : option}
              >
                <Flag size={13} fill={flagged ? "currentColor" : "none"} />
              </button>
              <select
                aria-label="优先级"
                className={option}
                value={priority}
                onChange={(event) => setManual({
                  ...manual, priority: Number(event.target.value) as ReminderTask["priority"],
                })}
              >
                <option value={0}>无优先级</option>
                <option value={1}>! 低</option>
                <option value={2}>!! 中</option>
                <option value={3}>!!! 高</option>
              </select>
              <button
                type="submit"
                disabled={!parsed.title || saving}
                className={selected + " ml-auto !px-4 flex items-center gap-1 font-medium hover:bg-[#0066D6] disabled:opacity-45"}
              >
                {saving ? "保存中" : "添加"} <CornerDownLeft size={12} />
              </button>
            </div>
          </div>
        </fieldset>
      </form>
    </div>
  );
}
