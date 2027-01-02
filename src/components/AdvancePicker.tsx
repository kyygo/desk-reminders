import { BellRing } from "lucide-react";

export const leadOptions = [
  [10, "10 分钟"], [30, "30 分钟"], [60, "1 小时"], [180, "3 小时"],
  [1440, "1 天"], [4320, "3 天"], [10080, "1 周"],
] as const;

interface Props {
  date: string;
  time: string;
  minutes: number[];
  repeating?: boolean;
  isDark: boolean;
  onChange: (minutes: number[]) => void;
}

export function upcomingAdvances(date: string, time: string, minutes: number[]) {
  const deadline = new Date(date + "T" + time).getTime();
  const now = Date.now();
  return minutes.filter(m => deadline - m * 60_000 >= now);
}

export function AdvancePicker({ date, time, minutes, repeating, isDark, onChange }: Props) {
  const deadline = new Date(date + "T" + time).getTime();
  if (!date || !time || !Number.isFinite(deadline)) return null;
  return (
    <section aria-label="提前提醒" className="space-y-1.5">
      <p className="flex gap-1 items-center flex-wrap text-[11.5px] font-medium">
        <BellRing size={12} className="text-orange-500"/> 提前提醒
        <span className="ml-auto opacity-55 text-[10.5px]">可多选 · 到期仍提醒</span>
      </p>
      <div className="flex flex-wrap gap-1">
        {leadOptions.map(([lead, label]) => {
          const active = minutes.includes(lead);
          const elapsed = deadline - lead * 60_000 < Date.now();
          return <button key={lead} type="button" aria-pressed={active}
            title={elapsed ? "本次提醒时间已过，重复任务仍可使用" : "提前 " + label + " 提醒"}
            disabled={!active && elapsed && !repeating}
            onClick={() => onChange(active ? minutes.filter(m => m !== lead) : [...minutes, lead].sort((a,b) => a-b))}
            className={"px-2 py-1 text-[11px] rounded-lg cursor-pointer disabled:cursor-default disabled:opacity-35 " +
              (active ? "text-white bg-[var(--accent,#007aff)]" : isDark ? "bg-white/8" : "bg-zinc-100")}>{label}</button>;
        })}
      </div>
    </section>
  );
}
