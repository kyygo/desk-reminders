import { useMemo, useRef, useState } from "react";
import { ArrowRight, FileText, FolderOpen, X } from "lucide-react";
import {
  compareMarkdown, createImportedTasks, identifyNote, parseMarkdown, readMarkdown,
  rememberNote, snapshotId, writeCheckmarks, type MarkdownTask,
} from "../lib/markdownTasks";
import type { ReminderTask, StoreData } from "../types/todo";

interface Props {
  isDark: boolean;
  store: StoreData;
  onClose: () => void;
  onImport: (tasks: ReminderTask[]) => Promise<void>;
}

interface Note {
  id: string;
  name: string;
  text: string;
  handle?: FileSystemFileHandle;
}

type Picker = (options: {
  types: { description: string; accept: Record<string, string[]> }[];
}) => Promise<FileSystemFileHandle[]>;

function stateLabel(done: boolean) {
  return done ? "已完成" : "未完成";
}

export function MarkdownSync({ isDark, store, onClose, onImport }: Props) {
  const [note, setNote] = useState<Note | null>(null);
  const [listId, setListId] = useState(store.lists[0]?.id ?? "");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [review, setReview] = useState(false);
  const [intent, setIntent] = useState<"note" | "app" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const rows = useMemo(() => note ? parseMarkdown(note.text, note.id) : [], [note]);
  const { added, differences, ambiguous } = useMemo(
    () => compareMarkdown(rows, store.tasks), [rows, store.tasks],
  );
  const visible = review ? differences.map(({ row }) => row) : added;
  const chosen = visible.filter((row) => selected.has(row.sourceKey));
  const changes = differences.filter(({ row }) => selected.has(row.sourceKey));
  const destination = store.lists.find((l) => l.id === listId) ?? store.lists[0];

  const resetSelection = (candidates: MarkdownTask[], showChanges: boolean) => {
    setReview(showChanges);
    setIntent(null);
    setSelected(new Set(candidates.filter((r) => !r.duplicate && !r.completed).map((r) => r.sourceKey)));
  };

  const run = async (operation: () => Promise<void>) => {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      await operation();
    } catch (e) {
      if (e instanceof DOMException) {
        setError("文件操作已取消或权限不足。可以使用只读方式导入。");
      } else {
        setError(e instanceof Error ? e.message : String(e));
      }
      setIntent(null);
    } finally {
      setBusy(false);
    }
  };

  const preview = async (file: File, handle?: FileSystemFileHandle) => {
    const text = await readMarkdown(file);
    const id = handle && await identifyNote(handle).catch(() => null);
    const fileId = id || await snapshotId(file.name, text);
    const result = compareMarkdown(parseMarkdown(text, fileId), store.tasks);
    setNote({ id: fileId, name: file.name, text, handle: id ? handle : undefined });
    resetSelection(result.added, !result.added.length && !!result.differences.length);
  };

  const picker = (window as Window & { showOpenFilePicker?: Picker }).showOpenFilePicker;
  const chooseNote = () => {
    if (!picker) return fileInput.current?.click();
    void run(async () => {
      let handle: FileSystemFileHandle;
      try {
        [handle] = await picker.call(window, {
          types: [{ description: "Markdown", accept: { "text/markdown": [".md", ".markdown"] } }],
        });
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        return fileInput.current?.click();
      }
      await preview(await handle.getFile(), handle);
    });
  };

  const apply = () => run(async () => {
    if (!note || !chosen.length) return;
    if (review && intent === "note" && note.handle) {
      const text = await writeCheckmarks(note.handle, note.text, changes);
      setNote({ ...note, text });
      setNotice("已写回 " + changes.length + " 个勾选框。");
    } else {
      if (note.handle && await readMarkdown(await note.handle.getFile()) !== note.text) {
        throw new Error("预览后笔记已修改，请重新选择笔记。");
      }
      if (review) {
        if (intent !== "app") return;
        await onImport(changes.map(({ row, task }) => ({
          ...task, completed: row.completed,
          completedAt: row.completed ? (row.completedAt ?? Date.now()) : null,
        })));
        setNotice("已更新 " + changes.length + " 条待办的状态。");
      } else {
        if (!destination) return;
        if (note.handle) await rememberNote({ id: note.id, handle: note.handle });
        await onImport(createImportedTasks(chosen, destination.id, note.name, store.tasks));
        setNotice("已将 " + chosen.length + " 条待办导入「" + destination.name + "」。");
      }
    }
    setIntent(null);
    setSelected(new Set());
  });

  const muted = isDark ? "text-zinc-400" : "text-zinc-500";
  const subtle = isDark ? "bg-white/8 hover:bg-white/12" : "bg-zinc-100 hover:bg-zinc-200/80";
  const primary = "px-3 py-2 rounded-xl text-white bg-[#007AFF] hover:bg-[#0066D6] disabled:opacity-45 cursor-pointer disabled:cursor-default font-medium";
  const secondary = "px-3 py-2 rounded-xl cursor-pointer disabled:opacity-45 " + subtle;
  const changeLabel = intent === "note" ? "写回笔记" : "更新待办";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 backdrop-blur-xs p-2"
      onKeyDown={(e) => {
        if (e.key === "Escape" && !busy) intent ? setIntent(null) : onClose();
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy && !intent) onClose();
      }}>
      <section role="dialog" aria-modal="true" aria-label="Obsidian 笔记"
        className={"w-full max-w-[440px] max-h-full overflow-y-auto rounded-2xl border p-3.5 space-y-3 shadow-2xl text-[12px] animate-fade-up " +
          (isDark ? "bg-[#252529] border-white/10 text-zinc-100" : "bg-white border-black/10 text-zinc-800")}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-[14px] font-semibold">
            <FileText className="text-[#8B70E5]" size={17} /> Obsidian 笔记
          </h3>
          <button type="button" aria-label="关闭" disabled={busy} onClick={onClose}
            className={"rounded-full p-1.5 cursor-pointer " + subtle}><X size={14} /></button>
        </div>
        <input ref={fileInput} hidden type="file" accept=".md,.markdown" onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (file) void run(() => preview(file));
        }} />
        {!note && <div className="space-y-2">
          <p>选择一篇 Markdown 笔记，预览后勾选要导入的待办。</p>
          <p className={"rounded-xl px-3 py-2 " + (isDark ? "bg-white/6" : "bg-zinc-50")}>
            - [ ] 整理实验数据 📅 2027-01-03<br />- [x] 阅读论文
          </p>
          <p className={muted}>再次选择同一笔记，可以对照勾选状态。写回原文件前会请你确认。</p>
        </div>}
        {!intent && <div className="flex items-center gap-2">
          <button type="button" autoFocus disabled={busy} onClick={chooseNote}
            className={"flex items-center gap-1.5 shrink-0 " + (note ? secondary : primary)}>
            <FolderOpen size={14} /> {note ? "重新选择" : "选择笔记"}
          </button>
          {picker && <button type="button" disabled={busy} className={"cursor-pointer " + muted}
            onClick={() => fileInput.current?.click()}>只读导入</button>}
        </div>}
        {note && <>
          <div className="space-y-1">
            <p className="truncate font-semibold" title={note.name}>{note.name}</p>
            {!intent && <p className={"text-[11px] " + muted}>
              {note.handle ? "本地记住文件关联。改动任务正文或日期会识别为新待办。" :
                "只读预览。修改笔记正文后，重新导入可能产生重复项。"}
            </p>}
          </div>
          {!intent && <>
            <div className={"flex rounded-xl p-1 " + (isDark ? "bg-white/6" : "bg-zinc-100")}>
              {[false, true].map((diff) => (
                <button type="button" key={String(diff)} disabled={busy} aria-pressed={diff === review}
                  onClick={() => resetSelection(diff ? [] : added, diff)}
                  className={"flex-1 py-1 rounded-lg cursor-pointer " + (review === diff
                    ? (isDark ? "bg-zinc-600 shadow-sm" : "bg-white shadow-sm") : muted)}>
                  {diff ? "勾选差异 " + differences.length : "新增 " + added.length}
                </button>
              ))}
            </div>
            {!review && !!added.length && <label className="flex items-center gap-2">
              导入到
              <select disabled={busy} value={destination?.id ?? ""} onChange={(e) => setListId(e.target.value)}
                className={"min-w-0 flex-1 rounded-lg px-2 py-1.5 " + (isDark ? "bg-zinc-700" : "bg-zinc-100")}>
                {store.lists.map((l) => <option value={l.id} key={l.id}>{l.name}</option>)}
              </select>
            </label>}
            {!!visible.length && <label className={"flex items-center gap-2 cursor-pointer " + muted}>
              <input type="checkbox" disabled={busy} checked={chosen.length === visible.length}
                onChange={(e) => setSelected(new Set(e.target.checked ? visible.map((r) => r.sourceKey) : []))} />
              全选 · 已选 {chosen.length} 项
            </label>}
          </>}
          {intent && <p className="font-medium">
            {intent === "note" ? "仅修改原笔记的勾选框，保留正文和日期。" : "用笔记的勾选状态更新应用中的待办。"}
          </p>}
          <div className="max-h-[min(32vh,230px)] overflow-y-auto space-y-0.5">
            {!visible.length && <p className={"text-center py-3 " + muted}>
              {!rows.length ? "未找到 Markdown 待办" : review ? "没有勾选差异" : "没有需要新增的待办"}
            </p>}
            {(intent ? chosen : visible).map((row) => (
              <label key={row.sourceKey} className={"flex items-start gap-2 py-1.5 rounded-lg " + (intent ? "" : "cursor-pointer")}>
                {!intent && <input type="checkbox" className="mt-1 shrink-0" disabled={busy}
                  checked={selected.has(row.sourceKey)} onChange={(e) => {
                    const next = new Set(selected);
                    if (e.target.checked) next.add(row.sourceKey);
                    else next.delete(row.sourceKey);
                    setSelected(next);
                  }} />}
                <div className="min-w-0 break-words">
                  <div>{row.title}</div>
                  <div className={"flex flex-wrap gap-x-1 items-center text-[11px] " + muted}>
                    <span>第 {row.line} 行 · {row.dueDate || ""}</span>
                    {intent ? <>
                      {stateLabel(intent === "note" ? row.completed : !row.completed)}
                      <ArrowRight size={11} /> {stateLabel(intent === "app" ? row.completed : !row.completed)}
                    </> : review ? "笔记" + stateLabel(row.completed) + " · 应用" + stateLabel(!row.completed)
                      : stateLabel(row.completed) + (row.duplicate ? " · 同文任务" : "")}
                  </div>
                </div>
              </label>
            ))}
          </div>
          {ambiguous > 0 && <p className={muted}>有 {ambiguous} 项无法唯一匹配，已跳过勾选同步。</p>}
        </>}
        {error && <p role="alert" className="text-red-500 break-words">{error}</p>}
        {notice && <p role="status" className={isDark ? "text-green-400" : "text-green-700"}>{notice}</p>}
        {note && <div className="flex flex-wrap justify-end gap-2">
          {intent ? <>
            <button type="button" className={secondary} disabled={busy} onClick={() => setIntent(null)}>返回</button>
            <button type="button" className={primary} disabled={busy || !changes.length} onClick={apply}>
              确认{changeLabel} ({changes.length})
            </button>
          </> : review && differences.length ? <>
            <button type="button" className={secondary} disabled={busy || !changes.length}
              onClick={() => setIntent("app")}>采用笔记</button>
            {note.handle && <button type="button" className={primary} disabled={busy || !changes.length}
              onClick={() => setIntent("note")}>写回笔记</button>}
          </> : !review && added.length ? (
            <button type="button" className={primary} disabled={busy || !chosen.length || !destination}
              onClick={apply}>导入所选 ({chosen.length})</button>
          ) : <button type="button" className={primary} disabled={busy} onClick={onClose}>完成</button>}
        </div>}
      </section>
    </div>
  );
}
