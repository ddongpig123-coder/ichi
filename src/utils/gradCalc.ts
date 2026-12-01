// 卒業要件マジシャンの集計ロジック（純関数・クライアント計算のみ）。
// 入力: 便覧マスター(区分別最低単位) × 修得記録(科目ごとの取得/不可/履修中) × 手動入力(成績表の区分別合計)。
// 便覧 p57 のルールを反映:
//  - 基礎教育・必修外国語を除く区分で最低単位を超えた分はフリーゾーンへ算入
//  - 日本事情(留学生)は総合教育に8単位まで / 資格課程科目は8単位まで
//  - 基幹科目は自コース28以上。〜2022: 外国専門書講読4を自コース内に含む / 2023〜: 基幹英語4を別枠で含め48

import type { GradMaster } from "../data/graduationMaster";
import { classifySubject, type AllocKey, type CourseId, type ZoneId } from "../data/gradAllocationMeijiCommerce";

export type RecordStatus = "passed" | "failed" | "inProgress";

export interface GradRecord {
  id: string;
  name: string;
  units: number;
  zone: ZoneId;              // 登録時に配当表で判定 or 利用者が選択（商学部以外は各学部の区分 id を文字列で入れる）
  status: RecordStatus;
  source: "timetable" | "manual";
  semesterKey?: string;      // 時間割由来のとき（例 "2025-春"）
  // どの学部の記録か（2026-11-30〜 商学部以外にも記録を広げた）。無い = 商学部（従来の記録）。
  // 商学部以外は zoneCtxKey（学部/学科/在籍区分）を入れ、その学部の区分にだけ数える
  ctx?: string;
  ownCourseManual?: boolean; // 自コース扱いを利用者が指定（2023〜の商学専門演習3・4年＝担当教員が自コース所属 / 配当表に無い基幹科目）
  createdAt: number;
}

// 超過分がフリーゾーンへ流れる区分（便覧 p57 注意事項(3)）
const OVERFLOW_ZONES: ZoneId[] = ["sogo", "hoken", "kihon", "kikan"];
const RYUGAKUSEI_CAP = 8;
const SHIKAKU_CAP = 8;
const OWN_COURSE_MIN = 28;
const EIGO_MIN = 4; // 〜2022: 外国専門書講読 / 2023〜: 基幹英語
export const GRAD_SUB_MINS = { ownCourse: OWN_COURSE_MIN, eigo: EIGO_MIN, sogoSub: 4 };

// メディア授業（オンライン）科目は卒業要件に60単位まで算入できる（便覧 共通ルール）。
export const MEDIA_CAP = 60;

// メディア授業かどうかは「科目名に付く〔M〕マーカー」で判定する。
// 配当表(AllocEntry)に科目単位のフラグを持たせないのは、〔M〕が科目そのものではなく
// 開講クラスに付く印だからで（同じ科目に対面クラスとメディアクラスが併設されることがある。
// 例: 農学部配当表の「メディア授業科目併設」）、商学部の配当表にも〔M〕は載っていない。
// 一方シラバスから取り込んだ講義データは科目名に〔M〕を含み（例「教養演習ⅠＡ〔M〕」）、
// 時間割→修得記録では名前がそのまま残るので、利用者が実際に取ったクラスの印で数えられる。
// NFKC で全角［Ｍ］も半角 [M] に寄せてから見る（normalizeSubjectName と同じ扱い）。
const MEDIA_MARK = /[〔[]\s*M\s*[〕\]]/i;

export function isMediaSubject(name: string): boolean {
  return MEDIA_MARK.test(name.normalize("NFKC"));
}

export interface ZoneCalc {
  raw: number;       // 区分に入った単位（手動入力＋記録）
  counted: number;   // 区分として算入（最低単位で頭打ち。フリーゾーンは超過分込み）
  overflow: number;  // フリーゾーンへ流れた分
  min: number;
  met: boolean;          // 最低単位 かつ 判定できる内訳要件を満たす
  subShort: boolean;     // 内訳要件（総合教育3分野各4 / 自コース28・外国専門書講読4）が不足
  subUnverified: boolean; // 内訳を判定できない（手動入力の合計が混ざる・コース未選択）
}

export interface GradCalc {
  zones: Record<string, ZoneCalc>;
  total: number;
  ownCourse: number | null;     // 自コース基幹単位（コース未選択なら null）
  eigo: number;                 // 〜2022: 外国専門書講読 / 2023〜: 基幹英語
  sogoSubs: Record<"bunka" | "chiiki" | "ningen", number>;
  media: number;                // メディア授業（科目名に〔M〕）の単位合計。MEDIA_CAP(60)が上限
}

function allocKeyOf(master: GradMaster): AllocKey {
  return master.key === "from2023" ? "from2023" : "pre2023";
}

export function isOwnCourse(r: GradRecord, courseId: CourseId | null, allocKey: AllocKey): boolean {
  if (r.zone !== "kikan" || !courseId) return false;
  const c = classifySubject(r.name, courseId, allocKey);
  if (c && c.zone === "kikan" && c.entry.courses) return c.ownCourse === true;
  return r.ownCourseManual === true;
}

// 自コース扱いを利用者が切り替えられる記録か
export function canToggleOwnCourse(r: GradRecord, allocKey: AllocKey): boolean {
  if (r.zone !== "kikan") return false;
  const c = classifySubject(r.name, null, allocKey);
  if (!c || c.zone !== "kikan") return true; // 配当表に無い基幹科目
  return allocKey === "from2023" && c.entry.name === "商学専門演習";
}

// includeInProgress: true で「履修中が全部取れたら」の見込みを出す
export function calcGrad(
  master: GradMaster,
  baseline: Record<string, number>,
  records: GradRecord[],
  courseId: CourseId | null,
  includeInProgress: boolean,
): GradCalc {
  const raw: Record<string, number> = {};
  master.zones.forEach((z) => { raw[z.id] = baseline[z.id] ?? 0; });

  let ryugakusei = 0;
  let shikaku = 0;
  let ownCourse = 0;
  let eigo = 0;
  let media = 0;
  const allocKey = allocKeyOf(master);
  const sogoSubs = { bunka: 0, chiiki: 0, ningen: 0 };

  records.forEach((r) => {
    if (r.status === "failed") return;
    if (r.status === "inProgress" && !includeInProgress) return;
    let u = r.units;
    const c = classifySubject(r.name, courseId, allocKey);
    if (c?.entry.sub === "ryugakusei") {
      u = Math.max(0, Math.min(u, RYUGAKUSEI_CAP - ryugakusei));
      ryugakusei += u;
    }
    if (c?.entry.capGroup === "shikaku") {
      u = Math.max(0, Math.min(u, SHIKAKU_CAP - shikaku));
      shikaku += u;
    }
    raw[r.zone] = (raw[r.zone] ?? 0) + u;
    // 留学生・資格の上限で削った後の単位で数える（区分の最低単位を超えた分は
    // フリーゾーンへ回って卒業要件には残るので、ここでは頭打ちしない）。
    if (isMediaSubject(r.name)) media += u;
    if (isOwnCourse(r, courseId, allocKey)) ownCourse += u;
    if (c?.entry.kikanEigo && r.zone === "kikan") eigo += u;
    const sub = c?.entry.sub;
    if (sub === "bunka" || sub === "chiiki" || sub === "ningen") sogoSubs[sub] += u;
  });

  const zones: Record<string, ZoneCalc> = {};
  let overflowSum = 0;
  master.zones.forEach((z) => {
    if (z.id === "freezone") return;
    const r = raw[z.id] ?? 0;
    const counted = Math.min(r, z.minUnits);
    const overflow = OVERFLOW_ZONES.includes(z.id as ZoneId) ? Math.max(0, r - z.minUnits) : 0;
    overflowSum += overflow;
    zones[z.id] = { raw: r, counted, overflow, min: z.minUnits, met: r >= z.minUnits, subShort: false, subUnverified: false };
  });

  // 内訳要件。手動入力(baseline)の合計は内訳が分からないため、混ざる区分は「要確認」に留める。
  const sogoZ = zones.sogo;
  if (sogoZ) {
    const short = (["bunka", "chiiki", "ningen"] as const).some((k) => sogoSubs[k] < GRAD_SUB_MINS.sogoSub);
    if (short) {
      if ((baseline.sogo ?? 0) > 0) sogoZ.subUnverified = true;
      else sogoZ.subShort = true;
    }
  }
  const kikanZ = zones.kikan;
  if (kikanZ) {
    if (!courseId) kikanZ.subUnverified = true;
    else if (ownCourse < GRAD_SUB_MINS.ownCourse || eigo < GRAD_SUB_MINS.eigo) {
      if ((baseline.kikan ?? 0) > 0) kikanZ.subUnverified = true;
      else kikanZ.subShort = true;
    }
  }
  Object.values(zones).forEach((z) => { if (z.subShort) z.met = false; });
  const fz = master.zones.find((z) => z.id === "freezone");
  if (fz) {
    const r = (raw.freezone ?? 0) + overflowSum;
    zones.freezone = { raw: r, counted: r, overflow: 0, min: fz.minUnits, met: r >= fz.minUnits, subShort: false, subUnverified: false };
  }
  const total = Object.values(zones).reduce((s, z) => s + z.counted, 0);
  return { zones, total, ownCourse: courseId ? ownCourse : null, eigo, sogoSubs, media };
}


// ---- 区分(領域)のみの軽量集計（配当表の無い学部用。商学部以外の9学部）----
// 入力: 便覧の区分別最低単位 × 成績表の区分別合計(手動 ＋/−)。科目記録・内訳要件は扱わない。
// freezone(自由選択)以外の超過分は freezone に算入（便覧共通ルールの近似）。
import { isFreeZone, type ResolvedMaster } from "../data/facultyMasters";

export interface ZonesOnlyResult {
  zones: Record<string, { acq: number; counted: number; overflow: number; min: number; met: boolean }>;
  total: number;
  // 自由選択(freezone)区分があるか。無い学部では超過分の行き先が無く、合計にも入らない。
  // 「超過分 → フリーゾーン」と出したまま合計が増えないと嘘になるので、表示側で文言を変える。
  hasFreeZone: boolean;
}

export function calcZonesOnly(master: ResolvedMaster, baseline: Record<string, number>): ZonesOnlyResult {
  const zones: ZonesOnlyResult["zones"] = {};
  let overflowSum = 0;
  master.zones.forEach((z) => {
    if (isFreeZone(z)) return;
    const acq = Math.max(0, baseline[z.id] ?? 0);
    const counted = Math.min(acq, z.minUnits);
    const overflow = Math.max(0, acq - z.minUnits);
    overflowSum += overflow;
    zones[z.id] = { acq, counted, overflow, min: z.minUnits, met: acq >= z.minUnits };
  });
  const free = master.zones.find((z) => isFreeZone(z));
  if (free) {
    const acq = Math.max(0, baseline[free.id] ?? 0) + overflowSum;
    zones[free.id] = { acq, counted: acq, overflow: 0, min: free.minUnits, met: acq >= free.minUnits };
  }
  const total = Object.values(zones).reduce((s, z) => s + z.counted, 0);
  return { zones, total, hasFreeZone: free != null };
}


// 記録を1件変えたときの「どこに何単位入ったか」メッセージ用の差分
export interface ZoneDelta { zoneId: string; before: number; after: number; min: number }
export function diffZones(a: GradCalc, b: GradCalc): ZoneDelta[] {
  return Object.keys(b.zones)
    .filter((id) => (a.zones[id]?.counted ?? 0) !== b.zones[id].counted)
    .map((id) => ({ zoneId: id, before: a.zones[id]?.counted ?? 0, after: b.zones[id].counted, min: b.zones[id].min }));
}
