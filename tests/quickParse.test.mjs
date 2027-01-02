import test from "node:test";
import assert from "node:assert/strict";
import {
  detectQuickCommand,
  parseBatchQuickTasks,
  parseQuickLedger,
  parseQuickSubscription,
  parseQuickTask,
} from "../src/lib/quickParse.ts";

const friday = new Date(2027, 0, 1, 17, 45);
const lists = [{ id: "work", name: "工作任务" }, { id: "lab", name: "科研" }];
const parse = (text, now = friday) => parseQuickTask(text, lists, now);

test("速记可组合日期、时刻、清单和优先级", () => {
  const task = parse("下周一上午九点半汇报 #科研 !!");
  assert.equal(task.title, "汇报");
  assert.equal(task.dueDate, "2027-01-04");
  assert.equal(task.dueTime, "09:30");
  assert.equal(task.listId, "lab");
  assert.equal(task.priority, 2);
  assert.equal(parse("周五之前交论文 !!").title, "交论文");
  assert.equal(parse("周五之前交论文 !!").dueDate, "2027-01-01");
  assert.equal(parse("开组会 明天 15：00 #工作任务 ！！！").priority, 3);
  assert.equal(parse("开组会 明天 15：00 #工作任务 ！！！").dueTime, "15:00");
  assert.equal(parse("#科研 明晚八点复盘 !").listId, "lab");
  assert.equal(parse("完成  初稿 明天").title, "完成  初稿");
  assert.equal(parse("周报 15分钟后").dueTime, "18:00");
});

test("支持中文时刻、半点、整点、分钟和跨夜", () => {
  for (const [phrase, time] of [
    ["明天下午3点", "15:00"], ["明晚九点一刻", "21:15"],
    ["后天上午十一点三刻", "11:45"],
    ["早上七点零五分", "07:05"], ["中午十二点", "12:00"],
    ["今天下午两点半", "14:30"], ["明天13点20分", "13:20"],
    ["大后天凌晨十二点整", "00:00"], ["本周日上午九点二十分", "09:20"],
  ]) {
    assert.equal(parse(phrase + "开会").dueTime, time, phrase);
  }
  assert.equal(parse("9:30开会").dueDate, "2027-01-02");
  assert.equal(parse("今晚12点上线").dueDate, "2027-01-02");
  assert.equal(parse("今天09:30开会").dueDate, "2027-01-01");
  assert.equal(parse("周五上午9点提交").dueDate, "2027-01-08");
  assert.equal(parse("本周五上午9点提交").dueDate, "2027-01-01");
});

test("相对时间使用本地日期，正确处理跨年", () => {
  const end = new Date(2027, 11, 31, 23, 45);
  const task = parse("30分钟后取外卖", end);
  assert.equal(task.dueDate, "2028-01-01");
  assert.equal(task.dueTime, "00:15");
  assert.equal(task.title, "取外卖");
  assert.equal(parse("半小时后取外卖", end).dueTime, "00:15");
  assert.equal(parse("两小时后交稿", end).dueTime, "01:45");
  assert.equal(parse("3天后上午十点提交", end).dueDate, "2028-01-03");
  assert.equal(parse("3天后上午十点提交", end).dueTime, "10:00");
});

test("每天、工作日、每周和每月解析出有效首日", () => {
  const daily = parse("每天晚上10点背单词");
  assert.equal(daily.title, "背单词");
  assert.equal(daily.repeat, "daily");
  assert.equal(daily.dueTime, "22:00");
  assert.equal(parse("每天上午9点健身").dueDate, "2027-01-02");
  assert.equal(parse("每个工作日早上七点出发").repeat, "weekdays");
  assert.equal(parse("每个工作日早上七点出发").dueDate, "2027-01-04");
  assert.equal(parse("工作日9点晨会", new Date(2027, 0, 3)).dueDate, "2027-01-04");
  assert.equal(parse("每周五09:00开会").repeat, "weekly");
  assert.equal(parse("每周五09:00开会").dueDate, "2027-01-08");
  assert.equal(parse("每星期三游泳").dueDate, "2027-01-06");
  assert.equal(parse("每月15号交费").repeat, "monthly");
  assert.equal(parse("每月15号交费").dueDate, "2027-01-15");
  assert.equal(parse("每月31号9点汇总", new Date(2027, 0, 31, 10)).dueDate, "2027-03-31");
});

test("显式日期严格验证，缺少年份时选接下来有效的一次", () => {
  assert.equal(parse("2027-01-03 10:30开会").dueDate, "2027-01-03");
  assert.equal(parse("2028年2月29日开会").dueDate, "2028-02-29");
  assert.equal(parse("2月29号开会").dueDate, "2028-02-29");
  assert.equal(parse("1月1日交费", new Date(2027, 11, 31)).dueDate, "2028-01-01");
});

test("保留错误、不完整、歧义和纯元数据标题", () => {
  for (const input of [
    "今天", "下午三点半", "明天下午3点 #科研 !!", "#科研", "!!!", "",
    "2027-02-29开会", "2月30号开会", "今天25:00开会", "25点回家", "1:72交稿",
    "2027-00-00出发", "0分钟后去取", "报告 #不存在", "好好学习！", "C#教程",
    "开会 !!!!", "写下今天的日志", "周末出门", "每周一、三、五健身", "每周末健身",
    "工作日程安排", "工作日志", "一点点努力", "每天的天气预报",
  ]) assert.deepEqual(parse(input), { title: input }, input);
  const duplicated = [...lists, { id: "lab2", name: "科研" }];
  assert.deepEqual(parseQuickTask("看论文 #科研", duplicated, friday), { title: "看论文 #科研" });
});

test("中文和混写的月日、单独日号都能提取聚餐日期", () => {
  for (const input of [
    "五号聚餐", "一月五号聚餐", "5号聚餐", "五日聚餐", "1月五日聚餐",
    "一月5号聚餐", "一月 五号 聚餐", "聚餐 五号", "聚餐 一月五日",
    "2027年一月五号聚餐", "二〇二七年一月五日聚餐",
  ]) {
    const task = parse(input);
    assert.equal(task.dueDate, "2027-01-05", input);
    assert.equal(task.title, "聚餐", input);
    assert.equal(task.repeat, undefined, input);
  }
  const event = parse("五号晚上七点半聚餐 #科研 !!");
  assert.equal(event.title, "聚餐");
  assert.equal(event.dueDate, "2027-01-05");
  assert.equal(event.dueTime, "19:30");
  assert.equal(event.listId, "lab");
  assert.equal(event.priority, 2);
  assert.equal(parse("十二月二十五日交换礼物").dueDate, "2027-12-25");
  assert.equal(parse("每月五号交租").dueDate, "2027-01-05");
  assert.equal(parse("每月五号交租").title, "交租");
  assert.equal(parse("每月五号交租").repeat, "monthly");
});

test("单独的日期包含今天，过期后跨月、跨年，跳过不存在的日期", () => {
  const jan6 = new Date(2027, 0, 6);
  assert.equal(parse("五号聚餐", new Date(2027,0,5,19)).dueDate, "2027-01-05");
  assert.equal(parse("五号聚餐", jan6).dueDate, "2027-02-05");
  assert.equal(parse("一月五号聚餐", jan6).dueDate, "2028-01-05");
  assert.equal(parse("五号聚餐", new Date(2027,11,31)).dueDate, "2028-01-05");
  assert.equal(parse("三十一号对账", new Date(2027,1,1)).dueDate, "2027-03-31");
  assert.equal(parse("二月二十九日开会").dueDate, "2028-02-29");
  assert.equal(parse("下个月五号聚餐", jan6).dueDate, "2027-02-05");
  assert.equal(parse("本月五号聚餐", jan6).dueDate, "2027-01-05");
});

test("无效的中文日期和编号、时长不应被从标题中移除", () => {
  for (const input of [
    "二月三十号聚餐", "三十二号开会", "零号聚餐", "十三月五号交费", "二零二七年二月二十九日开会",
    "五号线换乘", "二号楼取件", "五号车厢集合", "一日游", "一日三餐", "七日内提交",
    "五号", "一月五号", "每月三十二号开会", "下个月三十一号对账",
  ]) assert.deepEqual(parse(input), { title: input }, input);
});

test("待办速记支持提前提醒短语与多行批量解析", () => {
  const task = parse("明天下午3点开组会 提前1小时 提前30分钟 #工作任务 !!");
  assert.equal(task.title, "开组会");
  assert.equal(task.dueDate, "2027-01-02");
  assert.equal(task.dueTime, "15:00");
  assert.equal(task.listId, "work");
  assert.equal(task.priority, 2);
  assert.deepEqual(task.advanceMinutes, [60, 30]);

  const batch = parseBatchQuickTasks(
    "- [ ] 明天9点开会 #工作任务\n2. 五号聚餐 !!\n整理周报",
    lists,
    friday
  );
  assert.equal(batch.length, 3);
  assert.equal(batch[0].title, "开会");
  assert.equal(batch[0].dueTime, "09:00");
  assert.equal(batch[1].title, "聚餐");
  assert.equal(batch[1].dueDate, "2027-01-05");
  assert.equal(batch[2].title, "整理周报");
});

test("斜杠指令与自然语言记账、订阅速记解析准确", () => {
  assert.equal(detectQuickCommand("/pay 午饭 35").mode, "ledger");
  assert.equal(detectQuickCommand("/in 工资 12000").defaultLedgerType, "income");
  assert.equal(detectQuickCommand("/sub ChatGPT 20美元 每月5号").mode, "subscription");

  const lunch = parseQuickLedger("午饭 35.5", friday);
  assert.equal(lunch.type, "expense");
  assert.equal(lunch.amount, 35.5);
  assert.equal(lunch.currency, "CNY");
  assert.equal(lunch.category, "food");
  assert.equal(lunch.title, "午饭");
  assert.equal(lunch.date, "2027-01-01");

  const taxi = parseQuickLedger("昨天 打车 42", friday);
  assert.equal(taxi.date, "2026-12-31");
  assert.equal(taxi.category, "transport");
  assert.equal(taxi.amount, 42);

  const coffee = parseQuickLedger("咖啡 $5.5", friday);
  assert.equal(coffee.currency, "USD");
  assert.equal(coffee.amount, 5.5);
  assert.equal(coffee.category, "food");

  const salary = parseQuickLedger("工资 +12000", friday);
  assert.equal(salary.type, "income");
  assert.equal(salary.category, "salary");
  assert.equal(salary.amount, 12000);

  const tagged = parseQuickLedger("买耳机 299 #购物", friday);
  assert.equal(tagged.category, "shopping");
  assert.equal(tagged.title, "买耳机");

  const gpt = parseQuickSubscription("ChatGPT Plus 20美元 每月5号", friday);
  assert.equal(gpt.recognized, true);
  assert.equal(gpt.name, "ChatGPT Plus");
  assert.equal(gpt.price, 20);
  assert.equal(gpt.currency, "USD");
  assert.equal(gpt.cycle, "monthly");
  assert.equal(gpt.nextBillingDate, "2027-01-05");
  assert.equal(gpt.category, "ai");

  const bili = parseQuickSubscription("B站大会员 148 每年3月15日", friday);
  assert.equal(bili.cycle, "yearly");
  assert.equal(bili.price, 148);
  assert.equal(bili.nextBillingDate, "2027-03-15");
  assert.equal(bili.category, "media");
});
