import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Keyboard,
  Modal,
  Pressable,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../src/contexts/AuthContext";
import { useTheme } from "../src/contexts/ThemeContext";
import { useI18n } from "../src/contexts/I18nContext";
import type { TranslationKey } from "../src/i18n/translations";
import {
  departmentById,
  departmentName,
  departmentsForSchool,
  hasDepartmentData,
  matchDepartment,
  orderDepartments,
} from "../src/data/departments";
import { bandForAdmissionYear, facultyById, facultyFromDept } from "../src/data/facultyMasters";
import { allocationCoursesFor, allocationGakkaFilter } from "../src/data/allocationIndex";
import { normalizeSubjectName } from "../src/data/gradAllocationMeijiCommerce";
import { resolveCourseDataYear, searchCoursesAcrossYears } from "../src/services/courseYearService";
import { getTimetable, saveTimetableSessions } from "../src/services/timetableService";
import { getUserProfile } from "../src/services/userService";
import { loadGradState } from "../src/services/gradRecordService";
import { clearWizardDraft, loadWizardDraft, saveWizardDraft } from "../src/services/wizardDraftService";
import type { Course, Semester } from "../src/types/course";
import { getCurrentAcademicYear, gradeFromAdmissionYear } from "../src/data/semesterTimetables";
import { DAYS, otherSessions, placedSessions, type ClassSession, type Period } from "../src/types/timetable";
import type { Theme } from "../src/theme/themes";
import {
  groupCourseUnits,
  courseUnitKey,
  generateForTarget,
  sortWizardResults,
  WIZARD_RESULT_LIMIT,
  type CourseUnit,
  type TargetOutcome,
  type WizardResult,
  type WizardSort,
} from "../src/utils/timetableWizard";
import { isSectionOfSubject, matchCoursesToSubject, requiredSubjectsFor, type RequiredSubject } from "../src/utils/requiredSubjects";
import { scoreSlots } from "../src/utils/timetableScore";
import { isMediaSubject } from "../src/utils/gradCalc";
import ScreenHeader from "../src/components/common/ScreenHeader";
import SchoolPrompt from "../src/components/common/SchoolPrompt";
import ScoreBadge from "../src/components/timetable/ScoreBadge";
import { maybeAskForReview } from "../src/services/reviewPrompt";

// ============================================================
// 時間割メーカー v2（docs/TIMETABLE-MAKER-V2.md）— 質問に答えると時間割の候補が出る 4 段階:
//   ① 目標単位（+ 学部・学年）
//   ② 必ず入れる授業 … 便覧の必修（学年に合うもの）を今学期の開講クラスに結び付けて提案 + 検索で追加
//   ③ 他に受けたい授業（任意）
//   ④ 結果 … スコア・バッジ・並べ替え →「これにする」→ 空きコマだけ追加 / 置き換え
// 組み合わせを作るロジック（src/utils/timetableWizard.ts）は v1 と同じ純関数。
// firestore.rules / types の変更なし（courses を読み timetables に書くだけ）→ OTA。
// 途中経過は端末に保存する（wizardDraftService）。
// ============================================================

const STEP_COUNT = 4;
const TARGET_CHOICES = [16, 18, 20, 22, 24];
const TARGET_MIN = 2;
const TARGET_MAX = 40;
// 必修の開講クラス探しは 1 科目 = 検索 1 回。画面を開くたびに読みすぎないよう上限を置く
const MAX_AUTO_SUBJECTS = 30;
const MAX_FALLBACK_SEARCHES = 12;
const SECTIONS_SHOWN = 6;

const STEP_TITLE: Record<number, TranslationKey> = {
  1: "wizard.step1Title",
  2: "wizard.step2Title",
  3: "wizard.step3Title",
  4: "wizard.step4Title",
};
const SORTS: { key: WizardSort; label: TranslationKey }[] = [
  { key: "days", label: "wizard.sortDays" },
  { key: "gaps", label: "wizard.sortGaps" },
  { key: "firstPeriod", label: "wizard.sortFirst" },
  { key: "credits", label: "wizard.sortCredits" },
];

// 講義名から決定的に色を選ぶ（course-search と同じ方針で見た目を揃える）。
function colorFor(name: string, palette: string[]): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) % 100000;
  return palette[hash % palette.length];
}

// 組み合わせ（選ばれたユニット群）を ClassSession[] に展開する。週複数コマは各コマを1セッションに。
function resultToSessions(result: WizardResult, palette: string[]): ClassSession[] {
  const sessions: ClassSession[] = [];
  const stamp = Date.now();
  for (const u of result.units) {
    const color = colorFor(u.name, palette);
    for (const c of u.courses) {
      sessions.push({
        id: `${stamp}-${c.id}`,
        day: c.day,
        period: c.period,
        name: u.name,
        teacher: u.teacher,
        room: "",
        ...(c.campus ? { campus: c.campus } : {}),
        color,
      });
    }
  }
  return sessions;
}

const DAY_ORDER: Record<string, number> = Object.fromEntries(DAYS.map((d, i) => [d, i]));
// 「月3・月4」— 曜日・時限の順に並べる（データの並びに左右されない）
const slotText = (u: CourseUnit) =>
  [...u.slots]
    .sort((a, b) => DAY_ORDER[a.day] - DAY_ORDER[b.day] || a.period - b.period)
    .map((s) => `${s.day}${s.period}`)
    .join("・");
// 見た目が同じ講義（名前・教員・曜限）を 1 つとして扱うための印。
// シラバスには同じ授業が学科ごとに別の科目ナンバーで載っていることがあり、そのままだと同じ行が並ぶ
const unitSig = (u: CourseUnit) => `${u.name}@@${u.teacher}@@${slotText(u)}`;

interface SearchRow {
  sig: string;
  unit: CourseUnit | null; // null = 曜日・時限の無い講義（追加できない）
  course: Course; // 表示用（名前・教員・単位）
}

interface SubjectHit {
  state: "done" | "error";
  courses: Course[];
}

export default function TimetableWizardScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, schoolDomain: mySchool, schoolReady } = useAuth();
  const { theme } = useTheme();
  const { t, language } = useI18n();
  const styles = useMemo(() => makeStyles(theme), [theme]);

  const params = useLocalSearchParams<{ year?: string; semester?: string }>();
  const year = Number(params.year) || getCurrentAcademicYear();
  const semester: Semester = params.semester === "秋" ? "秋" : "春";
  const semesterKey = `${year}-${semester}`;
  const semesterLabel = `${year} ${semester === "春" ? t("timetable.springSemester") : t("timetable.fallSemester")}`;

  // 講義データは学校別スコープ。course-search と同じく AuthContext の実校ドメインを使う。
  const noSchool = schoolReady && !mySchool;
  const schoolDomain = mySchool ?? "";
  const deptReady = hasDepartmentData(schoolDomain);
  const allDepartments = useMemo(() => departmentsForSchool(schoolDomain), [schoolDomain]);
  // 便覧（卒業要件・配当表）を持っている学部か。学部名だけで引くと、他校の同名学部（商学部など）に
  // 明治の表が当たってしまうので、学校も合わせる
  const facultyOf = useMemo(
    () => (nameJa: string | null | undefined) => {
      const f = facultyFromDept(nameJa ?? null);
      return f && f.schoolDomain === schoolDomain ? f : null;
    },
    [schoolDomain]
  );
  // ① の学部チップ: 便覧のある学部だけ（共通外国語などの「科目のまとまり」は自分の学部にならない）。
  // 便覧がまだ 1 つも無い学校では、全部出す
  const homeDeptChoices = useMemo(() => {
    const withFaculty = allDepartments.filter((d) => facultyOf(d.nameJa));
    return new Set((withFaculty.length > 0 ? withFaculty : allDepartments).map((d) => d.id));
  }, [allDepartments, facultyOf]);

  // ── 入力（4 段階ぶん）
  const [step, setStep] = useState(1);
  const [target, setTarget] = useState(20);
  const [grade, setGrade] = useState(1);
  const [deptId, setDeptId] = useState<string | null>(null); // 自分の学部（講義データの学部 id）
  // 新年度のシラバスが入るまでは前年度の講義データで代用する（courseYearService）。代用中だけ上に案内を出す
  const [dataYear, setDataYear] = useState(year);
  useEffect(() => {
    setDataYear(year);
    if (!schoolDomain || !deptId) return;
    let alive = true;
    resolveCourseDataYear({ schoolDomain, deptId, year, semester }).then((y) => {
      if (alive) setDataYear(y);
    });
    return () => {
      alive = false;
    };
  }, [schoolDomain, deptId, year, semester]);
  const [gakkaId, setGakkaId] = useState<string | null>(null); // 配当表の学科・コース
  const [candidates, setCandidates] = useState<Course[]>([]);
  const [requiredKeys, setRequiredKeys] = useState<Set<string>>(new Set());

  // ── プロフィール・卒業要件の設定・前回の途中経過を読む
  const [ready, setReady] = useState(false);
  const [restored, setRestored] = useState(false);
  const [admissionYear, setAdmissionYear] = useState<number | null>(null);
  const [isRyugakusei, setIsRyugakusei] = useState(true);
  const gradUiRef = useRef<{ facultyId: string | null; deptId: string | null } | null>(null);
  const [homeDeptId, setHomeDeptId] = useState<string | null>(null); // 学部チップの先頭に置く学部（選び直しても並びは変えない）
  useEffect(() => {
    if (!user || !schoolReady) return;
    let alive = true;
    Promise.all([
      getUserProfile(user.uid).catch(() => null),
      loadGradState(user.uid),
      loadWizardDraft(user.uid, semesterKey),
    ]).then(([profile, grad, draft]) => {
      if (!alive) return;
      const ui = grad.ui ?? null;
      setAdmissionYear(profile?.admissionYear ?? null);
      setIsRyugakusei(ui?.isRyugakusei ?? true);
      gradUiRef.current = ui ? { facultyId: ui.facultyId, deptId: ui.deptId } : null;

      // 学部: 途中経過 > プロフィールの学部 > 卒業要件で選んだ学部
      const fromProfile = matchDepartment(schoolDomain, profile?.department ?? null);
      const gradFaculty = ui?.facultyId ? facultyById(ui.facultyId) : null;
      const fromGrad = gradFaculty ? departmentsForSchool(schoolDomain).find((d) => d.nameJa === gradFaculty.nameJa) ?? null : null;
      const hasDraft = !!draft && (draft.candidates.length > 0 || draft.step > 1);
      const initialDept = (hasDraft ? draft!.deptId : null) ?? fromProfile?.id ?? fromGrad?.id ?? null;
      const resolvedDept = departmentById(schoolDomain, initialDept)?.id ?? null;
      setDeptId(resolvedDept);
      setHomeDeptId(resolvedDept);

      if (hasDraft && draft) {
        setTarget(draft.target);
        setGrade(draft.grade);
        setGakkaId(draft.gakkaId);
        setCandidates(draft.candidates);
        setRequiredKeys(new Set(draft.requiredKeys));
        setStep(Math.min(draft.step, 3)); // 結果は開き直したら作り直す
        setRestored(true);
      } else {
        if (ui?.grade) setGrade(ui.grade);
        else if (profile?.admissionYear != null) setGrade(gradeFromAdmissionYear(profile.admissionYear));
        if (gradFaculty && fromGrad && initialDept === fromGrad.id) setGakkaId(ui?.deptId ?? null);
      }
      setReady(true);
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, schoolReady, semesterKey]);

  // ── 学部 → 便覧（配当表）
  const myDept = departmentById(schoolDomain, deptId);
  const faculty = useMemo(() => facultyOf(myDept?.nameJa), [myDept, facultyOf]);
  const band = useMemo(() => (faculty ? bandForAdmissionYear(faculty, admissionYear) : null), [faculty, admissionYear]);
  const gakkaList = useMemo(() => band?.byDepartment ?? faculty?.canDepartments ?? [], [band, faculty]);
  const alloc = useMemo(
    () => allocationCoursesFor(faculty?.id, gakkaId, isRyugakusei),
    [faculty, gakkaId, isRyugakusei]
  );
  const subjects: RequiredSubject[] = useMemo(
    () => requiredSubjectsFor(alloc, grade, allocationGakkaFilter(faculty?.id, gakkaId)),
    [alloc, grade, faculty, gakkaId]
  );
  const mediaKeys = useMemo(
    () => new Set((alloc ?? []).filter((c) => c.media).map((c) => normalizeSubjectName(c.name))),
    [alloc]
  );
  // 学部間共通（外国語など）の学部 id。自学部で見つからない必修はここも探す
  const commonDeptIds = useMemo(
    () => allDepartments.filter((d) => facultyOf(d.nameJa) === null).map((d) => d.id),
    [allDepartments, facultyOf]
  );

  function chooseDept(id: string) {
    if (id === deptId) return;
    setDeptId(id);
    // 学科・コースは学部ごと。卒業要件で同じ学部を選んであればその学科を引き継ぐ
    const f = facultyOf(departmentById(schoolDomain, id)?.nameJa);
    setGakkaId(f && gradUiRef.current?.facultyId === f.id ? gradUiRef.current.deptId : null);
  }

  // ── 候補（ユニット = 同じ講義の複数コマをまとめたもの）
  const units = useMemo(() => groupCourseUnits(candidates), [candidates]);
  const requiredUnits = useMemo(() => units.filter((u) => requiredKeys.has(u.key)), [units, requiredKeys]);
  const optionalUnits = useMemo(() => units.filter((u) => !requiredKeys.has(u.key)), [units, requiredKeys]);
  const requiredCredits = requiredUnits.reduce((sum, u) => sum + u.credits, 0);
  // 必須どうしが同じコマに重なっていないか（重なっていたら組めない）
  const requiredClash = useMemo(() => {
    const seen = new Map<string, string>();
    for (const u of requiredUnits) {
      for (const s of u.slots) {
        const k = `${s.day}${s.period}`;
        const other = seen.get(k);
        if (other && other !== u.name) return `${other}／${u.name}（${k}）`;
        seen.set(k, u.name);
      }
    }
    return null;
  }, [requiredUnits]);

  function addCourses(courses: Course[], required: boolean) {
    if (courses.length === 0) return;
    setCandidates((prev) => {
      const ids = new Set(prev.map((c) => c.id));
      return [...prev, ...courses.filter((c) => !ids.has(c.id))];
    });
    if (required) {
      setRequiredKeys((prev) => {
        const next = new Set(prev);
        for (const c of courses) next.add(courseUnitKey(c));
        return next;
      });
    }
  }
  function removeUnitKeys(keys: string[]) {
    if (keys.length === 0) return;
    const drop = new Set(keys);
    // キーで消す。同じ講義の同じ曜限が 2 件ある（別キャンパス開講など）と id では取りこぼす
    setCandidates((prev) => prev.filter((c) => !drop.has(courseUnitKey(c))));
    setRequiredKeys((prev) => {
      const next = new Set(prev);
      for (const k of keys) next.delete(k);
      return next;
    });
  }
  function toggleRequired(u: CourseUnit) {
    setRequiredKeys((prev) => {
      const next = new Set(prev);
      if (next.has(u.key)) next.delete(u.key);
      else next.add(u.key);
      return next;
    });
  }

  // ── ② 便覧の必修 → 今学期の開講クラス
  const hitsScope = `${schoolDomain}|${deptId}|${year}|${semester}`;
  const [hits, setHits] = useState<Record<string, SubjectHit>>({});
  const hitsRef = useRef(hits);
  hitsRef.current = hits;
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  useEffect(() => {
    // ② 以降で探す: 途中経過から ③ に戻ってきたときも、結果カードの「必修 ○/○」に要るので
    if (step < 2 || !deptId || subjects.length === 0) return;
    const todo = subjects.slice(0, MAX_AUTO_SUBJECTS).filter((s) => !hitsRef.current[`${hitsScope}|${s.key}`]);
    if (todo.length === 0) return;
    let alive = true;
    (async () => {
      let fallbackLeft = MAX_FALLBACK_SEARCHES;
      for (let i = 0; i < todo.length && alive; i += 3) {
        const chunk = todo.slice(i, i + 3);
        const got = await Promise.all(
          chunk.map(async (s) => {
            try {
              const search = (dept: string) => searchCoursesAcrossYears({ schoolDomain, deptId: dept, keyword: s.name, year, semester });
              let courses = matchCoursesToSubject(s.key, await search(deptId));
              // 自学部に無ければ、学部間共通（外国語など）も探す
              for (const common of commonDeptIds) {
                if (courses.length > 0 || fallbackLeft <= 0 || common === deptId) break;
                fallbackLeft--;
                courses = matchCoursesToSubject(s.key, await search(common));
              }
              return [s.key, { state: "done", courses } as SubjectHit] as const;
            } catch (e) {
              console.warn("wizard required lookup failed:", e);
              return [s.key, { state: "error", courses: [] } as SubjectHit] as const;
            }
          })
        );
        if (!alive) return;
        setHits((prev) => {
          const next = { ...prev };
          for (const [k, hit] of got) next[`${hitsScope}|${k}`] = hit;
          return next;
        });
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step >= 2, hitsScope, subjects]);

  const subjectRows = useMemo(
    () =>
      subjects.slice(0, MAX_AUTO_SUBJECTS).map((s) => {
        const hit = hits[`${hitsScope}|${s.key}`];
        return { subject: s, hit, sections: hit ? groupCourseUnits(hit.courses) : [] };
      }),
    [subjects, hits, hitsScope]
  );
  const offered = subjectRows.filter((r) => r.sections.length > 0);
  const notOffered = subjectRows.filter((r) => r.hit && r.sections.length === 0);
  const lookingUp = subjectRows.some((r) => !r.hit);

  function pickSection(row: (typeof subjectRows)[number], section: CourseUnit) {
    const others = row.sections.map((x) => x.key);
    if (requiredKeys.has(section.key)) {
      removeUnitKeys([section.key]); // もう一度押したら外す
      return;
    }
    // 同じ科目の別クラスが入っていたら入れ替える（必修は 1 クラスだけ）
    removeUnitKeys(others.filter((k) => k !== section.key));
    addCourses(section.courses, true);
  }

  // ── 検索（② は「必ず入れる」、③ は「候補に追加」）
  const [searchDeptId, setSearchDeptId] = useState<string | null>(null);
  const activeSearchDept = searchDeptId ?? deptId;
  const [keyword, setKeyword] = useState("");
  const [results, setResults] = useState<Course[]>([]);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const searchSeq = useRef(0);
  // 検索結果は「講義」単位で出す: 週 2 コマの授業は 1 行（月3・月4）、同じ見た目の重複は 1 行にまとめる
  const searchRows = useMemo(() => {
    const seen = new Set<string>();
    const rows: SearchRow[] = [];
    for (const u of groupCourseUnits(results)) {
      const sig = unitSig(u);
      if (seen.has(sig)) continue;
      seen.add(sig);
      rows.push({ sig, unit: u, course: u.courses[0] });
    }
    for (const c of results) {
      if (c.day !== null && c.period !== null) continue;
      const sig = `${c.name}@@${c.teacher}@@`;
      if (seen.has(sig)) continue;
      seen.add(sig);
      rows.push({ sig, unit: null, course: c });
    }
    return rows;
  }, [results]);
  const candidateSigs = useMemo(() => new Set(units.map(unitSig)), [units]);
  const requiredSigs = useMemo(() => new Set(requiredUnits.map(unitSig)), [requiredUnits]);

  function addFromSearch(row: SearchRow, asRequired: boolean) {
    if (!row.unit) return;
    // 同じ授業がもう候補にあれば増やさない（②では「必ず入れる」に切り替えるだけ）
    const existing = units.find((u) => unitSig(u) === row.sig);
    if (existing) {
      if (asRequired) setRequiredKeys((prev) => new Set(prev).add(existing.key));
      return;
    }
    addCourses(row.unit.courses, asRequired);
  }

  async function handleSearch() {
    if (!activeSearchDept) {
      setNotice(t("courseSearch.selectDepartmentFirst"));
      return;
    }
    if (!keyword.trim()) return;
    Keyboard.dismiss();
    setNotice(null);
    setSearching(true);
    setSearched(true);
    const seq = ++searchSeq.current;
    try {
      const found = await searchCoursesAcrossYears({ schoolDomain, deptId: activeSearchDept, keyword, year, semester });
      if (seq !== searchSeq.current) return;
      setResults(found);
    } catch (e) {
      if (seq !== searchSeq.current) return;
      console.warn("wizard search failed:", e);
      setResults([]);
      setNotice(t("common.error"));
    } finally {
      if (seq === searchSeq.current) setSearching(false);
    }
  }
  function resetSearch() {
    searchSeq.current++;
    setKeyword("");
    setResults([]);
    setSearched(false);
    setSearching(false);
    setNotice(null);
  }

  // ── ④ 結果
  const [outcome, setOutcome] = useState<TargetOutcome | null>(null);
  const [generating, setGenerating] = useState(false);
  const [sort, setSort] = useState<WizardSort>("days");
  function generate() {
    setOutcome(null);
    setGenerating(true);
    // 同期計算だが UI をブロックしないよう次フレームで実行。
    setTimeout(() => {
      setOutcome(generateForTarget(units, [...requiredKeys], target));
      setGenerating(false);
    }, 0);
  }
  const shownResults = useMemo(
    () => (outcome ? sortWizardResults(outcome.results, sort).slice(0, WIZARD_RESULT_LIMIT) : []),
    [outcome, sort]
  );
  const offeredKeys = useMemo(() => offered.map((r) => r.subject.key), [offered]);

  function goTo(next: number) {
    Keyboard.dismiss();
    resetSearch();
    setStep(next);
    if (next === 4) generate();
  }
  function handleBack() {
    if (step > 1) goTo(step - 1);
    else if (router.canGoBack()) router.back();
    else router.replace("/(tabs)");
  }

  // ── 途中経過を端末に残す（読み込みが終わってから。何も入れていない最初の画面では保存しない）
  useEffect(() => {
    if (!user || !ready) return;
    if (candidates.length === 0 && step === 1) return;
    saveWizardDraft(user.uid, semesterKey, {
      step: Math.min(step, 3),
      target,
      grade,
      deptId,
      gakkaId,
      candidates,
      requiredKeys: [...requiredKeys],
    });
  }, [user, ready, semesterKey, step, target, grade, deptId, gakkaId, candidates, requiredKeys]);

  function restart() {
    if (user) clearWizardDraft(user.uid, semesterKey);
    setCandidates([]);
    setRequiredKeys(new Set());
    setTarget(20);
    setOutcome(null);
    setRestored(false);
    resetSearch();
    setStep(1);
  }

  // ── 保存（空きコマだけ追加 / 置き換え — スクショ読み込みと同じ 2 択）
  const [applyTarget, setApplyTarget] = useState<WizardResult | null>(null);
  const [existing, setExisting] = useState<{ sessions: ClassSession[]; docExists: boolean } | null>(null);
  const [mode, setMode] = useState<"fill" | "replace">("replace");
  const [saving, setSaving] = useState(false);
  const existingPlaced = existing ? placedSessions(existing.sessions) : [];

  async function openApply(r: WizardResult) {
    if (!user) return;
    setApplyTarget(r);
    setExisting(null);
    setMode("replace");
    try {
      const doc = await getTimetable(user.uid, semesterKey);
      setExisting({ sessions: doc?.sessions ?? [], docExists: doc !== null });
    } catch (e) {
      console.warn("wizard load timetable failed:", e);
      setApplyTarget(null);
      setNotice(t("common.error"));
    }
  }
  async function handleApply() {
    if (!user || !applyTarget || !existing) return;
    setSaving(true);
    try {
      const fresh = resultToSessions(applyTarget, theme.timetableCells);
      let next: ClassSession[];
      if (existingPlaced.length > 0 && mode === "fill") {
        const taken = new Set(existingPlaced.map((s) => `${s.day}-${s.period}`));
        next = [...existing.sessions, ...fresh.filter((s) => !taken.has(`${s.day}-${s.period}`))];
      } else {
        // 置き換えるのは表の授業だけ。曜日・時限の無い「その他」の授業（オンデマンド等）は
        // メーカーでは組めないので、黙って消さずに残す
        next = [...otherSessions(existing.sessions), ...fresh];
      }
      await saveTimetableSessions(user.uid, semesterKey, next, { initVisibility: !existing.docExists });
      clearWizardDraft(user.uid, semesterKey);
      setApplyTarget(null);
      router.replace("/(tabs)"); // ホームで新しい時間割を確認
      void maybeAskForReview(); // 時間割ができた直後（条件を満たすときだけ OS の評価ダイアログ）
    } catch (e) {
      console.warn("wizard apply failed:", e);
      setNotice(t("common.saveFailed"));
      setApplyTarget(null);
    } finally {
      setSaving(false);
    }
  }

  // 学校が未確定（読み込み中）／未選択の間は本体を出さない。hooks は全て上で呼び終えている。
  if (!schoolReady || noSchool || !ready) {
    return (
      <View style={styles.container}>
        <ScreenHeader title={t("wizard.title")} />
        {noSchool ? <SchoolPrompt /> : <ActivityIndicator style={{ marginTop: 40 }} color={theme.primary} />}
      </View>
    );
  }

  // ── 下のボタン（次へ）と、押せないときの理由
  const blocked: string | null =
    !deptReady ? t("courseSearch.schoolNotReady")
    : step === 1 && !deptId ? t("courseSearch.selectDepartmentFirst")
    : step === 2 && requiredClash ? `${t("wizard.requiredConflict")}: ${requiredClash}`
    : step === 3 && units.length === 0 ? t("wizard.needOne")
    : step === 3 && requiredClash ? `${t("wizard.requiredConflict")}: ${requiredClash}`
    : null;

  // ── 検索欄（② ③ 共通）
  const searchBox = (addLabel: string, asRequired: boolean) => (
    <View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.deptScroll} contentContainerStyle={styles.deptRow}>
        {orderDepartments(schoolDomain, myDept).map((dept) => {
          const selected = dept.id === activeSearchDept;
          return (
            <TouchableOpacity
              key={dept.id}
              style={[styles.chip, styles.chipSmall, selected && styles.chipOn]}
              onPress={() => { setSearchDeptId(dept.id); setResults([]); setSearched(false); }}
            >
              <Text style={[styles.chipText, styles.chipTextSmall, selected && styles.chipTextOn]}>{departmentName(dept, language)}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
      <View style={styles.searchBar}>
        <TextInput
          style={styles.input}
          placeholder={t("wizard.searchPlaceholder")}
          placeholderTextColor={theme.textSecondary}
          value={keyword}
          onChangeText={setKeyword}
          onSubmitEditing={handleSearch}
          returnKeyType="search"
        />
        <TouchableOpacity style={styles.searchBtn} onPress={handleSearch}>
          <Text style={styles.searchBtnText}>{t("courseSearch.search")}</Text>
        </TouchableOpacity>
      </View>
      {notice && <Text style={styles.notice}>{notice}</Text>}
      {searching ? (
        <ActivityIndicator style={{ marginVertical: 16 }} color={theme.primary} />
      ) : searchRows.length > 0 ? (
        <View style={styles.searchResults}>
          {searchRows.map((row) => {
            const c = row.course;
            const added = (asRequired ? requiredSigs : candidateSigs).has(row.sig);
            // 曜日・時限の無い講義（集中・オンデマンド）は自動配置の対象外（I-8）。ホームの「その他」欄から入れる
            const noSlot = row.unit === null;
            return (
              <View key={row.sig} style={styles.resultRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.courseName}>{c.name}</Text>
                  <Text style={styles.courseMeta}>
                    {c.teacher} · {row.unit ? slotText(row.unit) : t("courseSearch.noSlot")}
                    {c.credits !== null ? ` · ${c.credits}${t("courseSearch.credits")}` : ""}
                  </Text>
                </View>
                <TouchableOpacity
                  style={[styles.addBtn, (added || noSlot) && styles.addBtnDone]}
                  disabled={added || noSlot}
                  onPress={() => addFromSearch(row, asRequired)}
                >
                  <Text style={styles.addBtnText}>{added ? "✓" : noSlot ? "—" : addLabel}</Text>
                </TouchableOpacity>
              </View>
            );
          })}
        </View>
      ) : searched ? (
        <Text style={styles.hint}>{t("courseSearch.noResults")}</Text>
      ) : null}
    </View>
  );

  const unitRow = (u: CourseUnit) => {
    const isRequired = requiredKeys.has(u.key);
    return (
      <View key={u.key} style={styles.poolRow}>
        <TouchableOpacity
          style={[styles.starBtn, isRequired && styles.starBtnOn]}
          onPress={() => toggleRequired(u)}
          accessibilityRole="button"
          accessibilityLabel={t("wizard.requiredHint")}
        >
          <Text style={[styles.starText, isRequired && styles.starTextOn]}>★</Text>
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.courseName}>{u.name}</Text>
          <Text style={styles.courseMeta}>
            {slotText(u)}
            {u.teacher ? ` · ${u.teacher}` : ""}
            {u.credits ? ` · ${u.credits}${t("courseSearch.credits")}` : ""}
          </Text>
        </View>
        <TouchableOpacity style={styles.removeBtn} onPress={() => removeUnitKeys([u.key])} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Text style={styles.removeText}>×</Text>
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <ScreenHeader title={t("wizard.title")} onBack={handleBack} right={<Text style={styles.semesterBadge}>{semesterLabel}</Text>} />
      {dataYear !== year ? (
        <Text style={styles.yearNotice}>
          {t("courseSearch.prevYearNotice").replace("{year}", String(year)).replace("{dataYear}", String(dataYear))}
        </Text>
      ) : null}

      {/* 進み具合（点 4 つ）＋ いまの質問 */}
      <View style={styles.stepHead}>
        <View style={styles.dots}>
          {Array.from({ length: STEP_COUNT }, (_, i) => (
            <View key={i} style={[styles.dot, i + 1 <= step && styles.dotOn]} />
          ))}
        </View>
        <Text style={styles.stepTitle}>{t(STEP_TITLE[step])}</Text>
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 24 }}>
        {/* ───────────── ① 目標単位 ───────────── */}
        {step === 1 && (
          <View>
            <Text style={styles.intro}>{t("wizard.intro")}</Text>
            {restored && (
              <View style={styles.restoredBar}>
                <Text style={styles.restoredText}>{t("wizard.draftRestored")}</Text>
                <TouchableOpacity onPress={restart} accessibilityRole="button" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Text style={styles.restoredBtn}>{t("wizard.restart")}</Text>
                </TouchableOpacity>
              </View>
            )}

            <Text style={styles.sectionLabel}>{t("wizard.creditRange")}</Text>
            <View style={styles.targetRow}>
              <TouchableOpacity style={styles.stepBtn} onPress={() => setTarget((v) => Math.max(TARGET_MIN, v - 1))} accessibilityLabel="−">
                <Text style={styles.stepBtnText}>−</Text>
              </TouchableOpacity>
              <Text style={styles.targetValue}>{target}<Text style={styles.targetUnit}>{t("courseSearch.credits")}</Text></Text>
              <TouchableOpacity style={styles.stepBtn} onPress={() => setTarget((v) => Math.min(TARGET_MAX, v + 1))} accessibilityLabel="＋">
                <Text style={styles.stepBtnText}>＋</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.chipWrapCenter}>
              {TARGET_CHOICES.map((n) => (
                <TouchableOpacity key={n} style={[styles.chip, target === n && styles.chipOn]} onPress={() => setTarget(n)}>
                  <Text style={[styles.chipText, target === n && styles.chipTextOn]}>{n}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {/* 上限は便覧に書いてある学部だけ出す（一般的な値を作って出さない — MAKER-V2 §5-4） */}
            {band?.semesterCap ? (
              <Text style={styles.capNote}>{t("wizard.semesterCap").replace("{n}", String(band.semesterCap))}</Text>
            ) : null}

            <Text style={styles.sectionLabel}>{t("grad.gradeLabel")}</Text>
            <View style={styles.chipWrap}>
              {[1, 2, 3, 4].map((g) => (
                <TouchableOpacity key={g} style={[styles.chip, grade === g && styles.chipOn]} onPress={() => setGrade(g)}>
                  <Text style={[styles.chipText, grade === g && styles.chipTextOn]}>{`${g}${t("timetable.yearSuffix")}`}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.sectionLabel}>{t("courseSearch.departmentLabel")}</Text>
            {!deptReady ? (
              <Text style={styles.deptEmpty}>{t("courseSearch.schoolNotReady")}</Text>
            ) : (
              <View style={styles.chipWrap}>
                {orderDepartments(schoolDomain, departmentById(schoolDomain, homeDeptId) ?? null)
                  .filter((d) => homeDeptChoices.has(d.id))
                  .map((dept) => {
                    const selected = dept.id === deptId;
                    return (
                      <TouchableOpacity key={dept.id} style={[styles.chip, selected && styles.chipOn]} onPress={() => chooseDept(dept.id)}>
                        <Text style={[styles.chipText, selected && styles.chipTextOn]}>{departmentName(dept, language)}</Text>
                      </TouchableOpacity>
                    );
                  })}
              </View>
            )}
          </View>
        )}

        {/* ───────────── ② 必ず入れる授業 ───────────── */}
        {step === 2 && (
          <View>
            {gakkaList.length > 0 && (
              <View>
                <Text style={styles.sectionLabel}>{faculty?.deptLabel ?? t("wizard.gakkaLabel")}</Text>
                <View style={styles.chipWrap}>
                  {gakkaList.map((g) => (
                    <TouchableOpacity key={g.id} style={[styles.chip, gakkaId === g.id && styles.chipOn]} onPress={() => setGakkaId(g.id)}>
                      <Text style={[styles.chipText, gakkaId === g.id && styles.chipTextOn]}>{g.nameJa}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}

            {/* 便覧の必修（学年に合うもの）→ 今学期の開講クラス。必修の印が無い学部（商・文など）では出さない */}
            {subjects.length > 0 ? (
              <View>
                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.sectionTitle}>{t("wizard.requiredFromBinran").replace("{grade}", String(grade))}</Text>
                  {lookingUp && <ActivityIndicator size="small" color={theme.textSecondary} />}
                </View>
                {/* 選べるクラスが 1 つも無いとき（必修が全部ほかの学期）は、選び方の説明を出さない */}
                {(lookingUp || offered.length > 0) && (
                  <Text style={styles.sectionSub}>{lookingUp ? t("wizard.requiredSearching") : t("wizard.requiredFromBinranHint")}</Text>
                )}
                {offered.map((row) => {
                  const open = expanded.has(row.subject.key);
                  const picked = row.sections.find((s) => requiredKeys.has(s.key));
                  // 選んだクラスは折りたたんでも見えるように先頭へ
                  const ordered = picked ? [picked, ...row.sections.filter((s) => s.key !== picked.key)] : row.sections;
                  const shown = open ? ordered : ordered.slice(0, SECTIONS_SHOWN);
                  return (
                    <View key={row.subject.key} style={styles.subjectCard}>
                      <Text style={styles.courseName}>
                        {row.subject.name}
                        <Text style={styles.subjectUnits}>{`  ${row.subject.units}${t("courseSearch.credits")}`}</Text>
                      </Text>
                      <View style={styles.sectionChips}>
                        {shown.map((s) => {
                          const on = requiredKeys.has(s.key);
                          return (
                            <TouchableOpacity key={s.key} style={[styles.sectionChip, on && styles.sectionChipOn]} onPress={() => pickSection(row, s)}>
                              <Text style={[styles.sectionChipText, on && styles.sectionChipTextOn]} numberOfLines={1}>
                                {slotText(s)}{s.teacher ? ` ${s.teacher}` : ""}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                        {ordered.length > SECTIONS_SHOWN && (
                          <TouchableOpacity
                            style={styles.sectionChip}
                            onPress={() => setExpanded((prev) => {
                              const next = new Set(prev);
                              if (next.has(row.subject.key)) next.delete(row.subject.key);
                              else next.add(row.subject.key);
                              return next;
                            })}
                          >
                            <Text style={styles.sectionChipText}>
                              {open ? t("wizard.sectionsLess") : t("wizard.sectionsMore").replace("{n}", String(ordered.length - SECTIONS_SHOWN))}
                            </Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    </View>
                  );
                })}
                {!lookingUp && notOffered.length > 0 && (
                  <Text style={styles.notOffered}>
                    {t("wizard.requiredNotOffered").replace("{names}", notOffered.map((r) => r.subject.name).join("、"))}
                  </Text>
                )}
              </View>
            ) : gakkaList.length > 0 && !gakkaId && faculty && allocationCoursesFor(faculty.id, gakkaList[0].id, isRyugakusei) ? (
              <Text style={styles.hint}>{t("wizard.requiredNeedGakka")}</Text>
            ) : null}

            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>{t("wizard.requiredSearchTitle")}</Text>
            </View>
            {searchBox(t("wizard.requiredAdd"), true)}

            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>{t("wizard.requiredSelected").replace("{n}", String(requiredUnits.length))}</Text>
              {requiredCredits > 0 && <Text style={styles.requiredHint}>{`${requiredCredits}${t("courseSearch.credits")}`}</Text>}
            </View>
            {requiredUnits.length === 0 ? (
              <Text style={styles.emptyPool}>{t("wizard.requiredEmpty")}</Text>
            ) : (
              requiredUnits.map(unitRow)
            )}
            {requiredCredits > target + 2 && (
              <Text style={styles.warn}>
                {t("wizard.requiredOverTarget").replace("{n}", String(requiredCredits)).replace("{t}", String(target))}
              </Text>
            )}
          </View>
        )}

        {/* ───────────── ③ 他に受けたい授業 ───────────── */}
        {step === 3 && (
          <View>
            <Text style={styles.intro}>{t("wizard.step3Hint")}</Text>
            {searchBox(t("wizard.addCandidate"), false)}

            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>{`${t("wizard.candidatesLabel")} (${optionalUnits.length})`}</Text>
              <Text style={styles.requiredHint}>{t("wizard.requiredHint")}</Text>
            </View>
            {optionalUnits.length === 0 ? (
              <Text style={styles.emptyPool}>{t("wizard.optionalEmpty")}</Text>
            ) : (
              optionalUnits.map(unitRow)
            )}
            {requiredUnits.length > 0 && (
              <View>
                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.sectionTitle}>{t("wizard.requiredSelected").replace("{n}", String(requiredUnits.length))}</Text>
                </View>
                {requiredUnits.map(unitRow)}
              </View>
            )}
          </View>
        )}

        {/* ───────────── ④ 結果 ───────────── */}
        {step === 4 && (
          <View>
            {generating || !outcome ? (
              <View style={styles.generating}>
                <ActivityIndicator color={theme.primary} />
                <Text style={styles.generatingText}>{t("wizard.generating")}</Text>
              </View>
            ) : outcome.requiredConflict ? (
              <View style={styles.emptyResult}>
                <Text style={styles.resultMsg}>{t("wizard.requiredConflict")}</Text>
                <TouchableOpacity style={styles.fixBtn} onPress={() => goTo(2)}><Text style={styles.fixBtnText}>{t("wizard.fixRequired")}</Text></TouchableOpacity>
              </View>
            ) : shownResults.length === 0 ? (
              <View style={styles.emptyResult}>
                <Text style={styles.resultMsg}>{outcome.overTarget ? t("wizard.overTarget") : t("wizard.noResults")}</Text>
                {/* 原因ごとに戻る先を出す（自動で範囲を広げても 0 件だったとき） */}
                <View style={styles.fixRow}>
                  <TouchableOpacity style={styles.fixBtn} onPress={() => goTo(1)}><Text style={styles.fixBtnText}>{t("wizard.fixTarget")}</Text></TouchableOpacity>
                  {outcome.overTarget ? (
                    <TouchableOpacity style={styles.fixBtn} onPress={() => goTo(2)}><Text style={styles.fixBtnText}>{t("wizard.fixRequired")}</Text></TouchableOpacity>
                  ) : (
                    <TouchableOpacity style={styles.fixBtn} onPress={() => goTo(3)}><Text style={styles.fixBtnText}>{t("wizard.fixCandidates")}</Text></TouchableOpacity>
                  )}
                </View>
              </View>
            ) : (
              <View>
                {outcome.widened && <Text style={styles.widened}>{t("wizard.widened")}</Text>}
                {/* 候補が足りず目標に届かない: 近いものを出したうえで、候補を増やす道も見せる */}
                {outcome.short && (
                  <View style={styles.shortBar}>
                    <Text style={styles.shortText}>
                      {t("wizard.short").replace("{t}", String(target))}
                    </Text>
                    <TouchableOpacity onPress={() => goTo(3)} accessibilityRole="button" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                      <Text style={styles.restoredBtn}>{t("wizard.fixCandidates")}</Text>
                    </TouchableOpacity>
                  </View>
                )}
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.deptScroll} contentContainerStyle={styles.deptRow}>
                  {SORTS.map((s) => (
                    <TouchableOpacity key={s.key} style={[styles.chip, styles.chipSmall, sort === s.key && styles.chipOn]} onPress={() => setSort(s.key)}>
                      <Text style={[styles.chipText, styles.chipTextSmall, sort === s.key && styles.chipTextOn]}>{t(s.label)}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
                <Text style={styles.resultCount}>
                  {shownResults.length}
                  {t("wizard.resultsSuffix")}
                  {outcome.truncated || outcome.results.length > shownResults.length ? ` · ${t("wizard.truncated")}` : ""}
                </Text>
                {notice && <Text style={styles.notice}>{notice}</Text>}
                {shownResults.map((r, idx) => (
                  <ResultCard
                    key={`${sort}-${idx}`}
                    result={r}
                    theme={theme}
                    styles={styles}
                    t={t}
                    offeredKeys={offeredKeys}
                    mediaKeys={mediaKeys}
                    onApply={() => openApply(r)}
                  />
                ))}
              </View>
            )}
          </View>
        )}
      </ScrollView>

      {/* 下のボタン: ①② 次へ / ③ 時間割を作る。④ は各カードの「これにする」 */}
      {step < 4 && (
        <View style={[styles.bottomBar, { paddingBottom: 12 + insets.bottom }]}>
          {blocked && <Text style={styles.blocked} numberOfLines={2}>{blocked}</Text>}
          <TouchableOpacity
            style={[styles.nextBtn, blocked && styles.nextBtnOff]}
            disabled={!!blocked}
            onPress={() => goTo(step + 1)}
            accessibilityRole="button"
          >
            <Text style={styles.nextBtnText}>{step === 3 ? t("wizard.generate") : t("common.next")}</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* 保存の確認 */}
      <Modal visible={applyTarget !== null} transparent animationType="none" onRequestClose={() => !saving && setApplyTarget(null)}>
        <Pressable style={styles.modalOverlay} onPress={() => !saving && setApplyTarget(null)}>
          <Pressable style={styles.modalBox} onPress={(e) => e.stopPropagation()}>
            {!existing ? (
              <ActivityIndicator color={theme.primary} style={{ marginVertical: 20 }} />
            ) : (
              <>
                <Text style={styles.modalTitle}>
                  {existingPlaced.length > 0
                    ? t("ocr.existingTitle").replace("{n}", String(existingPlaced.length))
                    : t("wizard.applyNewTitle")}
                </Text>
                {existingPlaced.length > 0 ? (
                  (["replace", "fill"] as const).map((m) => (
                    <TouchableOpacity key={m} style={styles.modeRow} onPress={() => setMode(m)} accessibilityRole="radio">
                      <Ionicons
                        name={mode === m ? "radio-button-on" : "radio-button-off"}
                        size={20}
                        color={mode === m ? theme.primary : theme.textSecondary}
                      />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.modeTitle}>{t(m === "fill" ? "ocr.modeFill" : "wizard.modeReplace")}</Text>
                        <Text style={styles.modeSub}>{t(m === "fill" ? "ocr.modeFillSub" : "wizard.modeReplaceSub")}</Text>
                      </View>
                    </TouchableOpacity>
                  ))
                ) : (
                  <Text style={styles.modalBody}>{t("wizard.applyNewBody").replace("{semester}", semesterLabel)}</Text>
                )}
                <View style={styles.modalActions}>
                  <TouchableOpacity style={styles.modalCancel} onPress={() => setApplyTarget(null)} disabled={saving}>
                    <Text style={styles.modalCancelText}>{t("common.cancel")}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.modalOk} onPress={handleApply} disabled={saving}>
                    {saving ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Text style={styles.modalOkText}>{t("ocr.save")}</Text>}
                  </TouchableOpacity>
                </View>
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

// 結果カード: スコア + バッジ + ミニ時間割 + 講義名 + 保存ボタン。
function ResultCard({
  result,
  theme,
  styles,
  t,
  offeredKeys,
  mediaKeys,
  onApply,
}: {
  result: WizardResult;
  theme: Theme;
  styles: ReturnType<typeof makeStyles>;
  t: (key: TranslationKey) => string;
  offeredKeys: string[]; // 今学期の開講が見つかった必修（便覧）
  mediaKeys: Set<string>; // 便覧でメディア授業の科目
  onApply: () => void;
}) {
  // グリッド範囲: 使う最大時限（最低5）まで。
  let maxPeriod = 5;
  const cellMap = new Map<string, string>(); // "day-period" -> color
  for (const u of result.units) {
    const color = colorFor(u.name, theme.timetableCells);
    for (const s of u.slots) {
      cellMap.set(`${s.day}-${s.period}`, color);
      if (s.period > maxPeriod) maxPeriod = s.period;
    }
  }
  const periods = Array.from({ length: maxPeriod }, (_, i) => (i + 1) as Period);
  const score = scoreSlots(result.units.flatMap((u) => u.slots));
  const names = result.units.map((u) => normalizeSubjectName(u.name));
  const requiredIn = offeredKeys.filter((k) => names.some((n) => isSectionOfSubject(n, k))).length;
  const mediaCount = result.units.filter((u) => isMediaSubject(u.name) || mediaKeys.has(normalizeSubjectName(u.name))).length;

  const badges: string[] = [
    t("wizard.badgeDays").replace("{n}", String(result.dayCount)),
    t("wizard.gaps").replace("{n}", String(result.gapCount)),
    t("wizard.badgeFirst").replace("{n}", String(result.firstPeriodCount)),
  ];
  if (result.hasSaturday) badges.push(t("wizard.badgeSaturday"));
  if (offeredKeys.length > 0) badges.push(t("wizard.badgeRequired").replace("{a}", String(requiredIn)).replace("{b}", String(offeredKeys.length)));
  if (mediaCount > 0) badges.push(t("wizard.badgeMedia").replace("{n}", String(mediaCount)));

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardCredits}>
          {result.totalCredits}
          {t("courseSearch.credits")}
        </Text>
        {score && <ScoreBadge score={score} compact />}
        <View style={{ flex: 1 }} />
        <TouchableOpacity style={styles.applyBtn} onPress={onApply}>
          <Text style={styles.applyBtnText}>{t("wizard.apply")}</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.badgeRow}>
        {badges.map((b) => (
          <View key={b} style={styles.badge}><Text style={styles.badgeText}>{b}</Text></View>
        ))}
      </View>

      {/* ミニ時間割 */}
      <View style={styles.grid}>
        <View style={styles.gridRow}>
          <View style={styles.gridCorner} />
          {DAYS.map((d) => (
            <View key={d} style={styles.gridHeadCell}>
              <Text style={styles.gridHeadText}>{d}</Text>
            </View>
          ))}
        </View>
        {periods.map((p) => (
          <View key={p} style={styles.gridRow}>
            <View style={styles.gridPeriodCell}>
              <Text style={styles.gridPeriodText}>{p}</Text>
            </View>
            {DAYS.map((d) => {
              const color = cellMap.get(`${d}-${p}`);
              return <View key={d} style={[styles.gridCell, color ? { backgroundColor: color } : null]} />;
            })}
          </View>
        ))}
      </View>

      {/* 講義名 */}
      <View style={styles.chipList}>
        {result.units.map((u) => (
          <View key={u.key} style={styles.courseChip}>
            <View style={[styles.chipDot, { backgroundColor: colorFor(u.name, theme.timetableCells) }]} />
            <Text style={styles.courseChipText} numberOfLines={1}>
              {u.name}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.background },
    semesterBadge: { fontSize: 13, color: theme.textSecondary },

    stepHead: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 10, backgroundColor: theme.card, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border },
    dots: { flexDirection: "row", gap: 6, marginBottom: 8 },
    dot: { flex: 1, height: 4, borderRadius: 2, backgroundColor: theme.border },
    dotOn: { backgroundColor: theme.primary },
    stepTitle: { fontSize: 18, fontWeight: "800", color: theme.textPrimary },

    intro: { fontSize: 13, color: theme.textSecondary, lineHeight: 20, paddingHorizontal: 16, paddingTop: 14 },
    restoredBar: {
      flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10,
      marginHorizontal: 16, marginTop: 12, paddingHorizontal: 12, paddingVertical: 10,
      borderRadius: 10, backgroundColor: theme.primary + "14",
    },
    restoredText: { flex: 1, fontSize: 13, color: theme.textPrimary },
    restoredBtn: { fontSize: 13, fontWeight: "700", color: theme.primary },

    sectionLabel: { fontSize: 12, color: theme.textSecondary, paddingHorizontal: 16, paddingTop: 18, paddingBottom: 8 },
    targetRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 22, paddingBottom: 10 },
    targetValue: { fontSize: 40, fontWeight: "800", color: theme.textPrimary, minWidth: 110, textAlign: "center" },
    targetUnit: { fontSize: 15, fontWeight: "600", color: theme.textSecondary },
    stepBtn: {
      width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center",
      backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border,
    },
    stepBtnText: { fontSize: 22, color: theme.primary, fontWeight: "700" },
    capNote: { fontSize: 12, color: theme.textSecondary, textAlign: "center", paddingTop: 10 },

    chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 16 },
    chipWrapCenter: { flexDirection: "row", flexWrap: "wrap", gap: 8, paddingHorizontal: 16, justifyContent: "center" },
    chip: {
      paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18,
      backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border,
    },
    chipSmall: { paddingHorizontal: 12, paddingVertical: 6 },
    chipOn: { backgroundColor: theme.primary, borderColor: theme.primary },
    chipText: { fontSize: 14, color: theme.textPrimary },
    chipTextSmall: { fontSize: 13 },
    chipTextOn: { color: "#FFFFFF", fontWeight: "700" },

    deptScroll: { flexGrow: 0 },
    deptEmpty: { fontSize: 13, color: theme.textSecondary, paddingHorizontal: 16, paddingBottom: 10, lineHeight: 19 },
    deptRow: { paddingHorizontal: 12, gap: 8, paddingVertical: 8, alignItems: "center" },

    searchBar: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingBottom: 12 },
    input: {
      flex: 1, height: 40, borderRadius: 8, paddingHorizontal: 12,
      backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, color: theme.textPrimary,
    },
    searchBtn: { height: 40, justifyContent: "center", paddingHorizontal: 16, borderRadius: 8, backgroundColor: theme.primary },
    searchBtnText: { color: "#FFFFFF", fontWeight: "600" },
    notice: { fontSize: 13, color: theme.primary, paddingHorizontal: 16, paddingBottom: 8 },
    // 新年度のシラバスが入るまで前年度のデータで代用しているときの案内
    yearNotice: { fontSize: 12, color: theme.textSecondary, paddingHorizontal: 16, paddingTop: 2, paddingBottom: 8, lineHeight: 18 },

    searchResults: { borderTopWidth: 1, borderColor: theme.border },
    resultRow: {
      flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 12,
      borderBottomWidth: 1, borderColor: theme.border, backgroundColor: theme.card,
    },
    courseName: { fontSize: 15, fontWeight: "600", color: theme.textPrimary },
    courseMeta: { fontSize: 12, color: theme.textSecondary, marginTop: 4 },
    addBtn: {
      minWidth: 72, height: 32, alignItems: "center", justifyContent: "center",
      borderRadius: 8, backgroundColor: theme.primary, paddingHorizontal: 10,
    },
    addBtnDone: { backgroundColor: theme.textSecondary },
    addBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "600" },
    hint: { color: theme.textSecondary, fontSize: 12, textAlign: "center", paddingVertical: 12, paddingHorizontal: 24, lineHeight: 18 },

    sectionHeaderRow: {
      flexDirection: "row", alignItems: "center", justifyContent: "space-between",
      paddingHorizontal: 16, paddingTop: 22, paddingBottom: 6,
    },
    sectionTitle: { fontSize: 15, fontWeight: "700", color: theme.textPrimary },
    sectionSub: { fontSize: 12, color: theme.textSecondary, paddingHorizontal: 16, paddingBottom: 8 },
    requiredHint: { fontSize: 12, color: theme.textSecondary },
    emptyPool: { fontSize: 13, color: theme.textSecondary, paddingHorizontal: 16, paddingVertical: 12, textAlign: "center" },
    warn: { fontSize: 12, color: theme.warning, paddingHorizontal: 16, paddingTop: 8 },

    subjectCard: {
      marginHorizontal: 16, marginBottom: 8, padding: 12, borderRadius: 10,
      backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border,
    },
    subjectUnits: { fontSize: 12, fontWeight: "400", color: theme.textSecondary },
    sectionChips: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 },
    sectionChip: {
      maxWidth: "100%", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8,
      borderWidth: 1, borderColor: theme.border, backgroundColor: theme.background,
    },
    sectionChipOn: { backgroundColor: theme.primary, borderColor: theme.primary },
    sectionChipText: { fontSize: 12, color: theme.textPrimary },
    sectionChipTextOn: { color: "#FFFFFF", fontWeight: "700" },
    notOffered: { fontSize: 12, color: theme.textSecondary, lineHeight: 18, paddingHorizontal: 16, paddingTop: 4 },

    poolRow: {
      flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 10,
      backgroundColor: theme.card, borderBottomWidth: 1, borderColor: theme.border,
    },
    starBtn: {
      width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center",
      borderWidth: 1, borderColor: theme.border,
    },
    starBtnOn: { backgroundColor: theme.primary + "1A", borderColor: theme.primary },
    starText: { fontSize: 16, color: theme.textSecondary },
    starTextOn: { color: theme.primary },
    removeBtn: { width: 28, alignItems: "center", justifyContent: "center" },
    removeText: { fontSize: 22, color: theme.textSecondary, lineHeight: 24 },

    bottomBar: {
      paddingHorizontal: 16, paddingTop: 10, backgroundColor: theme.card,
      borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border,
    },
    blocked: { fontSize: 12, color: theme.warning, paddingBottom: 8, textAlign: "center" },
    nextBtn: { height: 48, borderRadius: 10, backgroundColor: theme.primary, alignItems: "center", justifyContent: "center" },
    nextBtnOff: { opacity: 0.45 },
    nextBtnText: { color: "#FFFFFF", fontSize: 16, fontWeight: "700" },

    generating: { alignItems: "center", gap: 12, paddingTop: 60 },
    generatingText: { fontSize: 14, color: theme.textSecondary },
    emptyResult: { alignItems: "center", paddingTop: 40, paddingHorizontal: 24, gap: 16 },
    resultMsg: { fontSize: 15, fontWeight: "600", color: theme.textPrimary, textAlign: "center" },
    fixRow: { flexDirection: "row", flexWrap: "wrap", gap: 10, justifyContent: "center" },
    fixBtn: { paddingHorizontal: 16, height: 40, borderRadius: 8, borderWidth: 1, borderColor: theme.primary, alignItems: "center", justifyContent: "center" },
    fixBtnText: { fontSize: 14, fontWeight: "700", color: theme.primary },
    widened: { fontSize: 12, color: theme.warning, paddingHorizontal: 16, paddingTop: 12 },
    shortBar: {
      flexDirection: "row", alignItems: "center", gap: 10,
      marginHorizontal: 16, marginTop: 12, paddingHorizontal: 12, paddingVertical: 10,
      borderRadius: 10, backgroundColor: theme.warning + "1F",
    },
    shortText: { flex: 1, fontSize: 12, color: theme.textPrimary, lineHeight: 18 },
    resultCount: { fontSize: 12, color: theme.textSecondary, paddingHorizontal: 16, paddingBottom: 2 },

    card: {
      marginHorizontal: 16, marginTop: 12, padding: 12, borderRadius: 12,
      backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border,
    },
    cardHeader: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 8 },
    cardCredits: { fontSize: 16, fontWeight: "800", color: theme.textPrimary },
    applyBtn: { paddingHorizontal: 14, height: 34, borderRadius: 8, backgroundColor: theme.primary, alignItems: "center", justifyContent: "center" },
    applyBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
    badgeRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 10 },
    badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, backgroundColor: theme.background },
    badgeText: { fontSize: 11, color: theme.textSecondary, fontWeight: "600" },

    grid: { borderWidth: 1, borderColor: theme.border, borderRadius: 6, overflow: "hidden" },
    gridRow: { flexDirection: "row" },
    gridCorner: { width: 22, height: 20, backgroundColor: theme.background },
    gridHeadCell: {
      flex: 1, height: 20, alignItems: "center", justifyContent: "center",
      backgroundColor: theme.background, borderLeftWidth: 1, borderColor: theme.border,
    },
    gridHeadText: { fontSize: 10, color: theme.textSecondary },
    gridPeriodCell: {
      width: 22, height: 24, alignItems: "center", justifyContent: "center",
      backgroundColor: theme.background, borderTopWidth: 1, borderColor: theme.border,
    },
    gridPeriodText: { fontSize: 10, color: theme.textSecondary },
    gridCell: { flex: 1, height: 24, borderLeftWidth: 1, borderTopWidth: 1, borderColor: theme.border },

    chipList: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 },
    courseChip: {
      flexDirection: "row", alignItems: "center", gap: 5, maxWidth: "48%",
      paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: theme.background,
    },
    chipDot: { width: 8, height: 8, borderRadius: 4 },
    courseChipText: { fontSize: 12, color: theme.textPrimary, flexShrink: 1 },

    modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center", alignItems: "center" },
    modalBox: { width: "86%", maxWidth: 360, backgroundColor: theme.card, borderRadius: 14, padding: 20 },
    modalTitle: { fontSize: 16, fontWeight: "700", color: theme.textPrimary, marginBottom: 10 },
    modalBody: { fontSize: 14, color: theme.textSecondary, lineHeight: 20, marginBottom: 8 },
    modeRow: { flexDirection: "row", alignItems: "flex-start", gap: 10, paddingVertical: 8 },
    modeTitle: { fontSize: 14, fontWeight: "700", color: theme.textPrimary },
    modeSub: { fontSize: 12, color: theme.textSecondary, marginTop: 2, lineHeight: 17 },
    modalActions: { flexDirection: "row", gap: 10, marginTop: 14 },
    modalCancel: {
      flex: 1, height: 44, borderRadius: 8, alignItems: "center", justifyContent: "center",
      borderWidth: 1, borderColor: theme.border,
    },
    modalCancelText: { fontSize: 15, color: theme.textPrimary, fontWeight: "600" },
    modalOk: { flex: 1, height: 44, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: theme.primary },
    modalOkText: { fontSize: 15, color: "#FFFFFF", fontWeight: "700" },
  });
}
