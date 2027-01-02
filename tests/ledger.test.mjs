import { test } from "node:test";
import assert from "node:assert/strict";
import {
  entryCNY,
  exportLedgerCSV,
  exportLedgerJSON,
  groupEntriesByDate,
  guessLedgerCategory,
  matchLedgerCategoryByTag,
  parseImportedLedgerJSON,
  summarizeLedgerByCategory,
  summarizeMonthLedger,
} from "../src/lib/ledger.ts";
import { resolveExchangeRates } from "../src/lib/subscriptions.ts";
import { changesBetween } from "../src/lib/storeSync.ts";

const sampleEntries = [
  {
    id: "l-1",
    type: "expense",
    amount: 35,
    currency: "CNY",
    category: "food",
    title: "午饭",
    date: "2027-01-03",
    notes: "",
    subscriptionId: null,
    createdAt: 1000,
  },
  {
    id: "l-2",
    type: "expense",
    amount: 20,
    currency: "USD",
    category: "subscription",
    title: "ChatGPT Plus（续费）",
    date: "2027-01-03",
    notes: "",
    subscriptionId: "sub-gpt",
    createdAt: 2000,
  },
  {
    id: "l-3",
    type: "income",
    amount: 10000,
    currency: "CNY",
    category: "salary",
    title: "1月工资",
    date: "2027-01-01",
    notes: "",
    subscriptionId: null,
    createdAt: 500,
  },
  {
    id: "l-other-month",
    type: "expense",
    amount: 99,
    currency: "CNY",
    category: "shopping",
    title: "上月网购",
    date: "2026-12-28",
    notes: "",
    subscriptionId: null,
    createdAt: 100,
  },
];

test("ledger category guessing and tag matching work for expense and income", () => {
  assert.equal(guessLedgerCategory("瑞幸咖啡", "expense"), "food");
  assert.equal(guessLedgerCategory("滴滴打车回家", "expense"), "transport");
  assert.equal(guessLedgerCategory("Steam 买游戏", "expense"), "entertainment");
  assert.equal(guessLedgerCategory("1月工资发放", "income"), "salary");
  assert.equal(guessLedgerCategory("差旅报销", "income"), "reimburse");
  assert.deepEqual(matchLedgerCategoryByTag("购物"), { category: "shopping", type: "expense" });
  assert.deepEqual(matchLedgerCategoryByTag("报销"), { category: "reimburse", type: "income" });
});

test("monthly ledger summary converts currencies, splits subscription vs daily, and tracks budget", () => {
  const rates = resolveExchangeRates({ USD: 7 });
  assert.equal(entryCNY(sampleEntries[1], rates), 140);

  const summary = summarizeMonthLedger(sampleEntries, 2027, 0, rates, 1000);
  assert.equal(summary.expenseCNY, 175);
  assert.equal(summary.incomeCNY, 10000);
  assert.equal(summary.balanceCNY, 9825);
  assert.equal(summary.subscriptionExpenseCNY, 140);
  assert.equal(summary.dailyExpenseCNY, 35);
  assert.equal(summary.budget, 1000);
  assert.equal(summary.budgetRemaining, 825);
  assert.ok(Math.abs(summary.budgetUsagePct - 17.5) < 1e-6);

  const cats = summarizeLedgerByCategory(sampleEntries, 2027, 0, "expense", rates);
  assert.equal(cats.length, 2);
  assert.equal(cats[0].category, "subscription");
  assert.equal(cats[0].totalCNY, 140);

  const grouped = groupEntriesByDate(sampleEntries.slice(0, 3), rates);
  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].iso, "2027-01-03");
  assert.equal(grouped[0].expenseCNY, 175);
});

test("ledger CSV and JSON export/import round-trip cleanly", () => {
  const rates = resolveExchangeRates({ USD: 7.2 });
  const csv = exportLedgerCSV(sampleEntries, rates);
  assert.ok(csv.startsWith("\uFEFF日期,类型,项目,分类"));
  assert.match(csv, /2027-01-03,支出,ChatGPT Plus（续费）,订阅服务,20\.00,USD,144\.00/);

  const json = exportLedgerJSON(sampleEntries, 3000);
  const parsed = parseImportedLedgerJSON(json);
  assert.equal(parsed.skipped, 0);
  assert.equal(parsed.entries.length, 4);
  assert.equal(parsed.monthlyBudget, 3000);

  const partial = parseImportedLedgerJSON(
    JSON.stringify({
      ledger: [
        sampleEntries[0],
        { title: "", amount: 10, date: "2027-01-03" },
        { title: "坏日期", amount: 10, date: "2027-02-30" },
      ],
    })
  );
  assert.equal(partial.entries.length, 1);
  assert.equal(partial.skipped, 2);
});

test("changesBetween tracks ledger additions and deletions", () => {
  const base = {
    revision: 1,
    lists: [{ id: "inbox" }],
    tasks: [],
    subscriptions: [],
    ledger: [sampleEntries[0]],
    settings: {},
  };
  const added = changesBetween(base, { ...base, ledger: [sampleEntries[0], sampleEntries[1]] });
  assert.deepEqual(added.ledger.map((e) => e.id), ["l-2"]);
  assert.deepEqual(added.deleteLedger, []);

  const removed = changesBetween(base, { ...base, ledger: [] });
  assert.deepEqual(removed.deleteLedger, ["l-1"]);
});
