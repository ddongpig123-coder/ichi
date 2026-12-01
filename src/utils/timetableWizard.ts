import type { Course } from "../types/course";
import type { Day, Period } from "../types/timetable";
import { scoreSlots } from "./timetableScore";

// ============================================================
// 時間割メーカー（自動作成）のコアロジック — RN 非依存の純関数群。
// 講義候補プール + 制約（必須講義・目標単位範囲）から、時間が重ならない
// 時間割の組み合わせを列挙する。ランタイムは決定論的（ROADMAP §5 準拠）。
// ============================================================

// 講義（同じ courseNumber の複数コマをまとめた単位）。週2コマ等は必ずセットで配置する。
export interface CourseUnit {
  key: string; // グルーピングキー（courseNumber、無ければ name+teacher）
  name: string;
  teacher: string;
  credits: number; // 単位数（不明は 0 扱い）
  slots: { day: Day; period: Period }[];
  courses: Course[]; // このユニットに属する Course ドキュメント（コマ単位）
}

const slotKey = (day: Day, period: Period) => `${day}${period}`;

// グルーピングキー。同一キーは週複数コマの同一講義とみなし、必ずセットで配置する。
// ※ courseNumber 単独では束ねない: シラバスデータは未採番講義に "-" 等の
//   プレースホルダを共有で持つことがあり、それだと別々の講義まで1つに融合してしまう。
//   名前・教員を含めることで、本当に同一の講義（曜日/時限違い）だけをまとめる。
// 候補プールから1講義を取り除く側(画面)も必ずこれを使うこと — CourseUnit.courses には
// 同じ曜限の重複コマが入らないので、Course.id で引くと取りこぼす。
export function courseUnitKey(c: Course): string {
  return `${c.name}@@${c.teacher}@@${c.courseNumber ?? ""}`;
}

// 講義名 + 教員 + 科目ナンバーでコマをまとめる。
export function groupCourseUnits(courses: Course[]): CourseUnit[] {
  const map = new Map<string, CourseUnit>();
  for (const c of courses) {
    // 曜日・時限の無い講義（集中講義・オンデマンド・メディア〔M〕）は自動配置できない → 対象外（I-8）
    if (c.day === null || c.period === null) continue;
    const key = courseUnitKey(c);
    let u = map.get(key);
    if (!u) {
      u = { key, name: c.name, teacher: c.teacher, credits: c.credits ?? 0, slots: [], courses: [] };
      map.set(key, u);
    }
    if (!u.slots.some((s) => s.day === c.day && s.period === c.period)) {
      u.slots.push({ day: c.day, period: c.period });
      u.courses.push(c);
    }
    u.credits = Math.max(u.credits, c.credits ?? 0); // 単位はユニットにつき1つ（コマ間で同じはず）
  }
  return [...map.values()];
}

export interface WizardConstraints {
  requiredKeys: string[]; // 必ず含めるユニットの key
  minCredits: number;
  maxCredits: number;
  maxResults?: number; // 集める組み合わせの上限（既定 300）。画面は並べ替えてから上位だけ出す
}

export interface WizardResult {
  units: CourseUnit[];
  totalCredits: number;
  gapCount: number; // 各曜日の最初〜最後のコマ間に空くコマ数の合計（少ないほど詰まった時間割）
  // v2 のバッジ・並べ替え用（docs/TIMETABLE-MAKER-V2.md [4]）。計算は timetableScore と共通
  firstPeriodCount: number; // 1限の授業がある日数
  dayCount: number; // 登校日数
  hasSaturday: boolean;
  score: number; // 時間割スコア（0〜100。高いほど余裕）
}

export interface WizardOutcome {
  results: WizardResult[];
  requiredConflict: boolean; // 必須ユニット同士が衝突して不可能
  truncated: boolean; // 探索打ち切り（結果上限/ノード上限に到達）
}

/** 画面に出す組み合わせの上限 */
export const WIZARD_RESULT_LIMIT = 30;

// 並べ替え（v2 の並べ替えチップ）。既定は「登校日が少ない → 空きコマが少ない」（2026-11-05 準熙）
export type WizardSort = "days" | "gaps" | "firstPeriod" | "credits";

export function sortWizardResults(results: readonly WizardResult[], sort: WizardSort): WizardResult[] {
  const by: Record<WizardSort, (a: WizardResult, b: WizardResult) => number> = {
    days: (a, b) => a.dayCount - b.dayCount || a.gapCount - b.gapCount || b.score - a.score,
    gaps: (a, b) => a.gapCount - b.gapCount || a.dayCount - b.dayCount || b.score - a.score,
    firstPeriod: (a, b) => a.firstPeriodCount - b.firstPeriodCount || a.dayCount - b.dayCount || a.gapCount - b.gapCount,
    credits: (a, b) => b.totalCredits - a.totalCredits || a.gapCount - b.gapCount || a.dayCount - b.dayCount,
  };
  return [...results].sort(by[sort]);
}

function metricsFor(units: CourseUnit[]) {
  const sc = scoreSlots(units.flatMap((u) => u.slots));
  return {
    gapCount: sc?.gapCount ?? 0,
    firstPeriodCount: sc?.firstPeriodCount ?? 0,
    dayCount: sc?.dayCount ?? 0,
    hasSaturday: sc?.hasSaturday ?? false,
    score: sc?.score ?? 100,
  };
}

const MAX_NODES = 200000; // 組み合わせ爆発の保険（候補が多すぎても固まらない）

export function generateTimetables(units: CourseUnit[], c: WizardConstraints): WizardOutcome {
  const maxResults = c.maxResults ?? 300;
  // 詰まった時間割を先に見つけやすいよう、任意ユニットは単位数の多い順に試す。
  const required = units.filter((u) => c.requiredKeys.includes(u.key));
  const optional = units
    .filter((u) => !c.requiredKeys.includes(u.key))
    .sort((a, b) => b.credits - a.credits);

  // 必須ユニットをまず配置（衝突チェック）。
  const occupied = new Set<string>();
  let baseCredits = 0;
  for (const u of required) {
    for (const s of u.slots) {
      const k = slotKey(s.day, s.period);
      if (occupied.has(k)) return { results: [], requiredConflict: true, truncated: false };
      occupied.add(k);
    }
    baseCredits += u.credits;
  }
  if (baseCredits > c.maxCredits) return { results: [], requiredConflict: false, truncated: false };

  // 並べ替えは画面のチップで変わるので、ここでは多めに集めて全部返す（上位の切り出しは画面側）
  const collectCap = maxResults;
  const results: WizardResult[] = [];
  const chosen: CourseUnit[] = [];
  let nodes = 0;
  let truncated = false;

  const fits = (u: CourseUnit): boolean =>
    u.slots.every((s) => !occupied.has(slotKey(s.day, s.period)));
  const add = (u: CourseUnit) => {
    for (const s of u.slots) occupied.add(slotKey(s.day, s.period));
  };
  const remove = (u: CourseUnit) => {
    for (const s of u.slots) occupied.delete(slotKey(s.day, s.period));
  };
  const record = (credits: number) => {
    if (credits < c.minCredits || credits > c.maxCredits) return;
    const all = [...required, ...chosen];
    if (all.length === 0) return; // 授業が 1 つも無い「組み合わせ」は出さない
    results.push({ units: all, totalCredits: credits, ...metricsFor(all) });
  };

  const dfs = (i: number, credits: number) => {
    if (results.length >= collectCap || ++nodes > MAX_NODES) {
      truncated = true;
      return;
    }
    if (credits >= c.minCredits) record(credits); // 現在の選択が範囲内なら1つの解として記録
    if (i >= optional.length || credits >= c.maxCredits) return;
    for (let j = i; j < optional.length; j++) {
      const u = optional[j];
      if (credits + u.credits > c.maxCredits || !fits(u)) continue;
      add(u);
      chosen.push(u);
      dfs(j + 1, credits + u.credits);
      chosen.pop();
      remove(u);
      if (results.length >= collectCap || nodes > MAX_NODES) {
        truncated = true;
        return;
      }
    }
  };
  dfs(0, baseCredits);

  return { results, requiredConflict: false, truncated };
}

export interface TargetOutcome extends WizardOutcome {
  widened: boolean; // ±2 で 0 件だったので ±4 に広げた
  overTarget: boolean; // 必須だけで目標 +4 を超えている（広げても 0 件になる原因）
  // 候補が足りず目標に届かないので、届く範囲でいちばん単位の多い組み合わせを返した
  //（[3] を飛ばして必須だけで作っても結果が出るように — MAKER-V2 [3]）
  short: boolean;
}

/**
 * 目標単位 1 つから作る（v2: 利用者には数字 1 つだけ聞く）。
 * 内部では 目標±2 で探し、0 件なら ±4 に広げてもう一度だけ探す。
 * それでも 0 件で、原因が「候補が足りない」なら、目標より少ない単位で組める中から多いものを返す。
 */
export function generateForTarget(
  units: CourseUnit[],
  requiredKeys: string[],
  target: number
): TargetOutcome {
  const run = (spread: number, minCredits = Math.max(0, target - spread), maxResults?: number) =>
    generateTimetables(units, { requiredKeys, minCredits, maxCredits: target + spread, maxResults });
  const requiredCredits = units
    .filter((u) => requiredKeys.includes(u.key))
    .reduce((sum, u) => sum + u.credits, 0);
  const first = run(2);
  if (first.requiredConflict || first.results.length > 0) {
    return { ...first, widened: false, overTarget: false, short: false };
  }
  const wide = run(4);
  const overTarget = requiredCredits > target + 4;
  if (wide.results.length > 0 || overTarget) {
    return { ...wide, widened: wide.results.length > 0, overTarget, short: false };
  }
  // 目標に届かない: 下限を外して集め、いちばん多い単位から 2 単位以内のものだけ残す
  const any = run(4, 0, SHORT_COLLECT);
  const best = any.results.reduce((max, r) => Math.max(max, r.totalCredits), 0);
  const results = any.results.filter((r) => r.totalCredits >= best - 2);
  return { ...any, results, widened: false, overTarget: false, short: results.length > 0 };
}

// 下限なしで集めるときは小さい組み合わせも数に入るので、多めに集めてから上を切り出す
const SHORT_COLLECT = 2000;
