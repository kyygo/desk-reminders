import type { ReminderTask } from "../types/todo";

export interface MarkdownTask {
  line: number;
  offset: number;
  sourceKey: string;
  title: string;
  dueDate: string | null;
  completed: boolean;
  completedAt: number | null;
  duplicate: boolean;
}

function dateValue(iso: string | undefined) {
  if (!iso) return null;
  const date = new Date(iso + "T00:00:00");
  const [year, month, day] = iso.split("-").map(Number);
  return date.getFullYear() === year && date.getMonth() + 1 === month && date.getDate() === day
    ? date.getTime()
    : null;
}

/** Collect the positions of the check marks so edits preserve the rest of the file verbatim. */
export function parseMarkdown(text: string, fileId: string): MarkdownTask[] {
  const rows: MarkdownTask[] = [];
  const counts = new Map<string, number>();
  let fence = "";
  let comment = "";
  let frontmatter = false;
  let line = 0;
  for (const match of text.matchAll(/([^\r\n]*)(?:\r\n|\n|\r|$)/g)) {
    line++;
    const raw = match[1];
    const content = raw.replace(/^\s*(?:>\s*)*/, "");
    if (line === 1 && content.trimEnd() === "---" && /[\r\n](?:---|\.\.\.)[ \t]*(?:[\r\n]|$)/.test(text)) {
      frontmatter = true;
      continue;
    }
    if (frontmatter) {
      if (/^(?:---|\.\.\.)\s*$/.test(content)) frontmatter = false;
      continue;
    }
    if (fence) {
      if (content.startsWith(fence) && /^(?:\x60+|~+)\s*$/.test(content)) fence = "";
      continue;
    }
    const block = content.match(/^(\x60{3,}|~{3,})/);
    if (!comment && block) {
      fence = block[1];
      continue;
    }
    // Ignore checkboxes inside HTML comments and Obsidian's %% comment blocks.
    const hidden = !!comment;
    for (const token of content.matchAll(/<!--|-->|%%/g)) {
      if (!comment) {
        if (token[0] === "<!--") comment = "-->";
        if (token[0] === "%%") comment = "%%";
      } else if (token[0] === comment) comment = "";
    }
    if (hidden) continue;
    const task = content.match(/^(?:[-*+]|\d+[.)])\s+\[([ xX])\]\s+(.+?)\s*$/);
    if (!task) continue;
    const completed = task[1] !== " ";
    const body = task[2];
    const due = body.match(/📅\uFE0F?\s*(\d{4}-\d{2}-\d{2})(?!\d)|\[due::\s*(\d{4}-\d{2}-\d{2})\s*\]/i);
    const dueISO = due?.[1] || due?.[2];
    const dueDate = dueISO && dateValue(dueISO) !== null ? dueISO : null;
    const done = body.match(/\s?✅\uFE0F?\s*(\d{4}-\d{2}-\d{2})(?!\d)/);
    const completedAt = dateValue(done?.[1]);
    const normalized = (done && completedAt !== null ? body.replace(done[0], "") : body).trim();
    const title = (due && dueDate ? normalized.replace(due[0], "") : normalized)
      .replace(/\s+\^[\w-]+$/, "").trim();
    if (!title) continue;
    const sourceKey = "md:" + JSON.stringify([fileId, normalized]);
    counts.set(sourceKey, (counts.get(sourceKey) ?? 0) + 1);
    rows.push({
      line, offset: match.index! + raw.indexOf("[") + 1, sourceKey, title, dueDate,
      completed, completedAt: completed ? completedAt : null, duplicate: false,
    });
  }
  const occurrences = new Map<string, number>();
  for (const row of rows) {
    if ((counts.get(row.sourceKey) ?? 0) < 2) continue;
    const n = (occurrences.get(row.sourceKey) ?? 0) + 1;
    occurrences.set(row.sourceKey, n);
    row.duplicate = true;
    row.sourceKey += "#" + n;
  }
  return rows;
}

export interface Difference {
  row: MarkdownTask;
  task: ReminderTask;
}

export function compareMarkdown(rows: MarkdownTask[], tasks: ReminderTask[]) {
  const linked = new Map<string, ReminderTask | null>();
  for (const task of tasks) {
    if (task.sourceKey) linked.set(task.sourceKey, linked.has(task.sourceKey) ? null : task);
  }
  const added: MarkdownTask[] = [];
  const differences: Difference[] = [];
  let ambiguous = 0;
  for (const row of rows) {
    const task = linked.get(row.sourceKey);
    if (task === undefined) added.push(row);
    else if (!task || row.duplicate) ambiguous++;
    else if (task.completed !== row.completed) differences.push({ row, task });
  }
  return { added, differences, ambiguous };
}

export function createImportedTasks(
  rows: MarkdownTask[], listId: string, fileName: string, tasks: ReminderTask[],
): ReminderTask[] {
  const now = Date.now();
  const firstOrder = tasks.reduce((min, task) => Math.min(min, task.order), 0) - rows.length;
  return rows.map((row, index) => ({
    id: "task-" + crypto.randomUUID(), listId, title: row.title, notes: "来源 · " + fileName,
    completed: row.completed, completedAt: row.completed ? row.completedAt : null,
    dueDate: row.dueDate, dueTime: null, flagged: false, priority: 0, repeat: "none",
    order: firstOrder + index, createdAt: now, notified: false, sourceKey: row.sourceKey,
  }));
}

export function applyCheckmarks(text: string, changes: Difference[]): string {
  let offset = 0;
  const parts: string[] = [];
  for (const { row, task } of [...changes].sort((a, b) => a.row.offset - b.row.offset)) {
    const mark = text.slice(row.offset - 1, row.offset + 2);
    if (row.duplicate || row.sourceKey !== task.sourceKey || row.offset < offset ||
        !(row.completed ? /^\[[xX]\]$/ : /^\[ \]$/).test(mark)) {
      throw new Error("任务对应关系已变化，请重新选择笔记。");
    }
    parts.push(text.slice(offset, row.offset), task.completed ? "x" : " ");
    offset = row.offset + 1;
  }
  parts.push(text.slice(offset));
  return parts.join("");
}

export async function readMarkdown(file: File) {
  if (!/\.(md|markdown)$/i.test(file.name)) throw new Error("请选择 .md 或 .markdown 笔记。");
  const bytes = await file.arrayBuffer();
  // Retain the UTF-8 BOM when present. Reject undecodable bytes instead of writing replacement characters.
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new Error("笔记编码不受支持，请先另存为 UTF-8。");
  }
  if (text.includes("\0")) throw new Error("请选择 UTF-8 编码的 Markdown 笔记。");
  return text;
}

export async function writeCheckmarks(handle: FileSystemFileHandle, original: string, changes: Difference[]) {
  const next = applyCheckmarks(original, changes);
  const checkUnchanged = async () => {
    if (await readMarkdown(await handle.getFile()) !== original) {
      throw new Error("笔记已在其他地方改动，本次写回已取消。请重新选择笔记。");
    }
  };
  await checkUnchanged();
  const options = { mode: "exclusive", keepExistingData: false };
  const writer = await handle.createWritable(options);
  try {
    // The writable stream stages edits until close. Check again after the permission dialog
    // and staged write, in case the note was saved by another editor in the meantime.
    await writer.write(next);
    await checkUnchanged();
    await writer.close();
    return next;
  } catch (error) {
    await writer.abort().catch(() => {});
    throw error;
  }
}

// A file name alone cannot tell apart notes such as Work/Inbox.md and Home/Inbox.md.
// Store an opaque local association. Only the handle selected in this session is ever read or written.
interface Entry { id: string; handle: FileSystemFileHandle }

async function handleDatabase<T>(action: (db: IDBDatabase) => Promise<T>) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("desk-reminders-notes", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("files", { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  try {
    return await action(db);
  } finally {
    db.close();
  }
}

export async function identifyNote(handle: FileSystemFileHandle) {
  if (typeof handle.isSameEntry !== "function" || typeof handle.createWritable !== "function") return null;
  const entries = await handleDatabase((db) => new Promise<Entry[]>((resolve, reject) => {
    const req = db.transaction("files").objectStore("files").getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
  for (const entry of entries) {
    if (await handle.isSameEntry(entry.handle).catch(() => false)) return entry.id;
  }
  return crypto.randomUUID();
}

export function rememberNote(entry: Entry) {
  return handleDatabase((db) => new Promise<void>((resolve, reject) => {
    const tx = db.transaction("files", "readwrite");
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    tx.objectStore("files").put(entry);
  }));
}

/** Without persistent handles, only match this snapshot, ignoring checkbox toggles. */
export async function snapshotId(name: string, content: string) {
  const normalized = content.replace(/\[[xX]\]/g, "[ ]");
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalized));
  return "snapshot:" + name + ":" + Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, "0")).join("");
}
