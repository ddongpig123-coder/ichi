import type { ClassSession, Day, Period } from "../types/timetable";

// ============================================================
// 時間割スコア（I-1 / docs/TIMETABLE-MAKER-V2.md §7）— RN 非依存の純関数。
// 100 点から「しんどい要素」を引いていく。**高いほど余裕のある時間割、低いほどきつい時間割。**
// 称号は付けない（DECISIONS 2026-10-28）。曜日・時限だけで計算できるので、
// 時間割メーカーの結果カードとホームの時間割で同じ関数を使う。
//
// 減点表（重みは §7 の案。変えるときはここだけ直せば両方に反映される）:
//   1限の授業          −6 / コマ
//   土曜の授業         −10 / コマ
//   登校日             3日まで 0 / 4日 −5 / 5日 −12 / 6日 −20
//   空きコマ           −3 / コマ（同じ日の最初〜最後の授業の間の空き）
//   5限以降の授業      −3 / コマ
//   4コマ以上連続する日 −4 / 日
//   1コマだけの日      −4 / 日
//   0〜100 に収める
// ============================================================

export type ScoreItemKey =
  | "firstPeriod"
  | "saturday"
  | "days"
  | "gaps"
  | "evening"
  | "longRun"
  | "singleClassDay";

export interface ScoreItem {
  key: ScoreItemKey;
  count: number; // コマ数・日数（days は登校日数）
  points: number; // 減点（0 以下）
}

export interface TimetableScore {
  score: number; // 0〜100
  items: ScoreItem[]; // 減点のあった項目だけ（内訳の表示用）
  // 結果カードのバッジ用（減点が 0 でも数は出したい）
  firstPeriodCount: number;
  dayCount: number;
  gapCount: number;
  hasSaturday: boolean;
}

export const SCORE_WEIGHTS = {
  firstPeriod: 6,
  saturday: 10,
  daysPenalty: { 4: 5, 5: 12, 6: 20 } as Record<number, number>,
  gap: 3,
  evening: 3,
  eveningFrom: 5, // この時限以降を「夕方」とみなす
  longRun: 4,
  longRunLength: 4, // 何コマ連続から「長い日」か
  singleClassDay: 4,
} as const;

interface Slot {
  day: Day;
  period: Period;
}

/** 同じ日の時限（昇順・重複なし）から、最長の連続コマ数を返す */
function longestRun(periods: number[]): number {
  let best = 1;
  let run = 1;
  for (let i = 1; i < periods.length; i++) {
    run = periods[i] === periods[i - 1] + 1 ? run + 1 : 1;
    if (run > best) best = run;
  }
  return best;
}

/** 曜日・時限の組から点数を出す。授業が 1 つも無ければ null（点数を出さない） */
export function scoreSlots(slots: readonly Slot[]): TimetableScore | null {
  // 同じマスに 2 つ入っていても 1 コマとして数える
  const byDay = new Map<Day, Set<number>>();
  for (const s of slots) {
    let set = byDay.get(s.day);
    if (!set) byDay.set(s.day, (set = new Set()));
    set.add(s.period);
  }
  if (byDay.size === 0) return null;

  let firstPeriod = 0;
  let saturday = 0;
  let gaps = 0;
  let evening = 0;
  let longRunDays = 0;
  let singleDays = 0;
  for (const [day, set] of byDay) {
    const periods = [...set].sort((a, b) => a - b);
    if (periods[0] === 1) firstPeriod += 1;
    if (day === "土") saturday += periods.length;
    gaps += periods[periods.length - 1] - periods[0] + 1 - periods.length;
    evening += periods.filter((p) => p >= SCORE_WEIGHTS.eveningFrom).length;
    if (longestRun(periods) >= SCORE_WEIGHTS.longRunLength) longRunDays += 1;
    if (periods.length === 1) singleDays += 1;
  }
  const dayCount = byDay.size;

  const items: ScoreItem[] = [];
  const push = (key: ScoreItemKey, count: number, points: number) => {
    if (points > 0) items.push({ key, count, points: -points });
  };
  push("firstPeriod", firstPeriod, firstPeriod * SCORE_WEIGHTS.firstPeriod);
  push("saturday", saturday, saturday * SCORE_WEIGHTS.saturday);
  push("days", dayCount, SCORE_WEIGHTS.daysPenalty[Math.min(dayCount, 6)] ?? 0);
  push("gaps", gaps, gaps * SCORE_WEIGHTS.gap);
  push("evening", evening, evening * SCORE_WEIGHTS.evening);
  push("longRun", longRunDays, longRunDays * SCORE_WEIGHTS.longRun);
  push("singleClassDay", singleDays, singleDays * SCORE_WEIGHTS.singleClassDay);

  const total = items.reduce((sum, it) => sum + it.points, 100);
  return {
    score: Math.max(0, Math.min(100, total)),
    items,
    firstPeriodCount: firstPeriod,
    dayCount,
    gapCount: gaps,
    hasSaturday: saturday > 0,
  };
}

/** 時間割（授業の一覧）から点数を出す。曜日・時限の無い「その他」の授業は数えない */
export function scoreSessions(sessions: readonly ClassSession[]): TimetableScore | null {
  const slots: Slot[] = [];
  for (const s of sessions) {
    if (s.day !== null && s.period !== null) slots.push({ day: s.day, period: s.period });
  }
  return scoreSlots(slots);
}
