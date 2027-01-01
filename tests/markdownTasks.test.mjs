import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseMarkdown, compareMarkdown, createImportedTasks, applyCheckmarks,
  readMarkdown, writeCheckmarks, snapshotId,
} from "../src/lib/markdownTasks.ts";

test("recognizes Obsidian tasks, dates and nested checkboxes, not metadata or examples", () => {
  const text = [
    "\uFEFF---", "- [ ] metadata", "---", "## Today", "",
    "- [ ] 写作 📅 2028-02-29", "   * [X] 校对 ✅ 2028-02-28", "> 1. [x] 发送 [due:: 2028-02-29] ^email",
    "~~~text", "- [ ] example", "~~~", "    " + "\x60\x60\x60md", "- [x] fake", "\x60\x60\x60",
    "<!--", "- [x] private", "-->", "%%", "- [ ] ignored", "%%", "- [-] cancelled",
    "- [ ] 无效日期 📅 2027-02-29", "- [ ]   ", "2) [ ] 简报",
  ].join("\r\n");
  const rows = parseMarkdown(text, "one");
  assert.deepEqual(rows.map((row) => [row.line, row.title, row.completed, row.dueDate]), [
    [6, "写作", false, "2028-02-29"],
    [7, "校对", true, null],
    [8, "发送", true, "2028-02-29"],
    [22, "无效日期 📅 2027-02-29", false, null],
    [24, "简报", false, null],
  ]);
  assert.equal(rows[1].completedAt, new Date(2028, 1, 28).getTime());
});

test("checks, moved lines and completed dates do not create duplicates or cross-link files", () => {
  const original = parseMarkdown("- [ ] 会议 📅 2027-01-22 ^meeting\n- [x] 报告", "a");
  const tasks = createImportedTasks(original, "work", "Inbox.md", [{ order: -9 }]);
  assert.equal(tasks[0].order, -11);
  assert.equal(tasks[1].order, -10);
  assert.equal(tasks[1].completed, true);
  assert.equal(tasks[0].listId, "work");
  assert.notEqual(tasks[0].id, tasks[1].id);
  const next = "# 本周\n- [x] 报告\n- [X] 会议 📅 2027-01-22 ✅ 2027-01-22 ^meeting\n- [ ] 复盘";
  const { added, differences } = compareMarkdown(parseMarkdown(next, "a"), tasks);
  assert.deepEqual(added.map((row) => row.title), ["复盘"]);
  assert.equal(differences.length, 1);
  assert.equal(differences[0].task.id, tasks[0].id);
  assert.equal(compareMarkdown(parseMarkdown(next, "b"), tasks).added.length, 3);
  assert.equal(compareMarkdown(parseMarkdown(next, "a"), [...tasks, tasks[0]]).ambiguous, 1);
});

test("identical rows remain separately importable, with ambiguous edits disabled", () => {
  const text = "- [ ] 重复\n- [ ] 重复\n- [ ] 重复 ^unique";
  const rows = parseMarkdown(text, "a");
  assert.equal(new Set(rows.map((row) => row.sourceKey)).size, 3);
  assert.deepEqual(rows.map((row) => row.duplicate), [true, true, false]);
  const tasks = createImportedTasks(rows, "work", "Inbox.md", []).map((t) => ({ ...t, completed: true }));
  const after = compareMarkdown(rows, tasks);
  assert.equal(after.added.length, 0);
  assert.equal(after.differences.length, 1);
  assert.equal(after.ambiguous, 2);
  assert.throws(() => applyCheckmarks(text, [{ row: rows[0], task: tasks[0] }]));
});

test("edits selected checks only, preserves UTF-8 BOM, emoji, indentation and mixed line endings", async () => {
  const text = "\uFEFF- [ ] 三月 📅 2027-03-02\r\n\n  1) [X] 👋🏽 结束  \r+ [ ] 不变";
  const file = new File([text], "Inbox.md");
  assert.equal(await readMarkdown(file), text);
  const rows = parseMarkdown(text, "a");
  const tasks = createImportedTasks(rows, "work", file.name, []).map((t) => ({ ...t, completed: !t.completed }));
  const delta = compareMarkdown(rows, tasks).differences.slice(0, 2).reverse();
  const expected = "\uFEFF- [x] 三月 📅 2027-03-02\r\n\n  1) [ ] 👋🏽 结束  \r+ [ ] 不变";
  assert.equal(applyCheckmarks(text, delta), expected);
  let staged;
  let closed = false;
  const handle = {
    async getFile() { return file; },
    async createWritable() {
      return {
        async write(t) { staged = t; },
        async close() { closed = true; },
      };
    },
  };
  assert.equal(await writeCheckmarks(handle, text, delta), expected);
  assert.ok(closed);
  assert.equal(staged, expected);
});

test("a concurrent edit after preview aborts the write", async () => {
  const text = "- [ ] 安排";
  const [row] = parseMarkdown(text, "a");
  const delta = [{ row, task: { sourceKey: row.sourceKey, completed: true } }];
  let closed = false;
  let aborted = false;
  let reads = 0;
  const handle = {
    async getFile() { return new File([reads++ ? text + "\n外部编辑" : text], "Inbox.md"); },
    async createWritable() {
      return {
        async write() {},
        async close() { closed = true; },
        async abort() { aborted = true; },
      };
    },
  };
  await assert.rejects(writeCheckmarks(handle, text, delta), /改动/);
  assert.ok(aborted);
  assert.equal(closed, false);
  aborted = false;
  await assert.rejects(writeCheckmarks(handle, text, delta), /改动/);
  assert.equal(aborted, false, "stale preview must not even open a stream");
});

test("rejects non-Markdown, binary and invalid UTF-8 files", async () => {
  await assert.rejects(readMarkdown(new File(["ok"], "Inbox.txt")));
  await assert.rejects(readMarkdown(new File(["x\0"], "Inbox.md")));
  await assert.rejects(readMarkdown(new File([Uint8Array.of(0xff)], "Inbox.md")));
});

test("read-only snapshots distinguish same-named notes and tolerate checkbox edits", async () => {
  const a = await snapshotId("Inbox.md", "# Home\n- [x] 会议");
  assert.equal(a, await snapshotId("Inbox.md", "# Home\n- [ ] 会议"));
  assert.notEqual(a, await snapshotId("Inbox.md", "# Work\n- [x] 会议"));
  assert.notEqual(a, await snapshotId("Another.md", "# Home\n- [x] 会议"));
});
