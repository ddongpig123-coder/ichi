import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Course } from "../types/course";

// ============================================================
// 時間割メーカーの途中経過（端末内だけ）。docs/TIMETABLE-MAKER-V2.md §1
// 候補を集めている途中でアプリを閉じても、同じ学期を開けば続きから始められるようにする。
// 学期ごと・アカウントごとに 1 つ。時間割に保存したら消す。サーバーには何も送らない。
// ============================================================

export interface WizardDraft {
  version: 1;
  step: number; // 1〜4（結果の一覧は保存しない。開き直したら作り直す）
  target: number; // 目標単位
  grade: number; // 学年 1〜4
  deptId: string | null; // 講義データの学部（講義検索と同じ id）
  gakkaId: string | null; // 配当表の学科・コース
  candidates: Course[]; // 候補に入れた講義（コマ単位）
  requiredKeys: string[]; // 必ず入れる講義（courseUnitKey）
  savedAt: number;
}

const key = (uid: string, semesterKey: string) => `ichi:wizardDraft:${uid}:${semesterKey}`;
// 1 学期ぶんの候補は多くても数十コマ。壊れた・古い形の保存は捨てる
const MAX_CANDIDATES = 200;

function sanitize(raw: unknown): WizardDraft | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Partial<WizardDraft>;
  if (d.version !== 1 || !Array.isArray(d.candidates) || !Array.isArray(d.requiredKeys)) return null;
  const candidates = d.candidates
    .filter((c): c is Course => !!c && typeof c === "object" && typeof (c as Course).id === "string" && typeof (c as Course).name === "string")
    .slice(0, MAX_CANDIDATES);
  const num = (v: unknown, min: number, max: number, dflt: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : dflt;
  return {
    version: 1,
    step: num(d.step, 1, 4, 1),
    target: num(d.target, 2, 40, 20),
    grade: num(d.grade, 1, 4, 1),
    deptId: typeof d.deptId === "string" ? d.deptId : null,
    gakkaId: typeof d.gakkaId === "string" ? d.gakkaId : null,
    candidates,
    requiredKeys: d.requiredKeys.filter((k): k is string => typeof k === "string"),
    savedAt: num(d.savedAt, 0, Number.MAX_SAFE_INTEGER, 0),
  };
}

export async function loadWizardDraft(uid: string, semesterKey: string): Promise<WizardDraft | null> {
  try {
    const v = await AsyncStorage.getItem(key(uid, semesterKey));
    return v ? sanitize(JSON.parse(v)) : null;
  } catch {
    return null;
  }
}

export function saveWizardDraft(uid: string, semesterKey: string, draft: Omit<WizardDraft, "version" | "savedAt">): void {
  const data: WizardDraft = { ...draft, version: 1, savedAt: Date.now() };
  AsyncStorage.setItem(key(uid, semesterKey), JSON.stringify(data)).catch(() => {});
}

export function clearWizardDraft(uid: string, semesterKey: string): void {
  AsyncStorage.removeItem(key(uid, semesterKey)).catch(() => {});
}
