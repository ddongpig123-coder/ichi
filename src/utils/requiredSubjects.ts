import type { AllocCourse } from "../data/allocationInterdisciplinaryMath";
import { normalizeSubjectName } from "../data/gradAllocationMeijiCommerce";
import type { Course } from "../types/course";

// ============================================================
// 時間割メーカー v2: 「便覧の必修」を今学期の講義に結び付ける（docs/TIMETABLE-MAKER-V2.md [2]）。
// RN 非依存の純関数。配当表（便覧）は科目名・単位・配当年次・必修の印だけを持ち、
// 「今学期どの曜日・時限に開講されるか」はシラバス由来の講義データ（Firestore）にしか無い。
// → 科目名で突き合わせる。表記ゆれは normalizeSubjectName（NFKC・空白・〔M〕・ダッシュ）で吸収する。
// ============================================================

export interface RequiredSubject {
  name: string; // 便覧の科目名（表示用）
  key: string; // 正規化した名前（突き合わせ用）
  units: number;
}

/**
 * その学年の必修科目（便覧の配当表から）。同じ名前は 1 つにまとめる。
 * gakka = 法のコース・経営の学科で絞る値（allocationGakkaFilter）。他コースの行は出さない。
 */
export function requiredSubjectsFor(
  alloc: readonly AllocCourse[] | null,
  grade: number,
  gakka: string | null
): RequiredSubject[] {
  if (!alloc) return [];
  const seen = new Set<string>();
  const out: RequiredSubject[] = [];
  for (const c of alloc) {
    if (c.mark !== "必修" || !c.years.includes(grade)) continue;
    if (c.gakka && c.gakka !== gakka) continue; // 学科・コースの行は自分の学科・コースのものだけ（未選択なら出さない）
    const key = normalizeSubjectName(c.name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ name: c.name, key, units: c.units });
  }
  return out;
}

// 科目名の後ろに付いてよいのは、クラス名・注記のかっこだけ（「English IB (a)」「英語Ⅰａ（再履修）」）。
// ただの前方一致にすると「線形代数Ⅰ」が「線形代数Ⅱ」（NFKC で I / II）や「線形代数Ⅰ演習」まで拾ってしまう。
const SUFFIX_OPENERS = "([〔【<〈《";

/** 正規化した講義名が、その科目（正規化した科目名）のクラスにあたるか */
export function isSectionOfSubject(nameKey: string, subjectKey: string): boolean {
  if (nameKey === subjectKey) return true;
  return nameKey.startsWith(subjectKey) && SUFFIX_OPENERS.includes(nameKey.charAt(subjectKey.length));
}

/**
 * 検索で引いた講義のうち、その必修科目にあたるものだけを返す。
 * ① 名前が（正規化して）完全に同じ ② 無ければ、科目名 + かっこ書き（クラス名・再履修など）の順。
 * 曜日・時限の無い講義（集中・オンデマンド）は自動配置できないので除く。
 */
export function matchCoursesToSubject(subjectKey: string, courses: readonly Course[]): Course[] {
  const placed = courses.filter((c) => c.day !== null && c.period !== null);
  const exact = placed.filter((c) => normalizeSubjectName(c.name) === subjectKey);
  if (exact.length > 0) return exact;
  return placed.filter((c) => isSectionOfSubject(normalizeSubjectName(c.name), subjectKey));
}
