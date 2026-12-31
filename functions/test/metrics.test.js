import { test } from "node:test";
import assert from "node:assert/strict";
import { jstDay, jstDayStartMs, addDays, isDay, computeDailyMetrics } from "../metrics.js";

test("jstDay: 日本時間で日付が変わる", () => {
  assert.equal(jstDay(Date.parse("2026-12-11T14:59:59Z")), "2026-12-11");
  assert.equal(jstDay(Date.parse("2026-12-11T15:00:00Z")), "2026-12-12");
  assert.equal(jstDayStartMs("2026-12-12"), Date.parse("2026-12-11T15:00:00Z"));
});

test("addDays / isDay: 月・年をまたぐ", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2027-03-01", -1), "2027-02-28");
  assert.equal(isDay("2026-12-12"), true);
  assert.equal(isDay("2026-02-30"), false);
  assert.equal(isDay("12/12"), false);
});

function sample() {
  const day = "2026-12-12";
  const activeByDay = new Map([
    ["2026-12-12", new Set(["a", "b", "bot"])],
    ["2026-12-10", new Set(["a", "c"])],
    ["2026-11-20", new Set(["d"])],
    ["2026-11-01", new Set(["e"])], // 30 日より前 → MAU に入らない
  ]);
  const createdDayByUid = new Map([
    ["a", "2026-11-12"], // ちょうど 30 日前 → d30 の対象・今日開いた
    ["f", "2026-11-12"], // ちょうど 30 日前 → 来ていない
    ["b", "2026-11-08"], // 34 日前 → d30w の対象・直近 7 日に来た
    ["g", "2026-11-06"], // 36 日前 → d30w の対象・来ていない
    ["h", "2026-11-05"], // 37 日前 → 対象外
    ["c", "2026-12-12"], // 今日作成
    ["bot", "2026-11-12"], // 運営 → どこにも数えない
  ]);
  return {
    day,
    activeByDay,
    createdDayByUid,
    operators: new Set(["bot"]),
    posts: [
      { day, authorUid: "a" },
      { day, authorUid: "bot" },
      { day: "2026-12-11", authorUid: "b" },
    ],
    comments: [
      { day, authorUid: "a" },
      { day, authorUid: "c" },
    ],
  };
}

test("computeDailyMetrics: 運営アカウントを除いて数える", () => {
  const m = computeDailyMetrics(sample());
  assert.equal(m.dau, 2); // a, b（bot は除く）
  assert.equal(m.wau, 3); // a, b, c
  assert.equal(m.mau, 4); // a, b, c, d
  assert.equal(m.dauAvg7, 0.6); // (2 + 2) / 7 → 0.57 → 0.6
  assert.equal(m.dauMauPct, 15); // 0.6 / 4
  assert.equal(m.newAccounts, 1); // c
  assert.equal(m.userPosts, 1);
  assert.equal(m.userComments, 2);
  assert.equal(m.writers, 2); // a, c
  assert.deepEqual(m.d30, { cohort: 2, retained: 1, pct: 50 }); // a, f のうち a
  assert.deepEqual(m.d30w, { cohort: 4, retained: 2, pct: 50 }); // a, f, b, g のうち a, b
});

test("computeDailyMetrics: 対象が 0 人なら割合は null", () => {
  const m = computeDailyMetrics({
    day: "2026-12-12",
    activeByDay: new Map(),
    createdDayByUid: new Map(),
    operators: new Set(),
    posts: [],
    comments: [],
  });
  assert.equal(m.dau, 0);
  assert.equal(m.dauMauPct, null);
  assert.equal(m.d30.pct, null);
});

test("isMissingIndex: 索引が無いエラーだけを見分ける", async () => {
  const { isMissingIndex } = await import("../metrics.js");
  assert.equal(isMissingIndex({ code: 9, message: "9 FAILED_PRECONDITION: The query requires an index" }), true);
  assert.equal(isMissingIndex(new Error("9 FAILED_PRECONDITION: The query requires a COLLECTION_GROUP_ASC index")), true);
  assert.equal(isMissingIndex({ code: 7, message: "PERMISSION_DENIED" }), false);
  assert.equal(isMissingIndex({ code: 14, message: "UNAVAILABLE" }), false);
  assert.equal(isMissingIndex(null), false);
});
