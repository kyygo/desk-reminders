import { useEffect, useMemo, useState } from "react";
import { CalendarDays, Check, ChevronDown, ChevronLeft, Flag, Hourglass, Plus, X } from "lucide-react";
import { getTomorrowISO } from "../lib/dateUtils";
import { selectCountdowns, type Countdown, type Urgency } from "../lib/countdown";
import type { ReminderList, ReminderTask } from "../types/todo";
import { AdvancePicker, upcomingAdvances } from "./AdvancePicker";
import { TaskItem } from "./TaskItem";

interface Props {
  tasks: ReminderTask[];
  lists: ReminderList[];
  isDark: boolean;
  pendingCompleteIds: Set<string>;
  onAddTask: (input: { title: string; dueDate: string; dueTime: string | null; listId?: string; flagged?: boolean; advanceMinutes?: number[] }) => void;
  onToggleComplete: (taskId: string) => void;
  onUpdateTask: (id: string, patch: Partial<ReminderTask>) => void;
  onDeleteTask: (id: string) => void;
  onSkipTask: (id: string) => void;
  onSnooze: (id: string, minutes: number) => void;
  windowKey: string;
}

function useMinuteClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: number;
    const refresh = () => {
      window.clearTimeout(timer);
      setNow(new Date());
      timer = window.setTimeout(refresh, 60_000 - Date.now() % 60_000 + 30);
    };
    refresh();
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  return now;
}

const colors: Record<Urgency, [string, string]> = {
  late: ["#DB3545", "#FF7983"],
  today: ["#CA5B0B", "#FFAD61"],
  soon: ["#956210", "#FBC866"],
  later: ["#246AD1", "#7AB5FF"],
};

function CountdownRow({ entry, list, first, pending, isDark, elapsed, onEdit, onComplete }: {
  entry: Countdown; list?: ReminderList; first: boolean; pending: boolean;
  isDark: boolean; elapsed: boolean; onEdit: () => void; onComplete: () => void;
}) {
  const { task, urgency, dateLabel, remaining, percent } = entry;
  const accent = colors[urgency][isDark ? 1 : 0];
  const time = elapsed ? entry.elapsed : remaining;
  const color = list?.color || accent;
  return (
    <div className={"flex items-start gap-2.5 rounded-2xl px-3 py-3 " +
      (pending ? "opacity-50 " : "") +
      (first ? "bg-[var(--deadline-tint)] [.is-clear_&]:bg-transparent" : "hover:bg-zinc-500/7")}
      style={first ? { "--deadline-tint": accent + (isDark ? "1F" : "10") } as React.CSSProperties : undefined}>
      <button type="button" aria-label={(pending ? "取消完成 " : "完成 ") + task.title}
        onClick={onComplete} className="mt-[2px] shrink-0 size-[18px] border-2 rounded-full cursor-pointer grid place-items-center hover:scale-110"
        style={{ borderColor: color, backgroundColor: pending ? color : "transparent" }}>
        {pending && <Check size={11} strokeWidth={3} className="text-white"/>}
      </button>
      <button type="button" onClick={onEdit} aria-label={"编辑 " + task.title}
        className="text-left flex-1 min-w-0 cursor-pointer" title={task.title + " · " + dateLabel}>
        <span className="flex items-center gap-1.5">
          <span className={"task-title truncate font-semibold leading-[21px] " + (first ? "text-[15px]" : "text-[13.5px]")}>
            {task.title || "无标题"}
          </span>
          {task.flagged && <Flag size={11} fill="currentColor" className="text-orange-500 shrink-0" aria-label="重要"/>}
        </span>
        <span className="flex gap-1.5 items-center text-[11px] opacity-75 mt-0.5">
          <span className="truncate">{list?.name}</span>
          <span className="shrink-0 tabular-nums">· {dateLabel}</span>
        </span>
        <span className="flex items-baseline justify-between flex-wrap gap-x-1 mt-1 tabular-nums">
          <span className="flex flex-wrap items-baseline gap-x-1 font-medium" style={{ color: accent }}>
            {elapsed && (urgency === "late" ? "已逾期 · 用时 " : "已用 ")}
            {time.split(/(\d+)/).map((piece, i) =>
              <span key={i} className={i % 2 ? (first ? "text-[24px]" : "text-[16px]") +
                " font-semibold leading-tight tracking-tight" : first ? "text-[14px]" : "text-[12px]"}>{piece}</span>)}
          </span>
          <span className="ml-auto text-[10.5px] opacity-60" title="从创建至截止已用时间占比">{percent}%</span>
        </span>
        <span role="progressbar" aria-label="已用时间占比" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}
          className="block mt-1.5 h-[3px] overflow-hidden rounded-full bg-zinc-500/15">
          <span className="block h-full rounded-full" style={{ width: percent + "%", backgroundColor: accent }}/>
        </span>
      </button>
    </div>
  );
}

function NewDeadline({ lists, filter, isDark, onAdd, onClose }: {
  lists: ReminderList[]; filter: string; isDark: boolean; onAdd: Props["onAddTask"]; onClose: () => void;
}) {
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(getTomorrowISO);
  const [time, setTime] = useState("");
  const [advances, setAdvances] = useState<number[]>([]);
  const [listId, setListId] = useState(filter.startsWith("list:") ? filter.slice(5) : lists[0]?.id);
  const [flagged, setFlagged] = useState(filter === "flagged");
  const input = "w-full min-w-0 rounded-lg px-2 py-1.5 border " +
    (isDark ? "bg-zinc-800 border-white/10 [color-scheme:dark]" : "bg-zinc-50 border-black/8");
  return (
    <form className={"task-inspector mx-3 p-3 rounded-2xl text-[12px] space-y-2 shadow-sm " + (isDark ? "bg-zinc-900" : "bg-white")}
      onKeyDown={e => { if (e.key === "Escape" && !e.nativeEvent.isComposing) onClose(); }}
      onSubmit={e => {
        e.preventDefault();
        if (!title.trim() || !date) return;
        onAdd({ title: title.trim(), listId, flagged, dueDate: date, dueTime: time || null,
          advanceMinutes: upcomingAdvances(date, time, advances) });
      }}>
      <div className="flex justify-between items-center font-semibold text-[14px]">
        新建截止事项
        <button type="button" onClick={onClose} className="cursor-pointer p-1" aria-label="取消"><X size={14}/></button>
      </div>
      <input autoFocus required aria-label="事项名称" placeholder="例如，提交论文" value={title}
        onChange={e => setTitle(e.target.value)} className={input}/>
      <div className="grid gap-1.5 grid-cols-[1.35fr_1fr]">
        <label className="min-w-0">截止日期
          <input type="date" required value={date} min="1000-01-01" max="9999-12-31" onChange={e => setDate(e.target.value)}
            className={input + " mt-1 !px-1"}/>
        </label>
        <label className="min-w-0">时间（可选）
          <input type="time" value={time} onChange={e => setTime(e.target.value)} className={input + " mt-1 !px-1"}/>
        </label>
      </div>
      {date && time && <AdvancePicker date={date} time={time} minutes={upcomingAdvances(date, time, advances)}
        isDark={isDark} onChange={setAdvances}/>}
      <div className="flex items-center gap-2">
        <select value={listId} aria-label="所属清单" onChange={e => setListId(e.target.value)} className={input}>
          {lists.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
        <button type="button" className={"shrink-0 flex gap-1 items-center p-1 cursor-pointer " + (flagged ? "text-orange-500" : "")}
          aria-pressed={flagged} onClick={() => setFlagged(!flagged)}>
          <Flag size={13} fill={flagged ? "currentColor" : "none"}/>重要
        </button>
      </div>
      <button type="submit" disabled={!date || !title.trim()}
        className="w-full text-white font-medium bg-blue-500 rounded-lg py-1.5 cursor-pointer disabled:opacity-50">添加待办</button>
    </form>
  );
}

function readOptions(key: string) {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "{}");
    return { filter: typeof saved?.filter === "string" ? saved.filter : "all", elapsed: saved?.elapsed === true };
  } catch {
    return { filter: "all", elapsed: false };
  }
}

export function CountdownView({ tasks, lists, windowKey, pendingCompleteIds, isDark, onAddTask,
  onToggleComplete, onUpdateTask, onDeleteTask, onSkipTask, onSnooze }: Props) {
  const key = "desk-reminders.countdown." + windowKey;
  const [options, setOptions] = useState(() => readOptions(key));
  const { elapsed } = options;
  const filter = options.filter === "flagged" || lists.some(l => "list:" + l.id === options.filter)
    ? options.filter : "all";
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify({ filter, elapsed })); }
    catch { /* Continue with in-memory choices when WebView storage is unavailable. */ }
  }, [filter, elapsed, key]);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const selected = editing && tasks.find(t => t.id === editing && !t.completed);
  const now = useMinuteClock();
  const entries = useMemo(() => selectCountdowns(tasks, filter, now), [tasks, filter, now]);
  const overdue = entries.filter(e => e.urgency === "late").length;
  const muted = isDark ? "text-zinc-400" : "text-zinc-500";
  const tint = isDark ? "bg-white/8" : "bg-zinc-500/10";

  if (selected || adding) {
    const list = selected && lists.find(l => l.id === selected.listId);
    return (
      <div className="overflow-y-auto flex-1 min-h-0 pb-4">
        <button type="button" className="cursor-pointer flex items-center px-3 py-2 gap-1 text-blue-500 text-[12px]"
          onClick={() => { setAdding(false); setEditing(null); }}>
          <ChevronLeft size={14}/>返回倒计时
        </button>
        {adding && <NewDeadline lists={lists} filter={filter} isDark={isDark} onClose={() => setAdding(false)}
          onAdd={data => {
            onAddTask(data);
            if ((filter === "flagged" && !data.flagged) || (filter.startsWith("list:") && filter.slice(5) !== data.listId)) {
              setOptions({ elapsed, filter: "all" });
            }
            setAdding(false);
          }}/>}
        {selected && <TaskItem key={selected.id} compact expanded task={selected} list={list || undefined}
          allLists={lists} accentColor={(list && list.color) || "#007AFF"} isDark={isDark}
          isPendingComplete={pendingCompleteIds.has(selected.id)}
          onToggleExpand={() => setEditing(null)}
          onToggleComplete={() => onToggleComplete(selected.id)}
          onUpdate={patch => onUpdateTask(selected.id, patch)}
          onDelete={() => { onDeleteTask(selected.id); setEditing(null); }}
          onSkip={() => { onSkipTask(selected.id); setEditing(null); }}
          onSnooze={minutes => onSnooze(selected.id, minutes)}/>}
      </div>
    );
  }

  return (
    <section className="flex flex-col flex-1 min-h-0" aria-label="DDL 倒计时">
      <div className="px-4 pb-2.5 shrink-0 space-y-2">
        <div className="flex items-center justify-between gap-1">
          <h1 className="text-[20px] leading-tight font-bold tracking-tight">DDL 倒计时</h1>
          <div className={"flex rounded-lg p-0.5 text-[11.5px] [.is-clear_&]:bg-transparent " + tint}>
            {["倒计时", "已用时"].map((label, i) => (
              <button key={label} type="button" aria-pressed={elapsed === !!i}
                title={i ? "从创建时间开始正向计时" : "显示距离截止时间多久"}
                onClick={() => setOptions({ filter, elapsed: !!i })}
                className={"px-2 py-1 cursor-pointer rounded-md font-medium " +
                  (elapsed === !!i ? (isDark ? "bg-zinc-600" : "bg-white") +
                    " shadow-sm [.is-clear_&]:bg-transparent [.is-clear_&]:shadow-none [.is-clear_&]:underline" : muted)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2 text-[11.5px]">
          <div className="relative max-w-[50%]">
            <select aria-label="筛选截止事项" value={filter}
              onChange={e => setOptions({ elapsed, filter: e.target.value })}
              className="appearance-none font-medium max-w-full truncate bg-transparent pr-4 cursor-pointer">
              <option className="bg-white text-zinc-800" value="all">全部清单</option>
              <option className="bg-white text-zinc-800" value="flagged">仅看重要</option>
              {lists.map(l => <option className="bg-white text-zinc-800" key={l.id} value={"list:" + l.id}>{l.name}</option>)}
            </select>
            <ChevronDown size={12} className="absolute right-0 top-1/2 -translate-y-1/2 pointer-events-none"/>
          </div>
          <span className={muted + " ml-auto"}>{entries.length} 项</span>
          {overdue > 0 && <span className="text-red-500">{overdue} 项逾期</span>}
        </div>
      </div>

      <div key={filter} className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-2">
        {!entries.length ? (
          <div className={"h-full min-h-32 p-3 flex flex-col items-center justify-center gap-1 text-center text-[12px] " + muted}>
            <Hourglass size={23} className="mb-1.5 opacity-70"/>
            <p className="font-semibold">{filter === "all" ? "还没有截止事项" : "当前筛选下没有截止事项"}</p>
            {filter === "all" ? <p>给待办设置日期，就会显示在这里</p> :
              <button type="button" className="text-blue-500 cursor-pointer"
                onClick={() => setOptions({ elapsed, filter: "all" })}>查看全部清单</button>}
          </div>
        ) : entries.map((entry, i) => (
          <CountdownRow key={entry.task.id} entry={entry} first={!i} elapsed={elapsed}
            list={lists.find(l => l.id === entry.task.listId)} isDark={isDark}
            pending={pendingCompleteIds.has(entry.task.id)}
            onEdit={() => setEditing(entry.task.id)}
            onComplete={() => onToggleComplete(entry.task.id)}/>
        ))}
      </div>

      <button type="button" onClick={() => { setEditing(null); setAdding(true); }}
        className={"widget-entry mx-3 mb-2.5 mt-1 shrink-0 flex items-center gap-1 py-2 px-2.5 rounded-xl cursor-pointer text-[12.5px] [.is-clear_&]:bg-transparent " + tint}>
        <Plus size={14} className="text-blue-500"/>新建截止事项
        <CalendarDays size={13} className="ml-auto opacity-60"/>
      </button>
    </section>
  );
}
