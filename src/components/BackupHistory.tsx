import { useEffect, useState } from "react";
import { History, X } from "lucide-react";
import * as api from "../lib/tauriApi";

interface Props {
  revision: number;
  isDark: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function BackupHistory({revision, isDark, onClose, onSuccess}: Props) {
  const [backups, setBackups] = useState<api.BackupInfo[] | null>(null);
  const [selected, setSelected] = useState<api.BackupInfo | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    setSelected(null);
    api.listBackups().then(rows => { if (active) setBackups(rows); })
      .catch(err => { if (active) setError(String(err)); });
    return () => { active = false; };
  }, [revision]);
  const restore = async () => {
    if (!selected || busy) return;
    setBusy(true);
    try {
      await api.restoreBackup(selected, revision);
      onSuccess();
    } catch (err) {
      setError(String(err));
      setBusy(false);
    }
  };
  return (
    <div className="fixed inset-0 p-4 grid place-items-center bg-black/20 z-[60]">
      <section role="dialog" aria-label="备份与恢复" className={"w-full max-w-md rounded-2xl shadow-xl p-4 flex flex-col max-h-[calc(100vh-36px)] text-xs " +
        (isDark ? "bg-zinc-900 text-zinc-100" : "bg-white text-zinc-800")}>
        <header className="flex items-center gap-2 mb-3 text-sm font-semibold">
          <History size={16} className="text-orange-500"/>备份与恢复
          <button type="button" aria-label="关闭" disabled={busy} onClick={onClose} className="ml-auto cursor-pointer"><X size={16}/></button>
        </header>
        {error && <div role="alert" className="break-words text-red-500 mb-2">{error}</div>}
        {selected ? <>
          <p className="font-semibold">{new Date(selected.modifiedAt).toLocaleString("zh-CN")} · {selected.taskCount} 条待办</p>
          <p className="leading-relaxed my-3">恢复会替换当前所有清单和待办，保留窗口设置。当前数据会存为上一版本。已写入的笔记不会改变。</p>
          <div className="flex gap-2 justify-end">
            <button type="button" disabled={busy} onClick={() => setSelected(null)} className="p-2 cursor-pointer">取消</button>
            <button type="button" disabled={busy} onClick={restore} className="bg-blue-500 text-white rounded-lg p-2 cursor-pointer">确认恢复</button>
          </div>
        </> : <>
          <p className="opacity-70 mb-2 leading-relaxed">保留上一次保存的版本，以及最近 14 个有修改日期的首次修改前快照。</p>
          <div className="overflow-y-auto min-h-0">
            {!backups && !error && <p>读取中…</p>}
            {backups?.length === 0 && <p>还没有备份。首次修改后会自动生成。</p>}
            {backups?.map(b => <button key={b.name} type="button" onClick={() => {setSelected(b); setError("");}}
              className="rounded-xl cursor-pointer hover:bg-blue-500/10 p-2 text-left w-full flex items-center justify-between">
              <span>{b.name.includes(".backup.") ? "上一版本" : "每日快照"}
                <span className="block opacity-65 text-[11px]">{new Date(b.modifiedAt).toLocaleString("zh-CN")}</span>
              </span>
              <span className="text-blue-500">{b.listCount} 个清单 · {b.taskCount} 条</span>
            </button>)}
          </div>
        </>}
      </section>
    </div>
  );
}
