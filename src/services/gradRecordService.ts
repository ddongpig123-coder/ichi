import AsyncStorage from "@react-native-async-storage/async-storage";
import { getTimetable } from "./timetableService";
import type { GradRecord } from "../utils/gradCalc";
import type { CourseId } from "../data/gradAllocationMeijiCommerce";

// ============================================================
// 卒業要件マジシャンの修得記録（端末ローカル保存）
// 成績・修得記録は運営サーバーに平文で置かない方針（docs/CREDIT-TRACKING.md §6-2）。
// 本格版の E2E 金庫（users/{uid}/creditVault）ができるまでは AsyncStorage のみに保存する。
// → 端末を変えると記録は引き継がれない（画面で明示）。
// ============================================================

// 画面の選択状態（学部・学科など）。これを保存しないと、画面を出入りするたびに
// 学部が既定へ戻り、学部ごとに分かれている入力（zoneBaselines）が「消えた」ように見える。
export interface GradUiState {
  facultyId: string | null;
  deptId: string | null;
  bandKey: string | null;
  // 商学部マスターは key で保存する（配列の並びを変えても壊れないように）
  masterKey: string | null;
  grade: number;
  isRyugakusei: boolean;
}

export interface GradState {
  version: 2;
  records: GradRecord[];
  baseline: Record<string, number>; // 商学部: 成績表の区分別合計（記録していない過去分）
  courseId: CourseId | null;
  // 商学部以外(区分のみ診断)の区分別合計。コンテキスト("facultyId/deptId/residency")ごとに分離。
  zoneBaselines?: Record<string, Record<string, number>>;
  // 画面の選択状態。古い保存データには無いので任意。
  ui?: GradUiState;
}

const EMPTY: GradState = { version: 2, records: [], baseline: {}, courseId: null, zoneBaselines: {} };

// 保存データの ui を安全に取り出す（型が壊れていれば捨てる）。
function sanitizeUi(raw: any): GradUiState | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const num = (v: any, min: number, max: number, dflt: number) =>
    typeof v === "number" && v >= min && v <= max ? v : dflt;
  return {
    facultyId: typeof raw.facultyId === "string" ? raw.facultyId : null,
    deptId: typeof raw.deptId === "string" ? raw.deptId : null,
    bandKey: typeof raw.bandKey === "string" ? raw.bandKey : null,
    masterKey: typeof raw.masterKey === "string" ? raw.masterKey : null,
    grade: num(raw.grade, 1, 4, 3),
    isRyugakusei: typeof raw.isRyugakusei === "boolean" ? raw.isRyugakusei : true,
  };
}

function storageKey(uid: string | null) {
  return `ichi:gradRecords:${uid ?? "guest"}`;
}

export async function loadGradState(uid: string | null): Promise<GradState> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(uid));
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw) as Partial<GradState>;
    return {
      version: 2,
      records: Array.isArray(parsed.records) ? parsed.records : [],
      baseline: parsed.baseline ?? {},
      courseId: parsed.courseId ?? null,
      zoneBaselines: parsed.zoneBaselines ?? {},
      ui: sanitizeUi(parsed.ui),
    };
  } catch (e) {
    console.warn("gradRecords load failed:", e);
    return EMPTY;
  }
}

export async function saveGradState(uid: string | null, state: GradState): Promise<void> {
  try {
    await AsyncStorage.setItem(storageKey(uid), JSON.stringify(state));
  } catch (e) {
    console.warn("gradRecords save failed:", e);
  }
}

// ── バックアップ（書き出し / 読み込み） ───────────────────────────
// 記録は端末ローカルにしか無いので、機種変更・再インストールで消える。
// E2E 金庫（CREDIT-TRACKING §6-2, Phase 3）ができるまでの橋渡しとして、
// JSON テキストで手動の持ち出し・持ち込みを用意する。
// ファイル入出力ではなくテキストにしたのは依存パッケージを増やさないため
// （ネイティブは OS の共有シート、Web はクリップボードに載せる）。

const BACKUP_KIND = "ichi.gradRecords";

export interface GradBackup {
  kind: typeof BACKUP_KIND;
  version: 2;
  exportedAt: string;
  state: GradState;
}

export function serializeGradState(state: GradState): string {
  const payload: GradBackup = {
    kind: BACKUP_KIND,
    version: 2,
    exportedAt: new Date().toISOString(),
    state,
  };
  return JSON.stringify(payload, null, 2);
}

// 貼り付けテキストから GradState を取り出す。壊れていれば null（呼び出し側で「形式が違う」表示）。
export function parseGradBackup(text: string): GradState | null {
  try {
    const parsed = JSON.parse(text.trim());
    const st = parsed?.kind === BACKUP_KIND ? parsed.state : parsed; // 素の GradState も受ける
    if (!st || typeof st !== "object") return null;
    if (!Array.isArray(st.records)) return null;
    return {
      version: 2,
      records: st.records,
      baseline: st.baseline && typeof st.baseline === "object" ? st.baseline : {},
      courseId: st.courseId ?? null,
      zoneBaselines: st.zoneBaselines && typeof st.zoneBaselines === "object" ? st.zoneBaselines : {},
      ui: sanitizeUi(st.ui),
    };
  } catch {
    return null;
  }
}

// アカウント削除時に端末ローカルの成績記録を消す（本人以外がこの端末を使う場合のプライバシー）。
export async function clearGradState(uid: string | null): Promise<void> {
  try {
    await AsyncStorage.removeItem(storageKey(uid));
    await AsyncStorage.removeItem(privateAcademicKey(uid));
  } catch {
    // 消せなくても致命的ではない
  }
}

// ── プロフィールの非公開学業情報（GPA・単位・履修数） ────────────
// 以前は users/{uid}.academic にサーバー平文で保存していた。§6-2 の方針どおり端末に移す。
// （学部・入学年度は成績ではないのでサーバーのまま。userService 側）
export interface PrivateAcademic {
  gpa: string;
  earnedCredits: string;
  requiredCredits: string;
  courseCount: string;
}

export const EMPTY_PRIVATE_ACADEMIC: PrivateAcademic = {
  gpa: "", earnedCredits: "", requiredCredits: "", courseCount: "",
};

function privateAcademicKey(uid: string | null) {
  return `ichi:privateAcademic:${uid ?? "guest"}`;
}

export function hasPrivateAcademic(v: Partial<PrivateAcademic> | null | undefined): boolean {
  return !!v && !!(v.gpa || v.earnedCredits || v.requiredCredits || v.courseCount);
}

export async function loadPrivateAcademic(uid: string | null): Promise<PrivateAcademic | null> {
  try {
    const raw = await AsyncStorage.getItem(privateAcademicKey(uid));
    if (!raw) return null;
    const v = JSON.parse(raw);
    const str = (x: unknown) => (typeof x === "string" ? x : "");
    return { gpa: str(v.gpa), earnedCredits: str(v.earnedCredits), requiredCredits: str(v.requiredCredits), courseCount: str(v.courseCount) };
  } catch {
    return null;
  }
}

export async function savePrivateAcademic(uid: string | null, v: PrivateAcademic): Promise<void> {
  await AsyncStorage.setItem(privateAcademicKey(uid), JSON.stringify(v));
}

// ── 時間割からの候補 ────────────────────────────────────
export interface TimetableSubject {
  name: string;
  semesterKey: string; // 例 "2025-春"
  isCurrent: boolean;  // 今学期（= 履修中の既定）
}

// 学年度: 1〜3月は前年度の秋学期扱い
function currentSemesterKey(now = new Date()): { year: number; sem: "春" | "秋" } {
  const m = now.getMonth() + 1;
  const y = now.getFullYear();
  if (m <= 3) return { year: y - 1, sem: "秋" };
  return { year: y, sem: m <= 8 ? "春" : "秋" };
}

// 入学年度〜今学期までの時間割を読み、学期ごとに科目名を重複なく返す（未来学期は除外）。
// 1学期の読み込み失敗は無視して続行（候補が一部欠けるだけで画面は壊さない）。
export async function loadTimetableSubjects(uid: string, fromYear: number): Promise<TimetableSubject[]> {
  const cur = currentSemesterKey();
  const keys: { key: string; isCurrent: boolean }[] = [];
  // おかしな入学年度（1900 など）で何百学期も読みに行かないよう、最大 10 年ぶんまで
  const startYear = Math.max(Number.isFinite(fromYear) ? fromYear : cur.year, cur.year - 10);
  for (let y = startYear; y <= cur.year; y++) {
    for (const s of ["春", "秋"] as const) {
      if (y === cur.year && s === "秋" && cur.sem === "春") continue;
      keys.push({ key: `${y}-${s}`, isCurrent: y === cur.year && s === cur.sem });
    }
  }
  const docs = await Promise.all(keys.map((k) => getTimetable(uid, k.key).catch(() => null)));
  const out: TimetableSubject[] = [];
  docs.forEach((d, i) => {
    if (!d?.sessions) return;
    const seen = new Set<string>();
    d.sessions.forEach((s) => {
      const name = s.name?.trim();
      if (!name || seen.has(name)) return; // 2コマ連続などの重複を除く
      seen.add(name);
      out.push({ name, semesterKey: keys[i].key, isCurrent: keys[i].isCurrent });
    });
  });
  return out;
}
