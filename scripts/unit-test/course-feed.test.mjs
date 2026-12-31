// 강의 검색·강의평 · 게시판 홈의 최근 글 · 내가 쓴 글
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { __reset, __seed, stats, Timestamp } from "./fakes/firestore.mjs";
import * as course from "../../src/services/courseService.ts";
import * as feed from "../../src/services/forestFeedService.ts";
import { fetchMyPosts, myPostKey } from "../../src/services/myPostsService.ts";
import { OFFICIAL_BOARDS } from "../../src/types/board.ts";
import { LOUNGES } from "../../src/types/lounge.ts";
import { makeBigrams } from "../../src/utils/ngram.ts";

const SD = "meiji.ac.jp";
const C = `schools/${SD}/departments/commerce/courses`;
beforeEach(() => { __reset(); feed.invalidateFeedCache(); });

const seedCourse = (id, extra) => __seed(`${C}/${id}`, {
  name: "マーケティング論", teacher: "山田 太郎", day: "月", period: 2, year: 2026, semester: "春", verified: true,
  nameGrams: makeBigrams("マーケティング論"), teacherGrams: makeBigrams("山田 太郎"), ...extra,
});

test("searchCourses: 강의명·교수명 어느 쪽으로도 찾고, 연도·학기·요일로 거른다", async () => {
  seedCourse("a");
  seedCourse("b", { name: "流通論", nameGrams: makeBigrams("流通論"), teacher: "佐藤", teacherGrams: makeBigrams("佐藤"), day: "火" });
  seedCourse("c", { semester: "秋" });
  const q = { schoolDomain: SD, deptId: "commerce", year: 2026, semester: "春" };
  assert.deepEqual((await course.searchCourses({ ...q, keyword: "マーケ" })).map((c) => c.id), ["a"]);
  assert.deepEqual((await course.searchCourses({ ...q, keyword: "佐藤" })).map((c) => c.id), ["b"]);
  assert.deepEqual((await course.searchCourses({ ...q, keyword: "山田", day: "火" })).map((c) => c.id), []);
  assert.deepEqual(await course.searchCourses({ ...q, keyword: "マ" }), [], "한 글자는 검색하지 않는다");
});

test("🛡 강의명이 글자가 아닌 문서가 섞여도 검색이 멈추지 않는다", async () => {
  seedCourse("ok");
  seedCourse("bad", { name: { evil: true }, verified: false });
  seedCourse("bad2", { name: "講義", teacher: 123, nameGrams: makeBigrams("講義") });
  const slot = await course.searchCoursesBySlot({ schoolDomain: SD, deptId: "commerce", year: 2026, semester: "春", day: "月", period: 2 });
  assert.deepEqual(slot.map((c) => c.id).sort(), ["bad2", "ok"]);
  assert.equal(slot.find((c) => c.id === "bad2").teacher, "");
  assert.equal(course.toCourse("x", { name: 5 }), null);
});

test("💰 fetchConfirmState: 확인이 몇 건이든 읽기 2회", async () => {
  for (let i = 0; i < 500; i++) __seed(`${C}/x/confirms/u${i}`, { uid: `u${i}` });
  stats.reads = 0;
  const st = await course.fetchConfirmState(SD, "commerce", "x", "u7");
  assert.deepEqual(st, { count: 500, mine: true, verifiedByCrowd: true });
  assert.equal(stats.reads, 2, "예전에는 500회");
  assert.equal((await course.fetchConfirmState(SD, "commerce", "x", "nobody")).mine, false);
  assert.equal((await course.fetchConfirmState(SD, "commerce", "none", "u1")).verifiedByCrowd, false);
});

test("confirmCourse: 한 사람이 두 번 눌러도 1건", async () => {
  await course.confirmCourse(SD, "commerce", "x", "u1");
  await course.confirmCourse(SD, "commerce", "x", "u1");
  assert.equal((await course.fetchConfirmState(SD, "commerce", "x", "u1")).count, 1);
});

test("강의평: 다시 쓰면 고쳐 쓰기(작성일 유지), 집계는 평균·태그·내 글", async () => {
  const loc = { schoolDomain: SD, deptId: "commerce", courseId: "a" };
  const input = { rating: 4, tags: ["easyCredit"], text: "良い", language: "ja", year: 2026, semester: "春" };
  await course.setCourseReview(loc, "u1", input);
  const first = (await course.fetchCourseReviews(loc))[0];
  await course.setCourseReview(loc, "u1", { ...input, rating: 2 });
  await course.setCourseReview(loc, "u2", { ...input, rating: 5, tags: ["easyCredit", "testBased"] });
  const reviews = await course.fetchCourseReviews(loc);
  assert.equal(reviews.length, 2);
  const mine = reviews.find((r) => r.uid === "u1");
  assert.equal(mine.createdAt, first.createdAt);
  assert.ok(mine.updatedAt);
  const agg = course.aggregateReviews(reviews, "u1");
  assert.equal(agg.count, 2);
  assert.equal(agg.average, 3.5);
  assert.deepEqual(agg.tagCounts, { easyCredit: 2, testBased: 1 });
  assert.equal(agg.mine.rating, 2);
  assert.deepEqual(await course.fetchReviewStats(loc), { count: 2, average: 3.5 });
});

test("🛡 toReview: 별점이 이상하면 버리고, 나머지 항목은 안전한 값으로", () => {
  assert.equal(course.toReview("u", { rating: "5" }), null);
  assert.equal(course.toReview("u", { rating: 9 }), null);
  const r = course.toReview("u", { rating: 3, tags: "easy", text: { a: 1 }, year: {}, semester: [], language: 7 });
  assert.deepEqual([r.tags, r.text, r.year, r.semester, r.language], [[], null, 0, "春", "ja"]);
  assert.deepEqual(course.toReview("u", { rating: 3, tags: ["easyCredit", 5, null] }).tags, ["easyCredit"]);
});

test("💰 게시판 홈의 최근 글: 60초 안에 다시 열면 읽지 않는다 / 글을 쓰면 다시 읽는다", async () => {
  for (let i = 1; i <= 5; i++) __seed(`lounges/chat/posts/p${i}`, { title: `t${i}`, body: "b", authorUid: "u", createdAt: Timestamp.fromMillis(i) });
  __seed(`lounges/job/posts/j1`, { title: "就活", body: "b", authorUid: "u", createdAt: Timestamp.fromMillis(99) });
  const items = await feed.fetchForestFeed("minna");
  assert.deepEqual(items.map((i) => i.id), ["j1", "p5", "p4", "p3"], "게시판마다 3건씩 모아 새 순서로");
  assert.equal(items[0].key, feed.feedKey("lounge", "job", "j1"));
  const before = stats.reads;
  await feed.fetchForestFeed("minna");
  assert.equal(stats.reads, before, "캐시");
  feed.invalidateFeedCache();
  await feed.fetchForestFeed("minna");
  assert.ok(stats.reads > before);
});

test("💰 fetchMyPosts: 조회 수 = 게시판 수(현재 값을 기록해 두고, 늘면 테스트가 알려 준다)", async () => {
  __seed(`schools/${SD}/boards/free/posts/p1`, { title: "mine", authorUid: "me", commentCount: 2, createdAt: Timestamp.fromMillis(10) });
  __seed(`schools/${SD}/boards/free/posts/p2`, { title: "deleted", authorUid: "me", deleted: true, createdAt: Timestamp.fromMillis(11) });
  __seed(`lounges/chat/posts/p3`, { title: "lounge", authorUid: "me", createdAt: Timestamp.fromMillis(20) });
  __seed(`lounges/chat/posts/p4`, { title: "other", authorUid: "someone", createdAt: Timestamp.fromMillis(30) });
  stats.queries = 0; stats.reads = 0;
  const mine = await fetchMyPosts(SD, "me");
  assert.deepEqual(mine.map((p) => p.title), ["lounge", "mine"]);
  assert.equal(stats.queries, 1 + OFFICIAL_BOARDS.length + LOUNGES.length, "게시판 목록 1 + 학교 게시판 + 숲 게시판");
  // 결과가 없는 조회도 1회로 계산된다 → 글이 하나도 없는 사람도 켤 때마다 약 19회
  assert.equal(stats.reads, 1 + (OFFICIAL_BOARDS.length - 1) + 2 + (LOUNGES.length - 1) + 1);
  assert.equal((await fetchMyPosts(null, "me")).length, 1, "학교를 고르지 않은 사람은 숲 글만");
  assert.equal(myPostKey("board", "free", "p1"), "board:free:p1");
});
