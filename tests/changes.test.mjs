import { test } from "node:test";
import assert from "node:assert/strict";
import { StoreSync, changesBetween } from "../src/lib/storeSync.ts";
import { completeTask, reopenTask, nextOccurrence } from "../src/lib/repeat.ts";

const at = day => new Date(day + "T12:00:00").getTime();
const start = {
  revision: 7, lists: [{id:"inbox"}], settings: {},
  tasks: [{id:"a", title:"晨读", dueDate:"2026-01-31", dueTime:"09:00", repeat:"monthly", completed:false,
    steps:[{id:"s",title:"阅读",done:true}],sourceKey:"origin",notified:true}],
};

test("only changed rows are submitted", () => {
  const patch = changesBetween(start, { ...start, tasks: [] });
  assert.deepEqual(patch.deleteTasks, ["a"]);
  assert.deepEqual(patch.lists, []);
  assert.equal(patch.settings, undefined);
});
test("month end clamps once, preserving the original day thereafter", () => {
  const feb = completeTask(start, "a", at("2026-01-31"));
  assert.equal(feb.tasks[1].dueDate, "2026-02-28");
  assert.equal(feb.tasks[1].sourceKey, undefined);
  assert.equal(feb.tasks[1].notified, false);
  assert.equal(feb.tasks[1].steps[0].done, false);
  const mar = completeTask(feb, feb.tasks[1].id, at("2026-02-28"));
  assert.equal(mar.tasks[2].dueDate, "2026-03-31");
  assert.equal(nextOccurrence({ ...start.tasks[0], dueDate:"2028-01-31" }, at("2028-01-31")), "2028-02-29");
});
test("weekdays skip weekends, old weekly tasks skip missed dates", () => {
  const task = {dueDate:"2027-01-01",repeat:"weekdays"};
  assert.equal(nextOccurrence(task, at("2027-01-01")), "2027-01-04");
  assert.equal(nextOccurrence({...task,repeat:"weekly"},at("2027-01-20")), "2027-01-22");
  assert.equal(nextOccurrence({...task,repeat:"daily"},at("2027-01-31")), "2027-02-01");
});
test("skip, undo, double completion, and protection of a subsequent edit", () => {
  const feb = completeTask(start, "a", at("2026-01-31"));
  assert.equal(completeTask(feb, "a", at("2026-01-31")).tasks.length, 2);
  assert.equal(reopenTask(feb, "a").tasks.length, 1);
  const skip = completeTask(start, "a", at("2026-01-31"), true);
  assert.equal(skip.tasks.length, 1);
  assert.equal(skip.tasks[0].dueDate,"2026-02-28");
  feb.tasks[1].title = "已经编辑";
  assert.equal(reopenTask(feb,"a").tasks[1].title, "已经编辑");
});
test("conflicting edits retry on top of a concurrent quick add and keep queued typing", async () => {
  const server = {...start, revision:8,tasks:[...start.tasks,{id:"quick", title:"速记"}]};
  let rendered, n = 0;
  const sync = new StoreSync(async patch => {
    if (++n === 1) return [false, server];
    assert.equal(patch.revision, 6+n);
    assert.equal(patch.tasks.length, 1);
    const next = {...server, revision:7+n, tasks:[...patch.tasks,server.tasks[1]]};
    sync.receive(next);
    return [true, next];
  }, value => { rendered = value; });
  sync.receive(start);
  const edit = title => data => ({...data, tasks:data.tasks.map(t=>t.id==="a" ? {...t,title} : t)});
  await Promise.all([sync.submit(edit("正在")),sync.submit(edit("正在编辑"))]);
  sync.receive(start);
  assert.deepEqual(rendered.tasks.map(t=>t.title),["正在编辑","速记"]);
});
test("write failure restores persisted state and surfaces an error", async () => {
  let rendered;
  const sync = new StoreSync(async () => { throw Error("disk full"); }, value=>{rendered=value;});
  sync.receive(start);
  await assert.rejects(sync.submit(data=>({...data,tasks:[]})), /disk full/);
  assert.equal(rendered.tasks[0].id,"a");
});

test("an early self-event cannot duplicate an optimistic insert while typing", async () => {
  let rendered, finish, n = 0;
  const inserted = {id:"new", title:"草稿"};
  const added = {...start, revision:8, tasks:[inserted, ...start.tasks]};
  const sync = new StoreSync(async () => {
    if (++n > 1) return [true, {...added,revision:9}];
    sync.receive(added);
    return new Promise(resolve => {finish=resolve});
  }, data => {rendered=data});
  sync.receive(start);
  const first = sync.submit(data=>({...data,tasks:[inserted,...data.tasks]}));
  const second = sync.submit(data=>({...data,settings:{...data.settings,opacity:0.7}}));
  assert.equal(rendered.tasks.length,2);
  finish([true,added]);
  await Promise.all([first,second]);
});

import { includesTask, sortTasks } from "../src/lib/views.ts";

test("focus expires at midnight without changing due dates", () => {
  const t = {dueDate:"2027-05-10", focusDate:"2027-05-02"};
  const sel = {type:"smart",id:"today"};
  assert.equal(includesTask(t,sel,"2027-05-02",""),true);
  assert.equal(includesTask(t,sel,"2027-05-03",""),false);
  assert.equal(includesTask(t,sel,"2027-05-11",""),true);
});

test("agenda shows dated items chronologically, then all-day and undated items", () => {
  const day = "2027-01-03";
  const tasks = [{id:"none"},{id:"all",dueDate:day},{id:"pm",dueDate:day,dueTime:"16:20"},
    {id:"am",dueDate:day,dueTime:"08:45"},{id:"past",dueDate:"2026-12-31"}];
  assert.deepEqual(tasks.sort((a,b)=>sortTasks(a,b,day,true)).map(t=>t.id),["past","am","pm","all","none"]);
});
