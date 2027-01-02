import { useState } from "react";
import {
  Calendar,
  Check,
  Clock,
  Flag,
  Info,
  Repeat2, Target,
  ListChecks,
  BellRing,
  Trash2,
  X,
} from "lucide-react";
import {
  formatDueBadge,
  getNextWeekISO,
  getTodayISO,
  getTomorrowISO,
  isOverdue,
} from "../lib/dateUtils";
import { AdvancePicker, leadOptions } from "./AdvancePicker";
import { repeatLabels } from "../lib/repeat";
import type { ReminderList, ReminderTask, RepeatRule } from "../types/todo";

interface TaskItemProps {
  task: ReminderTask;
  list?: ReminderList;
  allLists: ReminderList[];
  accentColor: string;
  isDark: boolean;
  compact?: boolean;
  minimal?: boolean;
  agenda?: boolean;
  isPendingComplete: boolean;
  showListTag?: boolean;
  expanded: boolean;
  onToggleExpand: () => void;
  onToggleComplete: () => void;
  onUpdate: (patch: Partial<ReminderTask>) => void;
  onDelete: () => void;
  onSkip: () => void;
  onSnooze: (minutes: number) => void;
  onDragStart?: (taskId: string) => void;
  onDragOverTask?: (targetId: string) => void;
  onDragEnd?: () => void;
}

const PRIORITY_LABELS: Record<0 | 1 | 2 | 3, string> = {
  0: "无",
  1: "低 !",
  2: "中 !!",
  3: "高 !!!",
};

export function TaskItem({
  task,
  list,
  allLists,
  accentColor,
  isDark,
  compact = false,
  minimal = false,
  agenda = false,
  isPendingComplete,
  showListTag = false,
  expanded,
  onToggleExpand,
  onToggleComplete,
  onUpdate,
  onDelete,
  onSkip,
  onSnooze,
  onDragStart,
  onDragOverTask,
  onDragEnd,
}: TaskItemProps) {
  const [isDragOver, setIsDragOver] = useState(false);

  const [stepText, setStepText] = useState("");
  const steps = task.steps ?? [];
  const finished = steps.filter(s => s.done).length;
  const repeating = !!task.repeat && task.repeat !== "none";
  const addStep = () => {
    if (!stepText.trim()) return;
    onUpdate({ steps: [...steps, { id: crypto.randomUUID(), title: stepText.trim(), done: false }] });
    setStepText("");
  };
  const checked = task.completed || isPendingComplete;
  const overdue = !checked && isOverdue(task.dueDate, task.dueTime);
  const focused = task.focusDate === getTodayISO() && !task.completed;
  const dueText = minimal && task.dueDate === getTodayISO() ? task.dueTime :
    agenda && task.dueDate === getTodayISO() ? "" : formatDueBadge(task.dueDate, agenda ? null : task.dueTime);
  const ringColor = list?.color || accentColor || "#007AFF";

  const priorityBang =
    task.priority === 1
      ? "!"
      : task.priority === 2
      ? "!!"
      : task.priority === 3
      ? "!!!"
      : "";

  return (
    <div
      draggable={!expanded && !agenda}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", task.id);
        e.dataTransfer.effectAllowed = "move";
        onDragStart?.(task.id);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        onDragOverTask?.(task.id);
      }}
      onDragEnd={() => {
        setIsDragOver(false);
        onDragEnd?.();
      }}
      className={`group relative min-w-0 transition-all duration-200 ${
        isDragOver
          ? "border-t-2 border-t-[#007AFF]"
          : ""
      } ${
        isPendingComplete ? "opacity-45 scale-[0.99]" : "opacity-100"
      }`}
    >
      <div
        className={`flex items-start gap-2.5 rounded-xl transition-colors ${
          compact ? "px-2 py-2" : "px-2.5 py-2.5"
        } ${
          expanded
            ? isDark
              ? "bg-white/8"
              : "bg-black/[0.035]"
            : isDark
            ? "hover:bg-white/[0.045]"
            : "hover:bg-black/[0.028]"
        }`}
      >
        {agenda && <time className={"shrink-0 text-[11.5px] w-11 pt-0.5 tabular-nums font-semibold border-r " +
          (overdue ? "text-red-500 border-red-500/30" : "text-blue-500 border-blue-500/30")}>
          {task.dueTime || (task.dueDate ? "全天" : "待定")}
        </time>}
        {/* Apple Circular Checkbox */}
        <button
          type="button"
          onClick={onToggleComplete}
          aria-label={checked ? "标记为未完成" : "标记为已完成"}
          className={`mt-0.5 shrink-0 w-[19px] h-[19px] rounded-full border-[1.75px] flex items-center justify-center transition-all cursor-pointer ${
            checked ? "animate-check-pop" : "hover:scale-105"
          }`}
          style={{
            borderColor: checked
              ? ringColor
              : isDark
              ? "rgba(255,255,255,0.28)"
              : "rgba(0,0,0,0.24)",
            backgroundColor: checked ? ringColor : "transparent",
          }}
        >
          {checked && <Check size={11} strokeWidth={3.2} className="text-white" />}
        </button>

        {/* Main Content */}

        <div
          className="task-copy flex-1 min-w-0 cursor-default"
          onDoubleClick={onToggleExpand}
        >
          <div className="flex items-baseline gap-1.5">
            {focused && <Target className="shrink-0 text-indigo-500 self-center" aria-label="今日专注" size={13}/>}
            {priorityBang && !checked && (
              <span
                className="text-[12.5px] font-bold tracking-tight shrink-0"
                style={{ color: ringColor }}
              >
                {priorityBang}
              </span>
            )}
            <span
              className={`task-title text-[13.5px] leading-snug break-words select-text ${
                checked
                  ? isDark
                    ? "line-through text-zinc-500"
                    : "line-through text-zinc-400"
                  : isDark
                  ? "text-zinc-100"
                  : "text-zinc-800"
              }`}
            >
              {task.title}
            </span>
          </div>

          {task.notes && !expanded && !minimal && (
            <p
              className={`mt-0.5 text-[11.5px] leading-snug line-clamp-1 ${
                isDark ? "text-zinc-400" : "text-zinc-500"
              }`}
            >
              {task.notes}
            </p>
          )}

          {/* Meta badges */}
          {(dueText || steps.length > 0 || (showListTag && list)) && !expanded && (
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
              {dueText && (
                <span
                  className={`inline-flex items-center gap-1 font-medium tabular-nums ${
                    overdue
                      ? "text-[#FF3B30]"
                      : task.dueDate === getTodayISO()
                      ? "text-[#007AFF]"
                      : isDark
                      ? "text-zinc-400"
                      : "text-zinc-500"
                  }`}
                >
                  {task.dueTime ? <Clock size={10.5} /> : <Calendar size={10.5} />}
                  {dueText}
                </span>
              )}
              {!!task.advanceMinutes?.length && !checked && <span
                title={"提前 " + leadOptions.filter(([minutes]) => task.advanceMinutes?.includes(minutes)).map(([,label]) => label).join("、") + " 提醒"}
                className="inline-flex gap-1 items-center text-orange-500"><BellRing size={11}/>{task.advanceMinutes.length}</span>}
              {repeating && <span className="inline-flex items-center gap-1 text-[#5856D6]">
                <Repeat2 size={11}/>{repeatLabels[task.repeat!]}
              </span>}
              {task.snoozeUntil && !checked && <span className="inline-flex items-center gap-1 text-orange-500">
                <BellRing size={11}/>{new Date(task.snoozeUntil).toLocaleTimeString("zh-CN", {hour:"2-digit",minute:"2-digit"})} 再提醒
              </span>}
              {steps.length > 0 && <button type="button" onClick={onToggleExpand} className="inline-flex items-center gap-1 text-blue-500 cursor-pointer">
                <ListChecks size={12}/>{finished}/{steps.length}
                <span className="h-1 w-10 rounded-full bg-blue-500/15 overflow-hidden">
                  <span className="block h-full bg-blue-500" style={{ width: (finished / steps.length * 100) + "%" }}/>
                </span>
              </button>}
              {showListTag && list && (
                <span
                  className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded-md text-[10.5px] ${
                    isDark
                      ? "bg-white/8 text-zinc-300"
                      : "bg-black/[0.045] text-zinc-600"
                  }`}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{ backgroundColor: list.color }}
                  />
                  {list.name}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Right Quick Icons */}
        <div className="flex items-center gap-1 shrink-0 pt-0.5">
          {task.flagged && (
            <button
              type="button"
              onClick={() => onUpdate({ flagged: false })}
              title="取消旗标"
              className="w-6 h-6 rounded-lg flex items-center justify-center text-[#FF9500] hover:bg-[#FF9500]/12 cursor-pointer"
            >
              <Flag size={12.5} fill="#FF9500" />
            </button>
          )}

          <button
            type="button"
            onClick={onToggleExpand}
            title={expanded ? "收起详情" : "编辑详情、时间与优先级"}
            className={`w-6 h-6 rounded-lg flex items-center justify-center transition-opacity cursor-pointer ${
              expanded
                ? "opacity-100 text-[#007AFF] bg-[#007AFF]/12"
                : `opacity-0 group-hover:opacity-100 ${
                    isDark
                      ? "text-zinc-400 hover:text-zinc-200 hover:bg-white/10"
                      : "text-zinc-400 hover:text-zinc-700 hover:bg-black/6"
                  }`
            }`}
          >
            <Info size={13.5} />
          </button>
        </div>
      </div>

      {/* Inline macOS Inspector Drawer */}
      {expanded && (
        <div
          className={`task-inspector mx-2 mb-2 mt-1 p-3 rounded-xl border space-y-2.5 animate-fade-up ${
            isDark
              ? "bg-[#2C2C30]/95 border-white/10 text-zinc-200"
              : "bg-white/95 border-black/8 text-zinc-800 shadow-sm"
          }`}
        >
          <input
            type="text"
            value={task.title}
            onChange={(e) => onUpdate({ title: e.target.value })}
            placeholder="任务标题"
            className={`w-full text-[13px] font-medium bg-transparent outline-none pb-1.5 border-b ${
              isDark
                ? "border-white/10 text-white placeholder:text-zinc-500"
                : "border-black/8 text-zinc-900 placeholder:text-zinc-400"
            }`}
          />

          <textarea
            rows={2}
            value={task.notes}
            onChange={(e) => onUpdate({ notes: e.target.value })}
            placeholder="添加备注..."
            className={`w-full text-[12px] bg-transparent outline-none resize-none leading-relaxed ${
              isDark
                ? "text-zinc-300 placeholder:text-zinc-500"
                : "text-zinc-600 placeholder:text-zinc-400"
            }`}
          />

          {/* Quick Date Chips + Native Date/Time */}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { label: "今天", val: getTodayISO() },
                { label: "明天", val: getTomorrowISO() },
                { label: "下周", val: getNextWeekISO() },
              ].map((chip) => {
                const active = task.dueDate === chip.val;
                return (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => onUpdate({ dueDate: chip.val })}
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

              {task.dueDate && (
                <button
                  type="button"
                  onClick={() => onUpdate({ dueDate: null, dueTime: null })}
                  className={`px-1.5 py-1 rounded-lg text-[11px] flex items-center gap-0.5 cursor-pointer ${
                    isDark
                      ? "text-zinc-400 hover:bg-white/10"
                      : "text-zinc-500 hover:bg-zinc-100"
                  }`}
                >
                  <X size={11} /> 清除日期
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="date"
                value={task.dueDate || ""}
                onChange={(e) =>
                  onUpdate({
                    dueDate: e.target.value || null,
                    dueTime: e.target.value ? task.dueTime : null,
                  })
                }
                className={`min-w-0 px-2 py-1 rounded-lg text-[11.5px] border outline-none ${
                  isDark
                    ? "bg-white/6 border-white/10 text-zinc-200 [color-scheme:dark]"
                    : "bg-zinc-50 border-black/8 text-zinc-700"
                }`}
              />
              <input
                type="time"
                value={task.dueTime || ""}
                disabled={!task.dueDate}
                onChange={(e) =>
                  onUpdate({
                    dueTime: e.target.value || null,
                  })
                }
                title={
                  task.dueDate
                    ? "设置具体提醒时间，到期将弹出 Windows 通知"
                    : "请先选择日期"
                }
                className={`min-w-0 px-2 py-1 rounded-lg text-[11.5px] border outline-none disabled:opacity-40 ${
                  isDark
                    ? "bg-white/6 border-white/10 text-zinc-200 [color-scheme:dark]"
                    : "bg-zinc-50 border-black/8 text-zinc-700"
                }`}
              />
            </div>
          </div>

          {!task.completed && task.dueDate && task.dueTime && (
            <AdvancePicker date={task.dueDate} time={task.dueTime} minutes={task.advanceMinutes ?? []}
              repeating={repeating} isDark={isDark} onChange={advanceMinutes => onUpdate({ advanceMinutes })}/>
          )}

          {!task.completed && <>
            <button type="button" aria-pressed={focused} onClick={() => onUpdate({ focusDate: focused ? null : getTodayISO() })}
              className={"flex gap-1.5 items-center rounded-lg px-2 py-1 text-[11.5px] cursor-pointer " +
                (focused ? "bg-indigo-500 text-white" : "bg-indigo-500/10 text-indigo-500")}>
              <Target size={13}/>{focused ? "取消今日专注" : "设为今日专注"}
            </button>
            <div className="flex items-center gap-2 text-[11.5px]">
              <Repeat2 size={13} className="text-indigo-500"/> 重复
              <select value={task.repeat ?? "none"} aria-label="重复频率"
                onChange={e => onUpdate({ repeat: e.target.value as RepeatRule, dueDate: task.dueDate || getTodayISO() })}
                className={"flex-1 min-w-0 rounded-lg px-2 py-1.5 " + (isDark ? "bg-zinc-800" : "bg-zinc-100")}>
                {Object.entries(repeatLabels).map(([v,label]) => <option key={v} value={v}>{label}</option>)}
              </select>
              {repeating && !task.sourceKey && <button type="button" className="cursor-pointer text-blue-500"
                onClick={onSkip}>跳过本次</button>}
            </div>
            {(task.notified || task.snoozeUntil || overdue) && <div className="flex flex-wrap items-center gap-1 text-[11px]">
              <BellRing size={12} className="text-orange-500"/> 稍后提醒
              {[5,10,30].map(m => <button type="button" key={m} onClick={() => onSnooze(m)}
                className="rounded-md bg-blue-500/10 text-blue-500 px-1.5 py-1 cursor-pointer">{m} 分钟</button>)}
            </div>}
          </>}
          <div className="space-y-1.5 text-[12px]">
            {steps.map(s => <div key={s.id} className="flex items-center gap-2">
              <input type="checkbox" aria-label={"完成子任务 " + s.title} checked={s.done}
                onChange={() => onUpdate({ steps: steps.map(x => x.id === s.id ? { ...x, done: !x.done } : x) })}/>
              <span className={"flex-1 break-all " + (s.done ? "line-through opacity-50" : "")}>{s.title}</span>
              <button type="button" title="删除子任务" onClick={() => onUpdate({ steps: steps.filter(x => x.id !== s.id) })} className="cursor-pointer opacity-60"><X size={12}/></button>
            </div>)}
            <div className="flex items-center gap-2">
              <ListChecks size={13} className="text-blue-500"/>
              <input placeholder="添加子任务…" value={stepText} className="flex-1 min-w-0 bg-transparent outline-none"
                onChange={e => setStepText(e.target.value)} onKeyDown={e => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); addStep(); }
                }}/>
              <button type="button" disabled={!stepText.trim()} onClick={addStep} className="text-blue-500 cursor-pointer disabled:opacity-40">添加</button>
            </div>
          </div>

          {/* Priority + Flag + List Selector */}
          <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5">
            <div className="flex items-center gap-1">
              {([0, 1, 2, 3] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => onUpdate({ priority: p })}
                  className={`px-2 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                    task.priority === p
                      ? "bg-[#007AFF] text-white"
                      : isDark
                      ? "bg-white/8 text-zinc-300 hover:bg-white/14"
                      : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200/80"
                  }`}
                >
                  {PRIORITY_LABELS[p]}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => onUpdate({ flagged: !task.flagged })}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${
                task.flagged
                  ? "bg-[#FF9500] text-white"
                  : isDark
                  ? "bg-white/8 text-zinc-300 hover:bg-white/14"
                  : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200/80"
              }`}
            >
              <Flag size={11} fill={task.flagged ? "white" : "none"} />
              旗标
            </button>
          </div>

          {/* Footer: List picker + Delete */}
          <div className="flex items-center justify-between pt-1 border-t border-black/6 dark:border-white/8">
            <select
              value={task.listId}
              onChange={(e) => onUpdate({ listId: e.target.value })}
              className={`text-[11.5px] px-2 py-1 rounded-lg border outline-none cursor-pointer ${
                isDark
                  ? "bg-[#1E1E22] border-white/10 text-zinc-200"
                  : "bg-zinc-50 border-black/8 text-zinc-700"
              }`}
            >
              {allLists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onDelete}
                className="px-2 py-1 rounded-lg text-[11.5px] text-[#FF3B30] hover:bg-[#FF3B30]/12 flex items-center gap-1 cursor-pointer"
              >
                <Trash2 size={12} /> 删除
              </button>
              <button
                type="button"
                onClick={onToggleExpand}
                className="px-2.5 py-1 rounded-lg text-[11.5px] font-medium bg-[#007AFF] text-white hover:bg-[#0066D6] cursor-pointer"
              >
                完成
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subtle Apple divider line aligned with text */}
      <div
        className={`ml-9 mr-2.5 h-[0.5px] ${
          isDark ? "bg-white/[0.06]" : "bg-black/[0.06]"
        }`}
      />
    </div>
  );
}
