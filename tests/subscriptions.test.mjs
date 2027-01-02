import { test } from "node:test";
import assert from "node:assert/strict";
import {
  advanceBillingDate,
  buildMonthBillingCalendar,
  buildSubscriptionTaskPayload,
  daysUntilBilling,
  exportSubscriptionsCSV,
  exportSubscriptionsICS,
  exportSubscriptionsJSON,
  fetchLiveExchangeRates,
  monthlyCNY,
  occurrencesInMonth,
  parseErApiRates,
  parseImportedSubscriptionsJSON,
  parseJsDelivrRates,
  resolveExchangeRates,
  spentCNY,
  spentOriginal,
  summarizeByCategory,
  summarizeSubscriptions,
  summarizeUpcomingMonths,
  toCNY,
  yearlyCNY,
} from "../src/lib/subscriptions.ts";
import { changesBetween } from "../src/lib/storeSync.ts";

const sampleSubs = [
  {
    id: "sub-gpt",
    name: "ChatGPT Plus",
    price: 20,
    currency: "USD",
    cycle: "monthly",
    nextBillingDate: "2027-01-05",
    billingAnchorDay: 5,
    category: "ai",
    color: "#10A37F",
    autoRenew: true,
    remindDaysBefore: 3,
    status: "active",
    totalSpent: 60,
    billingCount: 3,
    notes: "绑定 Visa 卡",
    createdAt: 1000,
  },
  {
    id: "sub-bili",
    name: "B站大会员",
    price: 148,
    currency: "CNY",
    cycle: "yearly",
    nextBillingDate: "2027-03-15",
    billingAnchorDay: 15,
    category: "media",
    color: "#FB7299",
    autoRenew: false,
    remindDaysBefore: 7,
    status: "active",
    totalSpent: 148,
    billingCount: 1,
    notes: "",
    createdAt: 2000,
  },
  {
    id: "sub-paused",
    name: "已暂停服务",
    price: 50,
    currency: "CNY",
    cycle: "monthly",
    nextBillingDate: "2027-01-04",
    billingAnchorDay: 4,
    category: "other",
    color: "#71717A",
    autoRenew: false,
    remindDaysBefore: 1,
    status: "paused",
    totalSpent: 100,
    billingCount: 2,
    notes: "",
    createdAt: 3000,
  },
];

test("exchange rates merge custom overrides and ignore invalid values", () => {
  const rates = resolveExchangeRates({ USD: 7.1, EUR: -5, HKD: Number.NaN, CNY: 99 });
  assert.equal(rates.USD, 7.1);
  assert.equal(rates.CNY, 1);
  assert.equal(rates.EUR, 7.85);
  assert.equal(rates.HKD, 0.93);
  assert.equal(toCNY(20, "USD", rates), 142);
  assert.equal(monthlyCNY(sampleSubs[0], rates), 142);
  assert.equal(yearlyCNY(sampleSubs[0], rates), 1704);
  assert.ok(Math.abs(monthlyCNY(sampleSubs[1], rates) - 148 / 12) < 1e-9);
});

test("billing date advances with month-end anchor clamping including leap years", () => {
  const sub = { nextBillingDate: "2026-01-31", cycle: "monthly", billingAnchorDay: null };
  const feb = advanceBillingDate(sub);
  assert.equal(feb.nextBillingDate, "2026-02-28");
  assert.equal(feb.billingAnchorDay, 31);
  const mar = advanceBillingDate({ ...sub, ...feb });
  assert.equal(mar.nextBillingDate, "2026-03-31");

  const leapFeb = advanceBillingDate({
    nextBillingDate: "2028-01-31",
    cycle: "monthly",
    billingAnchorDay: 31,
  });
  assert.equal(leapFeb.nextBillingDate, "2028-02-29");

  const quarterly = advanceBillingDate({
    nextBillingDate: "2027-01-10",
    cycle: "quarterly",
    billingAnchorDay: 10,
  });
  assert.equal(quarterly.nextBillingDate, "2027-04-10");
});

test("month billing calendar projects active cycles accurately and skips inactive subscriptions", () => {
  const rates = resolveExchangeRates({ USD: 7 });
  const jan = buildMonthBillingCalendar(sampleSubs, 2027, 0, rates);
  assert.equal(jan.occurrenceCount, 1);
  assert.equal(jan.monthTotalCNY, 140);
  assert.equal(jan.byDate["2027-01-05"]?.length, 1);
  assert.equal(jan.byDate["2027-01-04"], undefined);

  const mar = buildMonthBillingCalendar(sampleSubs, 2027, 2, rates);
  assert.equal(mar.occurrenceCount, 2);
  assert.equal(mar.monthTotalCNY, 140 + 148);

  const weeklyDates = occurrencesInMonth(
    { nextBillingDate: "2027-01-02", cycle: "weekly", billingAnchorDay: 2, status: "active" },
    2027,
    0
  );
  assert.deepEqual(weeklyDates, [
    "2027-01-02",
    "2027-01-09",
    "2027-01-16",
    "2027-01-23",
    "2027-01-30",
  ]);
});

test("overview, category breakdown, and 6-month forecast summarize active spending", () => {
  const rates = resolveExchangeRates({ USD: 7 });
  assert.equal(daysUntilBilling("2027-01-05", "2027-01-02"), 3);

  const overview = summarizeSubscriptions(sampleSubs, rates, "2027-01-02");
  assert.equal(overview.activeCount, 2);
  assert.equal(overview.pausedCount, 1);
  assert.equal(overview.dueSoon.length, 1);
  assert.equal(overview.nextUpcoming?.sub.id, "sub-gpt");
  // Total spent includes paused subscriptions: $60*7 + 148 + 100 = 668
  assert.equal(spentOriginal(sampleSubs[0]), 60);
  assert.equal(spentCNY(sampleSubs[0], rates), 420);
  assert.equal(overview.totalSpentCNY, 668);
  assert.equal(overview.totalBillingCount, 6);

  const cats = summarizeByCategory(sampleSubs, rates);
  assert.equal(cats.length, 2);
  assert.equal(cats[0].category, "ai");
  assert.equal(cats[0].spentCNY, 420);
  assert.ok(Math.abs(cats[0].share + cats[1].share - 100) < 1e-6);

  const forecast = summarizeUpcomingMonths(sampleSubs, rates, "2027-01-02", 6);
  assert.equal(forecast.length, 6);
  assert.equal(forecast[0].totalCNY, 140);
  assert.equal(forecast[2].totalCNY, 288);
});

test("task sync payload maps advance reminders and currency conversion", () => {
  const rates = resolveExchangeRates({ USD: 7.25 });
  const payload = buildSubscriptionTaskPayload(sampleSubs[0], rates);
  assert.equal(payload.sourceKey, "sub:sub-gpt");
  assert.equal(payload.dueDate, "2027-01-05");
  assert.equal(payload.dueTime, "09:00");
  assert.deepEqual(payload.advanceMinutes, [4320, 1440]);
  assert.match(payload.title, /ChatGPT Plus/);
  assert.match(payload.title, /¥145\.00/);
});

test("ICS, CSV, and JSON export/import round-trip safely", () => {
  const rates = resolveExchangeRates({ USD: 7.2 });
  const ics = exportSubscriptionsICS(sampleSubs, rates, new Date("2027-01-02T00:00:00Z"));
  assert.match(ics, /BEGIN:VCALENDAR/);
  assert.match(ics, /RRULE:FREQ=MONTHLY/);
  assert.match(ics, /TRIGGER:-P3D/);
  assert.doesNotMatch(ics, /已暂停服务/);

  const csv = exportSubscriptionsCSV(sampleSubs, rates);
  assert.ok(csv.startsWith("\uFEFF名称,分类,状态"));
  assert.match(csv, /ChatGPT Plus,AI 工具,生效中,20,USD/);

  const json = exportSubscriptionsJSON(sampleSubs, { USD: 7.2 });
  const parsed = parseImportedSubscriptionsJSON(json);
  assert.equal(parsed.skipped, 0);
  assert.equal(parsed.subscriptions.length, 3);
  assert.equal(parsed.exchangeRates?.USD, 7.2);

  const partial = parseImportedSubscriptionsJSON(
    JSON.stringify({
      subscriptions: [
        sampleSubs[0],
        { name: "", price: 10, nextBillingDate: "2027-01-05" },
        { name: "坏日期", price: 10, nextBillingDate: "2027-02-30" },
      ],
    })
  );
  assert.equal(partial.subscriptions.length, 1);
  assert.equal(partial.skipped, 2);
});

test("changesBetween tracks subscription additions, updates, and deletions", () => {
  const base = { revision: 3, lists: [{ id: "inbox" }], tasks: [], subscriptions: [sampleSubs[0]], settings: {} };
  const updated = { ...sampleSubs[0], price: 25 };
  const patch = changesBetween(base, { ...base, subscriptions: [updated, sampleSubs[1]] });
  assert.deepEqual(patch.subscriptions.map((s) => s.id), ["sub-gpt", "sub-bili"]);
  assert.deepEqual(patch.deleteSubscriptions, []);

  const delPatch = changesBetween(base, { ...base, subscriptions: [] });
  assert.deepEqual(delPatch.deleteSubscriptions, ["sub-gpt"]);
});

test("live exchange rate parsers invert CNY base and fallback cleanly across providers", async () => {
  const er = parseErApiRates({
    time_last_update_unix: 1798900000,
    rates: { CNY: 1, USD: 0.14, HKD: 1.1 },
  });
  assert.equal(er.rates.USD, Math.round((1 / 0.14) * 10000) / 10000);
  assert.equal(er.updatedAt, 1798900000 * 1000);

  const jsd = parseJsDelivrRates({
    cny: { usd: 0.15, eur: 0.13 },
  });
  assert.equal(jsd.rates.USD, Math.round((1 / 0.15) * 10000) / 10000);
  assert.equal(jsd.rates.EUR, Math.round((1 / 0.13) * 10000) / 10000);

  let calls = 0;
  const fallback = await fetchLiveExchangeRates(async (url) => {
    calls += 1;
    if (String(url).includes("open.er-api.com")) {
      throw new Error("timeout");
    }
    return {
      ok: true,
      json: async () => ({ cny: { usd: 0.15, hkd: 1.17 } }),
    };
  });
  assert.equal(calls, 2);
  assert.equal(fallback.source, "currency-api (jsDelivr)");
  assert.equal(fallback.rates.USD, Math.round((1 / 0.15) * 10000) / 10000);
});
