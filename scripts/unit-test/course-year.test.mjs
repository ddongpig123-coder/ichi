// 새 연도 시라버스가 들어오기 전: 전년도 강의로 대신 검색하기 (src/services/courseYearService.ts)
// ⚠️ 이 테스트는 #197 의 단위 테스트 틀(scripts/unit-test/register.mjs · fakes/)로 돈다.
//    #197 이 머지되면 `npm test` 가 자동으로 같이 돌린다. 그 전에는 아무도 이 파일을 실행하지 않는다(앱 번들에도 안 들어간다).
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { __reset, __seed, stats } from "./fakes/firestore.mjs";
import * as cy from "../../src/services/courseYearService.ts";
import { makeBigrams } from "../../src/utils/ngram.ts";

const SD = "meiji.ac.jp";
const C = `schools/${SD}/departments/commerce/courses`;
beforeEach(() => { __reset(); cy.resetCourseDataYearCache(); });

const seed = (id, extra) => __seed(`${C}/${id}`, {
  name: "マーケティング論", teacher: "山田 太郎", day: "月", period: 2, year: 2026, semester: "春", verified: true,
  nameGrams: makeBigrams("マーケティング論"), teacherGrams: makeBigrams("山田 太郎"), ...extra,
});
const q = { schoolDomain: SD, deptId: "commerce", semester: "春" };

test("그 연도 공식 데이터가 있으면 그대로(전년도를 섞지 않는다)", async () => {
  seed("a26"); seed("a27", { year: 2027 });
  assert.equal(await cy.resolveCourseDataYear({ ...q, year: 2027 }), 2027);
  assert.deepEqual((await cy.searchCoursesAcrossYears({ ...q, year: 2027, keyword: "マーケ" })).map((c) => c.id), ["a27"]);
  assert.deepEqual((await cy.searchCoursesBySlotAcrossYears({ ...q, year: 2027, day: "月", period: 2 })).map((c) => c.id), ["a27"]);
});

test("새 연도 데이터가 없으면 전년도로 대신한다", async () => {
  seed("a26"); seed("fall26", { semester: "秋" });
  assert.equal(await cy.resolveCourseDataYear({ ...q, year: 2027 }), 2026);
  assert.deepEqual((await cy.searchCoursesAcrossYears({ ...q, year: 2027, keyword: "マーケ" })).map((c) => c.id), ["a26"]);
  assert.deepEqual((await cy.searchCoursesBySlotAcrossYears({ ...q, year: 2027, day: "月", period: 2 })).map((c) => c.id), ["a26"]);
});

test("사용자가 등록한 새 연도 강의 1건만으로는 대신하기가 끊기지 않고, 그 강의도 같이 나온다", async () => {
  seed("a26");
  seed("user27", { year: 2027, verified: false, addedBy: "u1", name: "マーケティング演習", nameGrams: makeBigrams("マーケティング演習") });
  assert.equal(await cy.resolveCourseDataYear({ ...q, year: 2027 }), 2026);
  const ids = (await cy.searchCoursesAcrossYears({ ...q, year: 2027, keyword: "マーケ" })).map((c) => c.id);
  assert.deepEqual(ids, ["user27", "a26"]);
});

test("어느 연도에도 없으면 그 연도 그대로(0건)", async () => {
  seed("old", { year: 2025 });
  assert.equal(await cy.resolveCourseDataYear({ ...q, year: 2027 }), 2027);
  assert.deepEqual(await cy.searchCoursesAcrossYears({ ...q, year: 2027, keyword: "マーケ" }), []);
});

test("학기별로 따로 판단한다(봄은 새 연도, 가을은 전년도)", async () => {
  seed("s27", { year: 2027 }); seed("f26", { semester: "秋" });
  assert.equal(await cy.resolveCourseDataYear({ ...q, year: 2027 }), 2027);
  assert.equal(await cy.resolveCourseDataYear({ ...q, semester: "秋", year: 2027 }), 2026);
});

test("💰 판단은 기억한다: 같은 학부·학기를 여러 번 물어도 조회는 처음 한 번(최대 2회)", async () => {
  seed("a26");
  stats.queries = 0;
  await Promise.all([cy.resolveCourseDataYear({ ...q, year: 2027 }), cy.resolveCourseDataYear({ ...q, year: 2027 })]);
  await cy.resolveCourseDataYear({ ...q, year: 2027 });
  assert.equal(stats.queries, 2, "새 연도 1회 + 전년도 1회");
  seed("b27", { year: 2027 });
  stats.queries = 0;
  assert.equal(await cy.resolveCourseDataYear({ ...q, year: 2027 }), 2026, "10분 안에는 기억한 값");
  assert.equal(stats.queries, 0);
});

test("새 연도 데이터가 적재되면 다음 판단부터 새 연도로 넘어간다", async () => {
  seed("a26");
  assert.equal(await cy.resolveCourseDataYear({ ...q, year: 2027 }), 2026);
  seed("b27", { year: 2027 });
  cy.resetCourseDataYearCache(); // 실제 앱에서는 10분 뒤 또는 앱을 다시 켰을 때
  assert.equal(await cy.resolveCourseDataYear({ ...q, year: 2027 }), 2027);
  assert.deepEqual((await cy.searchCoursesAcrossYears({ ...q, year: 2027, keyword: "マーケ" })).map((c) => c.id), ["b27"]);
});
