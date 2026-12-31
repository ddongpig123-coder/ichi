import { collection, getDocs, limit, query, where } from "firebase/firestore";
import { db } from "../config/firebase";
import type { Course, Semester } from "../types/course";
import {
  COURSE_SEARCH_LIMIT,
  SLOT_SEARCH_LIMIT,
  searchCourses,
  searchCoursesBySlot,
  type CourseSearchParams,
  type CourseSlotParams,
} from "./courseService";

// ============================================================
// 新年度のシラバスが入るまで、前年度の講義データで代用する（2026-12-31）
//
// 年度の選択は 1 月 1 日から翌年度まで選べる（3 月に 1 年分の履修を組むため —
// semesterTimetables.getAvailableYears）。一方、講義データは大学がシラバスを公開してから
// 運営側が手元で投入するまで入らない（例年 3〜4 月。DATA-MANUAL の年次チェックリスト）。
// その間に「2027 春」で講義を探すと **全部 0 件** になる。新入生がいちばん使う時期に
// 検索も「自動で組む」も空になるので、その年度の公式データが無いあいだだけ前年度で代用する。
//
// ・判定は学部・学期ごとに「公式データ（verified: true）が 1 件でもあるか」。
//   ユーザー登録の講義（verified: false）は数えない — 誰かが 1 件登録しただけで代用が切れてしまうため。
// ・読み取りは判定 1 回につき最大 2 件（limit(1) × 2）。結果は覚えておく（下の resolved）。
// ・前年度で代用しているあいだは、その年度にユーザーが登録した講義も出るよう両方の年度を引く。
// ・新年度のデータが入れば、次の判定から自動で新年度に切り替わる（コードの変更も OTA も要らない）。
// ・判定に失敗したら今までどおり（代用しない）。
// ============================================================

// 代用中・どちらにも無いときの判定を覚えておく時間。新年度のデータが入ったら、
// 開いたままのアプリでもこの時間のうちに切り替わる。
const RECHECK_MS = 10 * 60 * 1000;

interface YearParams {
  schoolDomain: string;
  deptId: string;
  year: number;
  semester: Semester;
}

const resolved = new Map<string, { at: number; year: number; final: boolean }>();
const inflight = new Map<string, Promise<number>>();

const keyOf = (p: YearParams) => `${p.schoolDomain}|${p.deptId}|${p.year}|${p.semester}`;

async function hasOfficialCourses(p: YearParams, year: number): Promise<boolean> {
  const snap = await getDocs(
    query(
      collection(db, "schools", p.schoolDomain, "departments", p.deptId, "courses"),
      where("year", "==", year),
      where("semester", "==", p.semester),
      where("verified", "==", true),
      limit(1)
    )
  );
  return !snap.empty;
}

/**
 * 検索に使う「講義データの年度」を返す。
 * その年度の公式データがあれば year、無くて前年度にあれば year - 1、どちらにも無ければ year。
 */
export async function resolveCourseDataYear(p: YearParams): Promise<number> {
  const key = keyOf(p);
  const hit = resolved.get(key);
  // その年度のデータが「ある」と分かったら、消えることはないのでずっと覚えておく
  if (hit && (hit.final || Date.now() - hit.at < RECHECK_MS)) return hit.year;
  const running = inflight.get(key);
  if (running) return running;

  const job = (async () => {
    try {
      if (await hasOfficialCourses(p, p.year)) {
        resolved.set(key, { at: Date.now(), year: p.year, final: true });
        return p.year;
      }
      const year = (await hasOfficialCourses(p, p.year - 1)) ? p.year - 1 : p.year;
      resolved.set(key, { at: Date.now(), year, final: false });
      return year;
    } catch (e) {
      // 判定できないときは今までどおり。覚えない（次の検索でもう一度確かめる）
      console.warn("course data year check failed:", e);
      return p.year;
    } finally {
      inflight.delete(key);
    }
  })();
  inflight.set(key, job);
  return job;
}

function mergeById(first: Course[], second: Course[], max: number): Course[] {
  const seen = new Set(first.map((c) => c.id));
  return [...first, ...second.filter((c) => !seen.has(c.id))].slice(0, max);
}

/** searchCourses と同じ。その年度の公式データがまだ無いあいだは前年度のデータも引く。 */
export async function searchCoursesAcrossYears(params: CourseSearchParams): Promise<Course[]> {
  const dataYear = await resolveCourseDataYear(params);
  if (dataYear === params.year) return searchCourses(params);
  const [own, prev] = await Promise.all([
    searchCourses(params),
    searchCourses({ ...params, year: dataYear }),
  ]);
  return mergeById(own, prev, COURSE_SEARCH_LIMIT);
}

/** searchCoursesBySlot と同じ。その年度の公式データがまだ無いあいだは前年度のデータも引く。 */
export async function searchCoursesBySlotAcrossYears(params: CourseSlotParams): Promise<Course[]> {
  const dataYear = await resolveCourseDataYear(params);
  if (dataYear === params.year) return searchCoursesBySlot(params);
  const [own, prev] = await Promise.all([
    searchCoursesBySlot(params),
    searchCoursesBySlot({ ...params, year: dataYear }),
  ]);
  return mergeById(own, prev, SLOT_SEARCH_LIMIT);
}

/** テスト用: 覚えている判定を消す */
export function resetCourseDataYearCache(): void {
  resolved.clear();
  inflight.clear();
}
