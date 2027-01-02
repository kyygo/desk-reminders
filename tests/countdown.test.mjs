import assert from "node:assert/strict";
import test from "node:test";
import { countdownFor, selectCountdowns } from "../src/lib/countdown.ts";

const task = {
  id: "test", listId: "work", title: "交付", completed: false,
  createdAt: new Date(2027, 0, 1, 9).getTime(),
  dueDate: "2027-01-01", dueTime: "10:00", order: 0,
};
const at = (now, extra) => countdownFor({ ...task, ...extra }, now);

test("精确到分钟，截止分钟提示已到期，之后才算逾期", () => {
  const half = at(new Date(2027, 0, 1, 9, 30, 1));
  assert.equal(half.remaining, "剩 30分钟");
  assert.equal(half.elapsed, "30分钟");
  assert.equal(half.percent, 50);
  assert.equal(half.urgency, "today");
  assert.equal(at(new Date(2027, 0, 1, 9, 59, 59)).remaining, "剩 1分钟");
  assert.equal(at(new Date(2027, 0, 1, 10, 0)).remaining, "已到期");
  assert.equal(at(new Date(2027, 0, 1, 10, 0, 59)).urgency, "today");
  const late = at(new Date(2027, 0, 2, 12, 3));
  assert.equal(late.remaining, "已逾期 1天 2小时 3分钟");
  assert.equal(late.urgency, "late");
  assert.equal(late.percent, 100);
});

test("全天事项按本地日历计算今天、明天及逾期，跨年和闰日也成立", () => {
  const allDay = { dueTime: null };
  const tomorrow = at(new Date(2026, 11, 31, 23, 59, 59), allDay);
  assert.equal(tomorrow.remaining, "明天");
  assert.equal(tomorrow.dateLabel, "2027年1月1日");
  assert.equal(at(new Date(2027, 0, 1, 23, 59, 59), allDay).remaining, "今天");
  assert.equal(at(new Date(2027, 0, 2, 0), allDay).remaining, "已逾期 1天");
  assert.equal(at(new Date(2028, 1, 28, 9), { dueDate: "2028-03-01", dueTime: null }).remaining, "剩 2天");
  assert.equal(at(new Date(2027, 2, 13, 23), { dueDate: "2027-03-15", dueTime: null }).remaining, "剩 2天");
});

test("进度不会超出范围，逾期后正向计时仍从创建时间开始", () => {
  const before = at(new Date(2026, 11, 23, 9));
  assert.equal(before.percent, 0);
  assert.equal(before.elapsed, "不足 1 分钟");
  assert.equal(before.urgency, "later");
  assert.equal(at(new Date(2026, 11, 30, 9)).urgency, "soon");
  const after = at(new Date(2027, 0, 1, 11), { dueTime: "08:30" });
  assert.equal(after.percent, 100);
  assert.equal(after.elapsed, "2小时");
  assert.equal(at(new Date(2027, 0, 1, 9), { dueTime: "09:00" }).percent, 100);
});

test("过滤已完成、未指定截止或无效日期，先最近到期再最近逾期", () => {
  const now = new Date(2027, 0, 1, 9);
  const tasks = [
    {...task, id: "older", dueDate: "2026-12-30", flagged: true},
    {...task, id: "all-day", dueTime: null},
    {...task, id: "invalid", dueDate: "2027-02-29"},
    {...task, id: "time", dueTime: "24:05"},
    {...task, id: "done", completed: true},
    {...task, id: "other", dueDate: null},
    {...task, id: "soon", dueTime: "09:30", flagged: true, listId: "personal"},
    {...task, id: "recent", dueDate: "2026-12-31", listId: "personal"},
    task,
  ];
  const ids = filter => selectCountdowns(tasks, filter, now).map(item => item.task.id);
  assert.deepEqual(ids("all"), ["soon", "test", "all-day", "recent", "older"]);
  assert.deepEqual(ids("flagged"), ["soon", "older"]);
  assert.deepEqual(ids("list:personal"), ["soon", "recent"]);
});
