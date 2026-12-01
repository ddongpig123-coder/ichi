import type { AllocCourse } from "./allocationInterdisciplinaryMath";
import { INTERDISCIPLINARY_MATH_ALLOCATION } from "./allocationInterdisciplinaryMath";
import { MANAGEMENT_ALLOCATION } from "./allocationManagement";
import { AGRICULTURE_ALLOCATION } from "./allocationAgriculture";
import { LAW_ALLOCATION } from "./allocationLaw";
import { POLITICALECONOMICS_ALLOCATION } from "./allocationPoliticalEconomics";
import { GLOBAL_JAPANESE_ALLOCATION } from "./allocationGlobalJapanese";
import { LITERATURE_ALLOCATION } from "./allocationLiterature";
import { INFO_COMMUNICATION_ALLOCATION } from "./allocationInfoCommunication";

// ============================================================
// 学部 → 科目配当表（便覧）の引き当て。卒業要件画面（CAN・取得記録）と
// 時間割メーカー v2（必修の自動提案）が同じ表を見るように、ここ 1 か所にまとめる。
//
// 表の持ち方は学部ごとに違う:
//   - 学科ごとに別の表      … 総合数理・農・政治経済・文（deptId が要る）
//   - 在籍区分ごとに別の表  … 国際日本（留学生 / 一般）
//   - 1 枚 + gakka で絞る    … 法（コース）・経営（学科）
//   - 1 枚                  … 情報コミュニケーション
//   - 無い                  … 商（別エンジン graduationMaster）・理工（便覧が学内限定）
// ============================================================

const BY_DEPT: Record<string, Record<string, AllocCourse[]>> = {
  "interdisciplinary-math": INTERDISCIPLINARY_MATH_ALLOCATION,
  agriculture: AGRICULTURE_ALLOCATION,
  politicaleconomics: POLITICALECONOMICS_ALLOCATION,
  literature: LITERATURE_ALLOCATION,
};

/** 学科を選ばないと配当表が決まらない学部か */
export function allocationNeedsDept(facultyId: string | null | undefined): boolean {
  return !!facultyId && facultyId in BY_DEPT;
}

/** 学部（+ 学科・在籍区分）の科目配当表。未整備の学部・学科未選択は null */
export function allocationCoursesFor(
  facultyId: string | null | undefined,
  deptId: string | null,
  isRyugakusei: boolean
): AllocCourse[] | null {
  if (!facultyId) return null;
  if (facultyId in BY_DEPT) return deptId ? BY_DEPT[facultyId][deptId] ?? null : null;
  if (facultyId === "global-japanese") {
    return GLOBAL_JAPANESE_ALLOCATION[isRyugakusei ? "ryugakusei" : "domestic"] ?? null;
  }
  if (facultyId === "law") return LAW_ALLOCATION;
  if (facultyId === "management") return MANAGEMENT_ALLOCATION;
  if (facultyId === "info-communication") return INFO_COMMUNICATION_ALLOCATION;
  return null;
}

/** 1 枚の表を gakka（法=コース / 経営=学科）で絞る学部なら、その値。それ以外は null */
export function allocationGakkaFilter(
  facultyId: string | null | undefined,
  deptId: string | null
): string | null {
  return facultyId === "management" || facultyId === "law" ? deptId : null;
}
