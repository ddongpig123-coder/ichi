import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, Linking } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../src/contexts/ThemeContext";
import { useI18n } from "../src/contexts/I18nContext";
import { useAuth } from "../src/contexts/AuthContext";
import { getUserProfile, updateGradFaculty } from "../src/services/userService";
import type { Theme } from "../src/theme/themes";
import { GRAD_MASTERS, type GradMaster } from "../src/data/graduationMaster";
import { COURSES_2021, YEAR3_ONLY } from "../src/data/graduationCourses2021";
import { classifySubject, type AllocKey, type CourseId } from "../src/data/gradAllocationMeijiCommerce";
import { calcGrad, canToggleOwnCourse, diffZones, GRAD_SUB_MINS, MEDIA_CAP, type GradRecord, type RecordStatus } from "../src/utils/gradCalc";
import {
  loadGradState, saveGradState, loadTimetableSubjects, serializeGradState, parseGradBackup,
  type TimetableSubject,
} from "../src/services/gradRecordService";
import { GradRecords, type Classified } from "../src/components/graduation/GradRecords";
import { ZoneDiagnosis } from "../src/components/graduation/ZoneDiagnosis";
import { AllocationCAN } from "../src/components/graduation/AllocationCAN";
import { INTERDISCIPLINARY_MATH_ALLOCATION } from "../src/data/allocationInterdisciplinaryMath";
import { RequiredCourses } from "../src/components/graduation/RequiredCourses";
import { LAW_REQUIRED } from "../src/data/requiredCoursesLaw";
import { MANAGEMENT_REQUIRED } from "../src/data/requiredCoursesManagement";
import { MANAGEMENT_ALLOCATION } from "../src/data/allocationManagement";
import { AGRICULTURE_ALLOCATION, AGRICULTURE_CAN_EXTRA_ZONES } from "../src/data/allocationAgriculture";
import { LAW_ALLOCATION } from "../src/data/allocationLaw";
import { POLITICALECONOMICS_ALLOCATION } from "../src/data/allocationPoliticalEconomics";
import { GLOBAL_JAPANESE_ALLOCATION } from "../src/data/allocationGlobalJapanese";
import { LITERATURE_ALLOCATION } from "../src/data/allocationLiterature";
import { INFO_COMMUNICATION_ALLOCATION, INFO_COMMUNICATION_CAN_EXTRA_ZONES } from "../src/data/allocationInfoCommunication";
import {
  FACULTIES, facultyById, facultyFromDept, bandForAdmissionYear, resolveZones, isFreeZone,
  MEIJI, type Faculty, type FBand,
} from "../src/data/facultyMasters";
import { ENROLLMENT_YEAR, gradeFromAdmissionYear, getCurrentAcademicYear, getCurrentSemester } from "../src/data/semesterTimetables";
import { HeaderBackButton } from "../src/components/common/ScreenHeader";
import { DEPARTMENTS_BY_SCHOOL } from "../src/data/departments";
import { SCHOOLS, OVERSEAS_DOMAIN } from "../src/data/schools";
import { OPERATOR_CONTACT_EMAIL, binranMailUrl } from "../src/config/contact";
import { notify } from "../src/utils/dialog";

const GRADES = [1, 2, 3, 4];
const MEIJI_DOMAIN = MEIJI;

// 学校レベルの対応状況。学部マスターは明治の全10学部を整備済み（商=配当表まで / 他9=区分のみ）。
// 明治以外の学校・学校未設定のみ「準備中」。通信失敗など不明時は fail-open。
type SchoolCoverage = "meiji" | "school" | "noschool" | "overseas";
function schoolCoverageOf(schoolDomain: string | null): SchoolCoverage {
  if (schoolDomain == null) return "noschool";
  // 海外大学（交換留学生）: 卒業要件は在籍する海外大学の基準なので対象外。便覧の依頼も出さない
  if (schoolDomain === OVERSEAS_DOMAIN) return "overseas";
  if (schoolDomain !== MEIJI_DOMAIN) return "school";
  return "meiji";
}
// 区分のみ診断のコンテキストキー（学部/学科/在籍区分ごとに入力を分離）
function zoneCtxKey(facultyId: string, deptId: string | null, ryu: boolean): string {
  return `${facultyId}/${deptId ?? ""}/${ryu ? "r" : "d"}`;
}

// 卒業要件マジシャン（お試し版）。
// 便覧の区分別最低単位マスター × 修得記録（科目ごとに 取得/不可/履修中）で区分別の充足を集計。
// 記録は ①時間割の科目を候補に出して選ぶ ②成績表を見て手動追加 の両方。配当表で区分を自動判定。
// 記録していない過去分は、区分別の ＋/− で成績表の合計を直接入力できる。
// 保存は端末ローカルのみ（gradRecordService）。本格版の E2E 金庫は Phase 3（docs/CREDIT-TRACKING.md §6-2）。
// 学部名の表示（韓国語モードでは学部マスターの韓国語名。無ければ日本語のまま）
function facultyName(nameJa: string, language: "ja" | "ko"): string {
  if (language !== "ko") return nameJa;
  return Object.values(DEPARTMENTS_BY_SCHOOL).flat().find((d) => d.nameJa === nameJa)?.nameKo ?? nameJa;
}

export default function GraduationScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const { t, language } = useI18n();
  // 学部名だけは韓国語表記を持っている（学部マスター）。区分名は便覧の正式名称なので日本語のまま
  const styles = useMemo(() => makeStyles(theme), [theme]);

  const [masterIdx, setMasterIdx] = useState(0);
  const master: GradMaster = GRAD_MASTERS[masterIdx];

  // 成績表の区分別合計（記録していない過去分の手動入力）。マスター切替時も同じidは引き継ぐ。
  const [baseline, setBaseline] = useState<Record<string, number>>({});
  // 修得記録（科目ごと）
  const [records, setRecords] = useState<GradRecord[]>([]);
  // どの保存キー(uid/guest)の読み込みが完了したか。uid切替直後に旧uidの記録を新uidへ保存しないためのガード。
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [delta, setDelta] = useState<string | null>(null);

  // 自コース（基幹科目の自/他判定）+ CAN(履修できる科目) 用の現在学年。
  const [grade, setGrade] = useState(3);
  // 学部・入学年度などの設定欄は、学部が決まっていれば1行の要約に畳む（S8 / I-6, 2026-11-28）。
  // 「変更」で開く。学部が未選択のときは常に開いている
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [courseId, setCourseId] = useState<CourseId | null>(null);
  const selectedCourse = COURSES_2021.find((c) => c.id === courseId) ?? null;
  const gradeLocked = grade < 3; // 基幹科目は3・4年配当

  // 学校レベルのゲーティング（明治のみ対応。学部は下のセレクタで選択）。
  const { user, schoolDomain, schoolReady } = useAuth();
  const [dept, setDept] = useState<string | null>(null);
  const [profileReady, setProfileReady] = useState(false);
  const [override, setOverride] = useState(false); // 「参考として見る」で解除
  const [admissionYear, setAdmissionYear] = useState<number | null>(null);

  // 学部・学科・バンド・在籍区分（当アプリの主ターゲットは留学生なので既定=留学生）。
  const [facultyId, setFacultyId] = useState<string | null>(null);
  const [deptId, setDeptId] = useState<string | null>(null);
  const [bandKey, setBandKey] = useState<string | null>(null);
  const [isRyugakusei, setIsRyugakusei] = useState(true);
  // 区分のみ診断の入力（コンテキストごと）
  const [zoneBaselines, setZoneBaselines] = useState<Record<string, Record<string, number>>>({});

  // 画面の選択状態の復元フラグ。
  // - facultyPinned: 保存値 or 利用者のタップで学部が決まっている → プロフィール推定で上書きしない
  // - uiRestored   : 保存済みの選択を復元した → 入学年度からの自動プリセットで上書きしない
  // - skipDeptReset: 復元で学部を入れた直後の「学部が変わったら学科を既定化」を1回だけ飛ばす
  const facultyPinnedRef = useRef(false);
  const uiRestoredRef = useRef(false);
  const skipDeptResetRef = useRef(false);
  // サーバ(users.gradFacultyId)に入っている値。これと変わったときだけ書きに行く。
  // undefined = プロフィール未読。読む前に書いて null で潰さないための番兵。
  const savedGradFacultyRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (!user) { setProfileReady(true); return; }
    let alive = true;
    getUserProfile(user.uid)
      .then((p) => {
        if (!alive) return;
        const d = p?.department ?? null;
        setDept(d);
        setAdmissionYear(p?.admissionYear ?? null);
        savedGradFacultyRef.current = p?.gradFacultyId ?? null;
        // 学部の決め方は「利用者が選んだ値 > 推定」。優先順は次のとおり:
        //   ① 端末に保存した選択（facultyPinnedRef。別の effect で復元される）
        //   ② サーバの gradFacultyId（I-9。機種変更後はこれだけが残る）
        //   ③ プロフィールの department からの推定（facultyFromDept）
        if (!facultyPinnedRef.current) {
          const saved = p?.gradFacultyId ?? null;
          if (saved) {
            facultyPinnedRef.current = true;
            setFacultyId(saved);
          } else {
            const f = facultyFromDept(d);
            if (f) setFacultyId(f.id);
          }
        }
        // 入学年度が分かればマスターと学年を自動プリセット（利便性）。
        // 保存済みの選択を復元した場合は、それが利用者の意思なので触らない。
        if (p?.admissionYear != null && !uiRestoredRef.current) {
          setMasterIdx(GRAD_MASTERS.findIndex((m) => m.key === (p.admissionYear! <= 2022 ? "pre2023" : "from2023")));
          setGrade(gradeFromAdmissionYear(p.admissionYear));
        }
      })
      .catch(() => {}) // 通信失敗は fail-open
      .finally(() => { if (alive) setProfileReady(true); });
    return () => { alive = false; };
  }, [user]);

  // 選択中の学部・バンド（入学年度でバンド自動選択。未選択時は null）。
  const selFaculty: Faculty | null = facultyId ? facultyById(facultyId) : null;
  const selBand: FBand | null = selFaculty
    ? selFaculty.bands.find((b) => b.key === bandKey) ?? bandForAdmissionYear(selFaculty, admissionYear)
    : null;
  const isCommerce = selFaculty?.engine === "commerce";

  // 学部を変えたら学科/バンドを既定化（最初の学科・入学年度バンド）。
  // 保存値からの復元で学部を入れた直後だけは、復元した学科/バンドを潰さないよう飛ばす。
  useEffect(() => {
    if (skipDeptResetRef.current) { skipDeptResetRef.current = false; return; }
    if (!selFaculty) { setDeptId(null); return; }
    const band = bandForAdmissionYear(selFaculty, admissionYear);
    setBandKey(band.key);
    const depts = band.byDepartment ?? selFaculty.canDepartments;
    setDeptId(depts && depts.length > 0 ? depts[0].id : null);
  }, [facultyId]); // eslint-disable-line react-hooks/exhaustive-deps

  // 選んだ学部をサーバにも残す（I-9 / 1.1 S2）。
  // プロフィールを読む前・未ログイン・値が変わっていないときは書かない。
  // 失敗しても画面は壊さない（端末保存が本体で、こちらは機種変更の保険）。
  useEffect(() => {
    if (!user || !profileReady) return;
    if (savedGradFacultyRef.current === undefined) return; // プロフィール未読
    if (savedGradFacultyRef.current === facultyId) return; // 変化なし
    savedGradFacultyRef.current = facultyId;
    updateGradFaculty(user.uid, facultyId).catch((e) =>
      console.warn("updateGradFaculty failed:", e)
    );
  }, [user, profileReady, facultyId]);

  // 端末に保存した記録の読み込み（uid ごと。未ログインは guest）
  const uid = user?.uid ?? null;
  const storeKey = uid ?? "guest";
  useEffect(() => {
    let alive = true;
    loadGradState(uid).then((st) => {
      if (!alive) return;
      setRecords(st.records);
      setBaseline(st.baseline);
      setCourseId(st.courseId);
      setZoneBaselines(st.zoneBaselines ?? {});
      setDelta(null);
      // 画面を出入りしても選択が既定へ戻らないよう、学部・学科なども復元する。
      // （学部ごとに入力が分かれているため、学部が戻ると入力まで消えたように見える）
      if (st.ui) {
        uiRestoredRef.current = true;
        const mi = GRAD_MASTERS.findIndex((m) => m.key === st.ui!.masterKey);
        if (mi >= 0) setMasterIdx(mi);
        setGrade(st.ui.grade);
        setIsRyugakusei(st.ui.isRyugakusei);
        if (st.ui.facultyId) {
          facultyPinnedRef.current = true;
          skipDeptResetRef.current = true;
          setFacultyId(st.ui.facultyId);
          setDeptId(st.ui.deptId);
          setBandKey(st.ui.bandKey);
        }
      }
      setLoadedKey(storeKey);
    });
    return () => { alive = false; };
  }, [uid, storeKey]);

  // 画面の選択状態（端末保存とバックアップで共用）
  const uiState = useMemo(
    () => ({
      facultyId,
      deptId,
      bandKey,
      masterKey: GRAD_MASTERS[masterIdx]?.key ?? null,
      grade,
      isRyugakusei,
    }),
    [facultyId, deptId, bandKey, masterIdx, grade, isRyugakusei]
  );

  // 変更のたびに保存。現在のキーの読み込み完了前は保存しない（空や別uidの記録で上書きしない）。
  useEffect(() => {
    if (loadedKey !== storeKey) return;
    saveGradState(uid, { version: 2, records, baseline, courseId, zoneBaselines, ui: uiState });
  }, [loadedKey, storeKey, uid, records, baseline, courseId, zoneBaselines, uiState]);

  // バックアップの読み込み。state を差し替えると保存 effect が走って端末にも書かれる。
  function importBackup(text: string): boolean {
    const st = parseGradBackup(text);
    if (!st) return false;
    setRecords(st.records);
    setBaseline(st.baseline);
    setCourseId(st.courseId);
    setZoneBaselines(st.zoneBaselines ?? {});
    setDelta(null);
    return true;
  }

  // 時間割の科目を候補として読む（入学年度〜今学期）
  const [ttSubjects, setTtSubjects] = useState<TimetableSubject[]>([]);
  const [ttState, setTtState] = useState<"loading" | "ready" | "none">("loading");
  useEffect(() => {
    if (!user || !profileReady) { if (profileReady) setTtState("none"); return; }
    let alive = true;
    setTtState("loading");
    loadTimetableSubjects(user.uid, admissionYear ?? ENROLLMENT_YEAR)
      .then((list) => { if (alive) { setTtSubjects(list); setTtState("ready"); } })
      .catch(() => { if (alive) setTtState("none"); });
    return () => { alive = false; };
  }, [user, profileReady, admissionYear]);
  // 「講義を探して時間割に追加」で時間割に足して戻ってきたときも候補を読み直す
  // （以前は画面を開き直すまで、足した授業が「取得／履修中」の候補に出なかった）。初回は上の effect が読む
  const ttFirstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (ttFirstFocus.current) { ttFirstFocus.current = false; return; }
      if (!user || !profileReady) return;
      let alive = true;
      loadTimetableSubjects(user.uid, admissionYear ?? ENROLLMENT_YEAR)
        .then((list) => { if (alive) { setTtSubjects(list); setTtState("ready"); } })
        .catch(() => {}); // 読み直しの失敗では今の候補を消さない
      return () => { alive = false; };
    }, [user, profileReady, admissionYear])
  );

  const coverage = schoolCoverageOf(schoolDomain);

  // 便覧の提供メール（件名・本文に学校名を入れておく。PDF・写真はメールアプリで添付してもらう）
  function sendBinranMail() {
    const school = SCHOOLS.find((s) => s.domain === schoolDomain);
    const schoolName = school ? (language === "ko" ? school.nameKo : school.nameJa) : "";
    const url = binranMailUrl(t("grad.binranMailSubject"), t("grad.binranMailBody").replace("{school}", schoolName));
    Linking.openURL(url).catch(() => notify(t("grad.binranMailFailed"), OPERATOR_CONTACT_EMAIL));
  }
  // 明治以外の学校・学校未設定のみブロック。profileReady/schoolReady 前や不明時は fail-open。
  const blocked = profileReady && schoolReady && coverage !== "meiji" && !override;

  // 区分のみ診断の解決マスターと入力（コンテキストごと）。
  // 区分が学科で変わる学部(byDepartment あり)だけ deptId を鍵に含める。法・政経・経営の
  // canDepartments は CAN の絞り込み専用で区分は全学科共通なので、鍵に入れるとコースを
  // 選び替えただけで入力済みの単位が別バケットに飛んで消えてしまう。
  const zoneCtxDept = selBand?.byDepartment?.length ? deptId : null;
  const zoneCtx = selFaculty && !isCommerce ? zoneCtxKey(selFaculty.id, zoneCtxDept, isRyugakusei) : null;
  const resolvedZones = selFaculty && selBand && !isCommerce
    ? resolveZones(selBand, deptId, isRyugakusei)
    : null;
  const zoneBaseline = zoneCtx ? (zoneBaselines[zoneCtx] ?? {}) : {};
  // 修得記録はこの画面の学部のものだけを数える（2026-11-30: 商学部以外にも記録を広げた）。
  // 商学部の記録は ctx なし（従来どおり）、他学部は ctx = zoneCtx
  const recCtx = isCommerce ? undefined : zoneCtx ?? undefined;
  const ctxRecords = records.filter((r) => r.ctx === recCtx);
  // 科目配当表（CAN）: 総合数理・経営・農・法・政治経済・国際日本・文・情報コミュニケーション が整備済み（理工のみ未整備）。
  const allocCourses = selFaculty?.id === "interdisciplinary-math" && deptId
    ? INTERDISCIPLINARY_MATH_ALLOCATION[deptId] ?? null
    : selFaculty?.id === "agriculture" && deptId
    ? AGRICULTURE_ALLOCATION[deptId] ?? null
    : selFaculty?.id === "politicaleconomics" && deptId
    ? POLITICALECONOMICS_ALLOCATION[deptId] ?? null
    : selFaculty?.id === "literature" && deptId
    ? LITERATURE_ALLOCATION[deptId] ?? null
    : selFaculty?.id === "global-japanese"
    ? GLOBAL_JAPANESE_ALLOCATION[isRyugakusei ? "ryugakusei" : "domestic"] ?? null
    : selFaculty?.id === "law"
    ? LAW_ALLOCATION
    : selFaculty?.id === "management"
    ? MANAGEMENT_ALLOCATION
    : selFaculty?.id === "info-communication"
    ? INFO_COMMUNICATION_ALLOCATION
    : null;
  // 経営・法は学科/コースで専門科目を絞る（canDepartments を deptId で選択）。
  const gakkaFilter = selFaculty?.id === "management" || selFaculty?.id === "law" ? deptId : null;
  // 他学部の科目 → 区分（便覧の科目配当表で。表記ゆれは NFKC・空白無視）。表に無い科目は利用者が区分を選ぶ
  const allocIndex = useMemo(() => {
    const m = new Map<string, { zone: string; units: number }>();
    const key = (name: string) => name.normalize("NFKC").replace(/\s+/g, "");
    const rows = allocCourses ?? [];
    // 法（コース）・経営（学科）の表は、同じ科目名が複数のコース表に載っていて区分が食い違う行がある
    // （あるコースでは「コース科目」、別の行では「自由選択」など — 法だけで 70 科目）。
    // 以前は表の先頭の行を採っていたので、他コースの区分に入ってしまっていた。
    // → ① 自分のコース（学科）の行 ② コースを持たない行 の順に採り、他コースの行は使わない
    for (const c of rows) {
      if (c.gakka && gakkaFilter && c.gakka === gakkaFilter && !m.has(key(c.name))) m.set(key(c.name), { zone: c.zone, units: c.units });
    }
    for (const c of rows) {
      if (!c.gakka && !m.has(key(c.name))) m.set(key(c.name), { zone: c.zone, units: c.units });
    }
    return m;
  }, [allocCourses, gakkaFilter]);
  const zoneClassify = useCallback(
    (name: string): Classified | null => allocIndex.get(name.normalize("NFKC").replace(/\s+/g, "")) ?? null,
    [allocIndex],
  );
  // 記録（取得済）で入った単位を区分ごとに。手入力（＋/−）の値に足して ZoneDiagnosis に渡す
  const zoneFromRecords = useMemo(() => {
    const sum: Record<string, number> = {};
    if (isCommerce) return sum;
    // 配当表の区分のうち、要件表（最低単位のある区分）に無いもの — 情コミのゼミ・海外留学・ウェルネス、
    // 国際日本の第二外国語（自由）、農の卒論関係など — は自由選択に入る（canZones の注記と同じ扱い）。
    // 以前はそのままの区分 id で足していたので、診断がその id を知らず、合計にも自由選択にも入らなかった
    // （「基礎ゼミナール 取得」と記録しても単位が増えなかった）
    const known = new Set((resolvedZones?.zones ?? []).map((z) => z.id));
    const freeId = (resolvedZones?.zones ?? []).find((z) => isFreeZone(z))?.id ?? null;
    for (const r of ctxRecords) {
      if (r.status !== "passed") continue;
      const z = known.has(r.zone) ? r.zone : freeId ?? r.zone;
      sum[z] = (sum[z] ?? 0) + r.units;
    }
    return sum;
  }, [isCommerce, ctxRecords, resolvedZones]);
  const zoneShown = useMemo(() => {
    const out: Record<string, number> = { ...zoneBaseline };
    for (const [z, u] of Object.entries(zoneFromRecords)) out[z] = (out[z] ?? 0) + u;
    return out;
  }, [zoneBaseline, zoneFromRecords]);

  // CANの区分リスト＝要件マスターの区分（自由選択を除く）＋ 最低単位0で要件表に出ない区分（農の卒論関係など）。
  const canZones = useMemo(() => {
    const base = (resolvedZones?.zones ?? [])
      .filter((z) => !/freezone|jiyu/i.test(z.id))
      .map((z) => ({ id: z.id, nameJa: z.nameJa }));
    const extra = selFaculty?.id === "agriculture" && deptId
      ? AGRICULTURE_CAN_EXTRA_ZONES[deptId] ?? []
      : selFaculty?.id === "info-communication"
      ? INFO_COMMUNICATION_CAN_EXTRA_ZONES // 自由選択に入るゼミ・留学・ウェルネス等を表示用に
      : [];
    return [...base, ...extra];
  }, [resolvedZones, selFaculty, deptId]);
  // 必修科目（法学部・経営学部で整備済み）。
  const requiredCourses = selFaculty?.id === "law" ? LAW_REQUIRED
    : selFaculty?.id === "management" ? MANAGEMENT_REQUIRED
    : null;
  function stepZone(zoneId: string, d: number) {
    if (!zoneCtx) return;
    setZoneBaselines((prev) => {
      const cur = prev[zoneCtx] ?? {};
      const next = Math.max(0, (cur[zoneId] ?? 0) + d);
      return { ...prev, [zoneCtx]: { ...cur, [zoneId]: next } };
    });
  }

  function step(zoneId: string, d: number) {
    setBaseline((prev) => {
      const next = Math.max(0, (prev[zoneId] ?? 0) + d);
      return { ...prev, [zoneId]: next };
    });
  }

  // 配当表（科目→区分）: 入学年度のカリキュラム（〜2022 / 2023〜）で切り替え
  const allocKey: AllocKey = master.key === "from2023" ? "from2023" : "pre2023";
  const classify = useCallback(
    (name: string): Classified | null => {
      const c = classifySubject(name, courseId, allocKey);
      return c && c.zone ? { zone: c.zone, units: c.units } : null;
    },
    [allocKey, courseId],
  );
  const eigoLabel = allocKey === "from2023" ? t("grad.rec.kikanEigo") : t("grad.rec.gaisen");

  // 商学部エンジンの集計。商学部以外では結果を使わないので走らせない。
  // メモ化しないと毎レンダー2回（現状＋見込み）走っていた。
  const commerceCalc = useMemo(
    () =>
      isCommerce
        ? {
            calc: calcGrad(master, baseline, ctxRecords, courseId, false),
            projected: calcGrad(master, baseline, ctxRecords, courseId, true),
          }
        : null,
    [isCommerce, master, baseline, ctxRecords, courseId],
  );
  const calc = commerceCalc?.calc ?? null;
  const projected = commerceCalc?.projected ?? null;

  // 超過分の受け皿になる区分の名前。i18n の "grad.rec.overflow" は PR #23 以降「超過分 →」までしか
  // 持たず、行き先の名前は呼ぶ側が付ける（ZoneDiagnosis と同じ作り）。区分名は便覧の正式名称なので日本語のまま。
  const freeZoneNameJa = master.zones.find((z) => /freezone|jiyu/i.test(z.id))?.nameJa ?? "";

  // 区分ごとの判定（不足分 diff・充足 met）。acq = 区分に算入された単位（超過分はフリーゾーンへ）。
  const zoneRows = master.zones.map((z) => {
    const zc = calc?.zones[z.id];
    const acq = zc?.counted ?? 0;
    const diff = Math.max(0, z.minUnits - acq);
    return {
      zone: z, acq, diff, met: zc?.met ?? false, overflow: zc?.overflow ?? 0,
      planned: (projected?.zones[z.id]?.counted ?? 0) - acq,
      subShort: zc?.subShort ?? false, subUnverified: zc?.subUnverified ?? false,
    };
  });

  const shortRows = zoneRows.filter((r) => !r.met).sort((a, b) => b.diff - a.diff);
  const unverifiedCount = zoneRows.filter((r) => r.subUnverified).length;
  const totalAcquired = calc?.total ?? 0;
  const remaining = Math.max(0, master.totalRequired - totalAcquired);
  const pct = Math.min(100, Math.round((totalAcquired / master.totalRequired) * 100));
  const projPct = Math.min(100, Math.round(((projected?.total ?? 0) / master.totalRequired) * 100));

  // 記録の追加・状態変更 → どの区分に何単位入ったかを表示
  const zoneLabel = (id: string) => master.zones.find((z) => z.id === id)?.nameJa ?? id;
  function applyRecords(next: GradRecord[], subject: string, status: RecordStatus) {
    setRecords(next);
    if (!isCommerce) {
      // 他学部: どの区分に何単位入ったかだけ出す（区分の判定は ZoneDiagnosis が手入力と合わせて行う）
      const rec = next.filter((r) => r.ctx === recCtx).find((r) => r.name === subject);
      if (status === "inProgress") setDelta(`${subject}：${t("grad.rec.deltaPlanned")}`);
      else if (status === "failed" || !rec) setDelta(`${subject}：${t("grad.rec.deltaNone")}`);
      else setDelta(`${subject} → ${zoneLabelAny(rec.zone)} +${rec.units}`);
      return;
    }
    const before = calcGrad(master, baseline, ctxRecords, courseId, false);
    const after = calcGrad(master, baseline, next.filter((r) => r.ctx === recCtx), courseId, false);
    const ds = diffZones(before, after);
    if (status === "inProgress") {
      setDelta(`${subject}：${t("grad.rec.deltaPlanned")}`);
    } else if (ds.length === 0) {
      setDelta(status === "failed" ? `${subject}：${t("grad.rec.deltaNone")}` : `${subject}：${t("grad.rec.deltaNoChange")}`);
    } else {
      const parts = ds.map((d) => {
        const sign = d.after > d.before ? "+" : "";
        const met = d.after >= d.min ? ` ${t("grad.met")}` : "";
        return `${zoneLabel(d.zoneId)} ${sign}${d.after - d.before}（${d.before}→${d.after}/${d.min}${met}）`;
      });
      setDelta(`${subject} → ${parts.join(" / ")}`);
    }
  }
  // 区分名（商学部は master、他学部は便覧の区分）
  const zoneLabelAny = (id: string) =>
    (isCommerce ? master.zones : resolvedZones?.zones ?? []).find((z) => z.id === id)?.nameJa ?? id;
  function addRecord(r: Omit<GradRecord, "id" | "createdAt">) {
    const rec: GradRecord = {
      ...r, ...(recCtx ? { ctx: recCtx } : {}),
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, createdAt: Date.now(),
    };
    applyRecords([...records, rec], r.name, r.status);
  }
  function setRecordStatus(id: string, status: RecordStatus) {
    const target = records.find((r) => r.id === id);
    if (!target || target.status === status) return;
    applyRecords(records.map((r) => (r.id === id ? { ...r, status } : r)), target.name, status);
  }
  function toggleOwn(id: string) {
    setRecords(records.map((r) => (r.id === id ? { ...r, ownCourseManual: !r.ownCourseManual } : r)));
  }
  function deleteRecord(id: string) {
    const target = records.find((r) => r.id === id);
    setRecords(records.filter((r) => r.id !== id));
    if (target) setDelta(`${target.name}：${t("grad.rec.deltaDeleted")}`);
  }

  // 時間割の候補のうち、まだ記録していないもの（同じ学期・同じ科目名で判定）
  const recordedKeys = new Set(ctxRecords.map((r) => `${r.name}|${r.semesterKey ?? ""}`));
  const suggestions = ttSubjects.filter((s) => !recordedKeys.has(`${s.name}|${s.semesterKey}`));

  function goBack() {
    router.canGoBack() ? router.back() : router.replace("/(tabs)");
  }

  // ヘッダーの基準ラベル（学部×入学年度）。
  const commerceBandLabel = GRAD_MASTERS[masterIdx]?.labelJa ?? "";
  const scopeLabel = selFaculty
    ? `${facultyName(selFaculty.nameJa, language)} · ${isCommerce ? commerceBandLabel : selBand?.labelJa ?? ""}`
    : t("grad.scope");

  // 学部セレクタ（共通）。
  const facultyChips = (
    <>
      <Text style={styles.sectionLabel}>{t("grad.facultyLabel")}</Text>
      <View style={styles.chipWrap}>
        {FACULTIES.map((f) => {
          const on = f.id === facultyId;
          return (
            <TouchableOpacity
              key={f.id}
              style={[styles.courseChip, on && styles.courseChipOn]}
              onPress={() => {
                facultyPinnedRef.current = true;
                skipDeptResetRef.current = false; // 手動変更では必ず学科を既定化する
                setFacultyId(f.id);
                setSettingsOpen(true); // 選んだ直後に畳まない（入学年度・学年も続けて選ぶため）
              }}
            >
              <Text style={[styles.courseChipText, on && styles.courseChipTextOn]}>{facultyName(f.nameJa, language)}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </>
  );

  // 学科・在籍区分・入学年度（選択中の学部に応じて）。
  const deptList = !isCommerce ? (selBand?.byDepartment ?? selFaculty?.canDepartments ?? null) : null;
  const selectorsBlock = selFaculty ? (
    <>
      {/* 入学年度（バンド） */}
      {isCommerce ? (
        <>
          <Text style={styles.sectionLabel}>{t("grad.bandLabel")}</Text>
          <View style={styles.seg}>
            {GRAD_MASTERS.map((m, i) => (
              <TouchableOpacity
                key={m.key}
                style={[styles.segBtn, masterIdx === i && styles.segBtnOn]}
                onPress={() => { setMasterIdx(i); setBandKey(m.key); }}
              >
                <Text style={[styles.segText, masterIdx === i && styles.segTextOn]}>{m.labelJa}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </>
      ) : selFaculty.bands.length > 1 ? (
        <>
          <Text style={styles.sectionLabel}>{t("grad.bandLabel")}</Text>
          <View style={styles.seg}>
            {selFaculty.bands.map((b) => (
              <TouchableOpacity
                key={b.key}
                style={[styles.segBtn, selBand?.key === b.key && styles.segBtnOn]}
                onPress={() => setBandKey(b.key)}
              >
                <Text style={[styles.segText, selBand?.key === b.key && styles.segTextOn]}>{b.labelJa}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </>
      ) : null}

      {/* 現在の学年（基幹科目の自/他判定・CANの学年フィルタに使う）。
          入学年度の隣に置く — 下のCANセクションにあると見つけられないため。 */}
      <Text style={styles.miniLabel}>{t("grad.gradeLabel")}</Text>
      <View style={styles.seg}>
        {GRADES.map((g) => (
          <TouchableOpacity
            key={g}
            style={[styles.segBtn, grade === g && styles.segBtnOn]}
            onPress={() => setGrade(g)}
          >
            <Text style={[styles.segText, grade === g && styles.segTextOn]}>{g}年</Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* 学科・専攻 */}
      {deptList ? (
        <>
          <Text style={styles.miniLabel}>{selFaculty.deptLabel ?? t("grad.deptLabelDefault")}</Text>
          <View style={styles.chipWrap}>
            {deptList.map((d) => {
              const on = d.id === deptId;
              return (
                <TouchableOpacity
                  key={d.id}
                  style={[styles.courseChip, on && styles.courseChipOn]}
                  onPress={() => setDeptId(d.id)}
                >
                  <Text style={[styles.courseChipText, on && styles.courseChipTextOn]}>{d.nameJa}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </>
      ) : null}

      {/* 在籍区分（留学生で要件が変わる学部のみ） */}
      {!isCommerce && selFaculty.residencyVariable ? (
        <>
          <Text style={styles.miniLabel}>{t("grad.residencyLabel")}</Text>
          <View style={styles.seg}>
            <TouchableOpacity
              style={[styles.segBtn, isRyugakusei && styles.segBtnOn]}
              onPress={() => setIsRyugakusei(true)}
            >
              <Text style={[styles.segText, isRyugakusei && styles.segTextOn]}>{t("grad.residencyRyu")}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.segBtn, !isRyugakusei && styles.segBtnOn]}
              onPress={() => setIsRyugakusei(false)}
            >
              <Text style={[styles.segText, !isRyugakusei && styles.segTextOn]}>{t("grad.residencyDom")}</Text>
            </TouchableOpacity>
          </View>
        </>
      ) : null}
    </>
  ) : null;

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <HeaderBackButton onPress={goBack} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{t("grad.title")}</Text>
          <Text style={styles.subtitle}>{scopeLabel}</Text>
        </View>
        <View style={styles.expBadge}><Text style={styles.expBadgeText}>{t("grad.experiment")}</Text></View>
      </View>

      {blocked ? (
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: 40 + insets.bottom }]}>
          <View style={styles.soonCard}>
            <Ionicons name="construct-outline" style={styles.soonIcon} />
            <Text style={styles.soonTitle}>{t("grad.soonTitle")}</Text>
            <Text style={styles.soonBody}>
              {coverage === "overseas"
                ? t("grad.soonOverseas")
                : coverage === "noschool"
                ? t("grad.soonNoSchool")
                : coverage === "school"
                ? t("grad.soonSchool")
                : t("grad.soonFaculty")}
            </Text>
            <View style={styles.soonSupported}>
              <Text style={styles.soonSupportedText}>{t("grad.soonSupported")}</Text>
            </View>
            <Text style={styles.soonNote}>{t("grad.soonNote")}</Text>
            <TouchableOpacity style={styles.soonBrowse} onPress={() => setOverride(true)}>
              <Text style={styles.soonBrowseText}>{t("grad.soonBrowse")}</Text>
            </TouchableOpacity>
          </View>

          {/* 便覧を送ってください（学内限定で手に入りにくいので、その学校の学生に頼む — COLLAB §10-2）。
              学校が未設定の人は先に学校を選んでもらうので出さない */}
          {coverage === "school" && (
            <View style={styles.binranCard}>
              <Ionicons name="book-outline" style={styles.binranIcon} />
              <Text style={styles.binranTitle}>{t("grad.binranTitle")}</Text>
              <Text style={styles.binranBody}>{t("grad.binranBody")}</Text>
              <TouchableOpacity style={styles.binranButton} onPress={sendBinranMail}>
                <Ionicons name="mail-outline" size={16} color="#fff" />
                <Text style={styles.binranButtonText}>{t("grad.binranMail")}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.binranSub} onPress={() => router.push("/contact")}>
                <Text style={styles.binranSubText}>{t("grad.binranContact")}</Text>
              </TouchableOpacity>
              <Text style={styles.binranNote}>{t("grad.binranPrivacy")}</Text>
            </View>
          )}
        </ScrollView>
      ) : (
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: 40 + insets.bottom }]}>
        {/* 学部・入学年度・学科・在籍区分セレクタ（全学部共通）。決まっていれば要約1行に畳む（I-6） */}
        {selFaculty && !settingsOpen ? (
          <TouchableOpacity style={styles.settingsSummary} onPress={() => setSettingsOpen(true)} activeOpacity={0.7}>
            <View style={{ flex: 1 }}>
              <Text style={styles.settingsSummaryTitle} numberOfLines={1}>{facultyName(selFaculty.nameJa, language)}</Text>
              <Text style={styles.settingsSummaryText} numberOfLines={2}>
                {[
                  isCommerce ? commerceBandLabel : selBand?.labelJa,
                  `${grade}${t("timetable.yearSuffix")}`,
                  deptList?.find((d) => d.id === deptId)?.nameJa,
                  !isCommerce && selFaculty.residencyVariable
                    ? t(isRyugakusei ? "grad.residencyRyu" : "grad.residencyDom")
                    : null,
                ].filter(Boolean).join(" · ")}
              </Text>
            </View>
            <Text style={styles.settingsChange}>{t("grad.settingsChange")}</Text>
            <Ionicons name="chevron-down" size={16} color={theme.primary} />
          </TouchableOpacity>
        ) : (
          <>
            {facultyChips}
            {selectorsBlock}
            {selFaculty ? (
              <TouchableOpacity style={styles.settingsClose} onPress={() => setSettingsOpen(false)}>
                <Text style={styles.settingsChange}>{t("grad.settingsClose")}</Text>
                <Ionicons name="chevron-up" size={16} color={theme.primary} />
              </TouchableOpacity>
            ) : null}
          </>
        )}

        {/* 講義検索へ（I-3）: 足りない区分を見ながらそのまま授業を探して時間割に入れる。学部を引き継ぐ */}
        {selFaculty ? (
          <TouchableOpacity
            style={styles.searchCta}
            onPress={() =>
              router.push(
                `/course-search?year=${getCurrentAcademicYear()}&semester=${getCurrentSemester()}` +
                `&dept=${encodeURIComponent(selFaculty.nameJa)}`
              )
            }
            accessibilityRole="button"
          >
            <Ionicons name="search-outline" size={15} color={theme.primary} />
            <Text style={styles.searchCtaText}>{t("grad.searchCourses")}</Text>
          </TouchableOpacity>
        ) : null}

        {/* 学部未選択（プロフィールの学部から推定できなかった場合） */}
        {!selFaculty ? (
          <View style={styles.canPrompt}>
            <Text style={styles.canPromptText}>{t("grad.pickFaculty")}</Text>
          </View>
        ) : null}

        {/* 区分のみ診断（商学部以外の9学部） */}
        {selFaculty && !isCommerce && resolvedZones ? (
          <>
            <Text style={styles.zonesIntro}>{t("grad.zonesIntro")}</Text>
            <ZoneDiagnosis
              theme={theme}
              t={t}
              master={resolvedZones}
              baseline={zoneShown}
              onStep={stepZone}
              hasAllocation={!!allocCourses}
            />

            {/* 修得記録（2026-11-30〜 商学部以外も）: 時間割の科目を「取得済」にすると配当表の区分に入る。
                表に無い科目は区分を選んで追加。手入力（＋/−）は過去ぶんの合計用としてそのまま */}
            <GradRecords
              theme={theme}
              t={t}
              zones={resolvedZones.zones.map((z) => ({ id: z.id, nameJa: z.nameJa }))}
              extraZoneNames={canZones}
              records={ctxRecords}
              suggestions={suggestions}
              timetableState={ttState}
              classify={zoneClassify}
              delta={delta}
              onAdd={addRecord}
              onStatus={setRecordStatus}
              onDelete={deleteRecord}
              canToggleOwn={() => false}
              onToggleOwn={toggleOwn}
              exportBackup={() => serializeGradState({ version: 2, records, baseline, courseId, zoneBaselines, ui: uiState })}
              importBackup={importBackup}
            />

            {/* 必修科目（配当表の必修を整備済みの学部のみ） */}
            {requiredCourses ? (
              <RequiredCourses
                theme={theme}
                t={t}
                courses={requiredCourses}
                zones={resolvedZones.zones.map((z) => ({ id: z.id, nameJa: z.nameJa }))}
              />
            ) : null}

            {/* CAN — これから履修できる科目（配当表が整備済みの学科のみ） */}
            {allocCourses ? (
              <>
                <Text style={styles.canHeading}>{t("grad.canHeading")}</Text>
                <AllocationCAN
                  theme={theme}
                  t={t}
                  courses={allocCourses}
                  grade={grade}
                  gakkaFilter={gakkaFilter}
                  zones={canZones}
                />
              </>
            ) : null}

            <View style={styles.disclaimer}>
              <Text style={styles.disclaimerText}>{t("grad.disclaimer")}</Text>
            </View>
          </>
        ) : null}

        {/* 商学部（配当表まで整備済みの従来エンジン）。calc は商学部のときだけ作られる */}
        {isCommerce && calc && projected ? (
        <>
        {/* 自コース（基幹科目の自/他判定・CAN候補に使う） */}
        <Text style={styles.miniLabel}>{t("grad.courseLabel")}</Text>
        <View style={styles.chipWrap}>
          {COURSES_2021.map((c) => {
            const on = c.id === courseId;
            return (
              <TouchableOpacity
                key={c.id}
                style={[styles.courseChip, on && styles.courseChipOn]}
                onPress={() => setCourseId(on ? null : (c.id as CourseId))}
              >
                <Text style={[styles.courseChipText, on && styles.courseChipTextOn]}>{c.nameJa}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* サマリー */}
        <View style={styles.summary}>
          <View style={styles.summaryTop}>
            <Text style={styles.summaryLabel}>{t("grad.summaryLabel")}</Text>
            <Text style={styles.summaryNum}>
              <Text style={styles.summaryBig}>{totalAcquired}</Text> / {master.totalRequired} {t("grad.unit")}
            </Text>
          </View>
          <View style={styles.summaryBar}>
            <View style={[styles.summaryBarPlan, { width: `${projPct}%` }]} />
            <View style={[styles.summaryBarFill, { width: `${pct}%` }]} />
          </View>
          <Text style={styles.summaryHint}>
            {t("grad.remaining")}: {remaining} {t("grad.unit")} · {t("grad.short")}: {shortRows.length}/{master.zones.length}
          </Text>
          {projected.total > totalAcquired ? (
            <Text style={styles.summaryPlan}>
              {t("grad.rec.projected")}: {projected.total} / {master.totalRequired} {t("grad.unit")}
            </Text>
          ) : null}
        </View>

        {/* 不足している区分（最重要ビュー） */}
        {shortRows.length === 0 ? (
          <View style={styles.allMet}>
            <Text style={styles.allMetText}>{t("grad.allMet")}</Text>
            {unverifiedCount > 0 ? <Text style={styles.allMetNote}>{t("grad.rec.allMetUnverified")}</Text> : null}
          </View>
        ) : (
          <View style={styles.shortCard}>
            <Text style={styles.shortHeading}>
              {t("grad.shortHeading")} · {shortRows.length}
            </Text>
            <Text style={styles.shortIntro}>{t("grad.shortIntro")}</Text>
            {shortRows.map((r) => (
              <View key={r.zone.id} style={styles.shortItem}>
                <View style={styles.shortItemTop}>
                  <Text style={styles.shortName}>{r.zone.nameJa}</Text>
                  <View style={styles.shortBadge}>
                    <Text style={styles.shortBadgeText}>
                      {r.diff > 0 ? `${t("grad.shortByPrefix")} ${r.diff} ${t("grad.unit")}` : t("grad.rec.subShortBadge")}
                    </Text>
                  </View>
                </View>
                <Text style={styles.shortNum}>
                  {r.acq} / {r.zone.minUnits} {t("grad.unit")}
                </Text>
                {r.subShort ? (
                  <Text style={styles.shortHint}>
                    {r.zone.id === "sogo"
                      ? `${t("grad.rec.subBunka")} ${calc.sogoSubs.bunka}/4 · ${t("grad.rec.subChiiki")} ${calc.sogoSubs.chiiki}/4 · ${t("grad.rec.subNingen")} ${calc.sogoSubs.ningen}/4`
                      : `${t("grad.rec.ownCourse")} ${calc.ownCourse ?? 0}/${GRAD_SUB_MINS.ownCourse} · ${eigoLabel} ${calc.eigo}/${GRAD_SUB_MINS.eigo}`}
                  </Text>
                ) : null}
                {r.zone.hintJa ? <Text style={styles.shortHint}>{r.zone.hintJa}</Text> : null}
              </View>
            ))}
          </View>
        )}

        {/* 修得記録（時間割候補・手動追加・一覧） */}
        <GradRecords
          theme={theme}
          t={t}
          zones={master.zones.map((z) => ({ id: z.id, nameJa: z.nameJa }))}
          records={ctxRecords}
          suggestions={suggestions}
          timetableState={ttState}
          classify={classify}
          delta={delta}
          onAdd={addRecord}
          onStatus={setRecordStatus}
          onDelete={deleteRecord}
          canToggleOwn={(r) => canToggleOwnCourse(r, allocKey)}
          onToggleOwn={toggleOwn}
          exportBackup={() => serializeGradState({ version: 2, records, baseline, courseId, zoneBaselines, ui: uiState })}
          importBackup={importBackup}
        />

        {/* 区分別ゲージ（記録していない過去分は ＋/− で成績表の合計を入力） */}
        <Text style={styles.inputHeading}>{t("grad.inputHeading")}</Text>
        <Text style={styles.stepHint}>{t("grad.stepHint")}</Text>
        {zoneRows.map((r) => {
          const z = r.zone;
          const w = Math.min(100, Math.round((r.acq / z.minUnits) * 100));
          return (
            <View key={z.id} style={styles.zone}>
              <View style={styles.zoneTop}>
                <Text style={styles.zoneName}>{z.nameJa}</Text>
                <View style={[styles.chip, r.met ? styles.chipOk : styles.chipShort]}>
                  <Text style={[styles.chipText, r.met ? styles.chipTextOk : styles.chipTextShort]}>
                    {r.met ? t("grad.met") : t("grad.short")}
                  </Text>
                </View>
              </View>
              <View style={styles.zoneBar}>
                {r.planned > 0 ? (
                  <View
                    style={[
                      styles.zoneBarPlan,
                      { width: `${Math.min(100, Math.round(((r.acq + r.planned) / z.minUnits) * 100))}%` },
                    ]}
                  />
                ) : null}
                <View
                  style={[
                    styles.zoneBarFill,
                    { width: `${w}%`, backgroundColor: r.met ? theme.success : theme.accent },
                  ]}
                />
              </View>
              <View style={styles.zoneBottom}>
                <Text style={styles.zoneNum}>
                  {r.acq} / {z.minUnits} {t("grad.unit")}
                </Text>
                <View style={styles.stepper}>
                  <TouchableOpacity style={styles.stepBtn} onPress={() => step(z.id, -1)}>
                    <Text style={styles.stepBtnText}>−</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.stepBtn} onPress={() => step(z.id, 1)}>
                    <Text style={styles.stepBtnText}>＋</Text>
                  </TouchableOpacity>
                </View>
              </View>
              {r.planned > 0 ? (
                <Text style={styles.zoneSub}>{t("grad.rec.inProgress")} +{r.planned}</Text>
              ) : null}
              {r.overflow > 0 ? (
                <Text style={styles.zoneSub}>
                  {freeZoneNameJa
                    ? `${t("grad.rec.overflow")} ${freeZoneNameJa}`
                    : t("grad.rec.overflowNoFree")}{" "}
                  {r.overflow} {t("grad.unit")}
                </Text>
              ) : null}
              {z.id === "kikan" ? (
                <Text style={styles.zoneSub}>
                  {calc.ownCourse == null
                    ? t("grad.rec.ownCoursePrompt")
                    : `${t("grad.rec.ownCourse")} ${calc.ownCourse}/${GRAD_SUB_MINS.ownCourse} · ${eigoLabel} ${calc.eigo}/${GRAD_SUB_MINS.eigo}`}
                </Text>
              ) : null}
              {r.subUnverified && !(z.id === "kikan" && calc.ownCourse == null) ? (
                <Text style={styles.zoneSubWarn}>{t("grad.rec.subUnverified")}</Text>
              ) : null}
              {z.id === "sogo" ? (
                <Text style={styles.zoneSub}>
                  {t("grad.rec.subBunka")} {calc.sogoSubs.bunka}/4 · {t("grad.rec.subChiiki")} {calc.sogoSubs.chiiki}/4 · {t("grad.rec.subNingen")} {calc.sogoSubs.ningen}/4
                </Text>
              ) : null}
            </View>
          );
        })}

        {/* CAN — これから履修できる科目（参考） */}
        <Text style={styles.canHeading}>{t("grad.canHeading")}</Text>
        <Text style={styles.canIntro}>{t("grad.canIntro")}</Text>


        {selectedCourse ? (
          <View style={styles.canCard}>
            <View style={styles.canCardTop}>
              <Text style={styles.canCardTitle}>{selectedCourse.nameJa}</Text>
              <View style={styles.canCountBadge}>
                <Text style={styles.canCountText}>{t("grad.canCount")} {selectedCourse.subjects.length}</Text>
              </View>
            </View>
            <Text style={styles.canYearNote}>{t("grad.canYearNote")}</Text>
            {gradeLocked ? (
              <View style={styles.lockRow}>
                <Text style={styles.lockText}>{t("grad.canGradeLock")}</Text>
              </View>
            ) : null}
            <View style={styles.subjWrap}>
              {selectedCourse.subjects.map((s) => {
                const y3 = YEAR3_ONLY.includes(s);
                return (
                  <View key={s} style={[styles.subjChip, gradeLocked && styles.subjChipDim]}>
                    <Text style={[styles.subjText, gradeLocked && styles.subjTextDim]}>{s}</Text>
                    {y3 ? <Text style={styles.subjYear}>3年</Text> : null}
                  </View>
                );
              })}
            </View>
          </View>
        ) : (
          <View style={styles.canPrompt}>
            <Text style={styles.canPromptText}>{t("grad.coursePromptUp")}</Text>
          </View>
        )}

        {/* 履修のルール。メディア授業(〔M〕)の60単位上限は記録から集計して出す */}
        <Text style={styles.rulesHeading}>{t("grad.rulesHeading")}</Text>
        {[
          { text: t("grad.ruleCap"), over: false },
          {
            text:
              `${t("grad.ruleMedia")}\n${t("grad.ruleMediaNow")}: ${calc.media} / ${MEDIA_CAP} ${t("grad.unit")}` +
              (projected.media > calc.media ? `（${t("grad.rec.inProgress")} +${projected.media - calc.media}）` : ""),
            over: calc.media > MEDIA_CAP,
          },
          { text: t("grad.ruleFree"), over: false },
        ].map((r, i) => (
          <View key={i} style={[styles.ruleCard, r.over && styles.ruleCardWarn]}>
            <Text style={[styles.ruleDot, r.over && styles.ruleTextWarn]}>•</Text>
            <Text style={[styles.ruleText, r.over && styles.ruleTextWarn]}>{r.text}</Text>
          </View>
        ))}
        {calc.media > MEDIA_CAP ? (
          <View style={styles.mediaWarnCard}>
            <Text style={styles.mediaWarnTitle}>
              {t("grad.ruleMediaOver")} +{calc.media - MEDIA_CAP} {t("grad.unit")}
            </Text>
            <Text style={styles.mediaWarnText}>{t("grad.ruleMediaOverNote")}</Text>
          </View>
        ) : projected.media > MEDIA_CAP ? (
          <View style={styles.mediaWarnCard}>
            <Text style={styles.mediaWarnText}>{t("grad.ruleMediaProjOver")}</Text>
          </View>
        ) : null}
        {calc.media > 0 || projected.media > 0 ? (
          <Text style={styles.mediaMarkNote}>{t("grad.ruleMediaMark")}</Text>
        ) : null}

        <View style={styles.disclaimer}>
          <Text style={styles.disclaimerText}>{t("grad.disclaimer")}</Text>
        </View>
        </>
        ) : null}
      </ScrollView>
      )}
    </View>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.background },
    header: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 16,
      paddingTop: 12,
      paddingBottom: 10,
    },
    title: { fontSize: 17, fontWeight: "700", color: theme.textPrimary },
    subtitle: { fontSize: 11, color: theme.textSecondary, marginTop: 1 },
    expBadge: {
      backgroundColor: theme.accent + "22", borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3,
    },
    expBadgeText: { fontSize: 10, fontWeight: "700", color: theme.accent },

    content: { paddingHorizontal: 16 },
    sectionLabel: { fontSize: 12, color: theme.textSecondary, fontWeight: "700", marginTop: 8, marginBottom: 6 },
    settingsSummary: {
      flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8,
      backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, borderRadius: 12,
      paddingHorizontal: 14, paddingVertical: 11,
    },
    settingsSummaryTitle: { fontSize: 14, fontWeight: "800", color: theme.textPrimary },
    settingsSummaryText: { fontSize: 12, color: theme.textSecondary, marginTop: 2, lineHeight: 17 },
    settingsChange: { fontSize: 12.5, fontWeight: "700", color: theme.primary },
    settingsClose: { flexDirection: "row", alignItems: "center", alignSelf: "flex-end", gap: 4, marginTop: 10, paddingVertical: 4 },
    searchCta: {
      flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 10,
      borderWidth: 1, borderColor: theme.primary + "55", backgroundColor: theme.primary + "10",
      borderRadius: 10, paddingVertical: 10,
    },
    searchCtaText: { fontSize: 13, fontWeight: "700", color: theme.primary },
    zonesIntro: { fontSize: 11.5, color: theme.textSecondary, marginTop: 14, lineHeight: 16 },

    seg: {
      flexDirection: "row", backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border,
      borderRadius: 10, padding: 3, gap: 3,
    },
    segBtn: { flex: 1, paddingVertical: 8, borderRadius: 7, alignItems: "center" },
    segBtnOn: { backgroundColor: theme.primary },
    segText: { fontSize: 12, fontWeight: "700", color: theme.textSecondary },
    segTextOn: { color: "#fff" },

    summary: {
      backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, borderRadius: 14,
      padding: 16, marginTop: 14,
    },
    summaryTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", marginBottom: 10 },
    summaryLabel: { fontSize: 13, color: theme.textSecondary, fontWeight: "700" },
    summaryNum: { fontSize: 13, color: theme.textSecondary },
    summaryBig: { fontSize: 22, fontWeight: "800", color: theme.textPrimary },
    summaryBar: { height: 10, borderRadius: 6, backgroundColor: theme.border, overflow: "hidden" },
    summaryBarFill: { position: "absolute", left: 0, top: 0, bottom: 0, backgroundColor: theme.primary },
    summaryBarPlan: { position: "absolute", left: 0, top: 0, bottom: 0, backgroundColor: theme.primary + "44" },
    summaryPlan: { fontSize: 12, color: theme.primary, marginTop: 4, fontWeight: "700" },
    summaryHint: { fontSize: 12, color: theme.textSecondary, marginTop: 8 },

    // 不足カード（最重要）
    shortCard: {
      backgroundColor: theme.accent + "12", borderWidth: 1, borderColor: theme.accent + "44",
      borderRadius: 14, padding: 14, marginTop: 14,
    },
    shortHeading: { fontSize: 14, fontWeight: "800", color: theme.accent },
    shortIntro: { fontSize: 11.5, color: theme.textSecondary, marginTop: 3, marginBottom: 10, lineHeight: 16 },
    shortItem: {
      backgroundColor: theme.card, borderRadius: 10, borderWidth: 1, borderColor: theme.border,
      padding: 11, marginTop: 8,
    },
    shortItemTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    shortName: { fontSize: 13.5, fontWeight: "700", color: theme.textPrimary, flex: 1, paddingRight: 8 },
    shortBadge: { backgroundColor: theme.accent, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
    shortBadgeText: { fontSize: 11.5, fontWeight: "800", color: "#fff" },
    shortNum: { fontSize: 12, color: theme.textSecondary, fontWeight: "600", marginTop: 5 },
    shortHint: { fontSize: 11, color: theme.textSecondary, marginTop: 4, lineHeight: 16 },

    // 全区分達成
    allMet: {
      backgroundColor: theme.success + "16", borderWidth: 1, borderColor: theme.success + "44",
      borderRadius: 14, padding: 16, marginTop: 14, alignItems: "center",
    },
    allMetText: { fontSize: 13.5, fontWeight: "800", color: theme.success, textAlign: "center" },

    inputHeading: { fontSize: 13, color: theme.textPrimary, fontWeight: "800", marginTop: 22 },
    stepHint: { fontSize: 11, color: theme.textSecondary, marginTop: 4, marginBottom: 6 },

    zone: {
      backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, borderRadius: 12,
      padding: 12, marginTop: 8,
    },
    zoneTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 },
    zoneName: { fontSize: 13.5, fontWeight: "700", color: theme.textPrimary, flex: 1 },
    chip: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 2 },
    chipOk: { backgroundColor: theme.success + "22" },
    chipShort: { backgroundColor: theme.accent + "22" },
    chipText: { fontSize: 10.5, fontWeight: "700" },
    chipTextOk: { color: theme.success },
    chipTextShort: { color: theme.accent },
    zoneBar: { height: 8, borderRadius: 5, backgroundColor: theme.border, overflow: "hidden" },
    zoneBarFill: { position: "absolute", left: 0, top: 0, bottom: 0 },
    zoneBarPlan: { position: "absolute", left: 0, top: 0, bottom: 0, backgroundColor: theme.primary + "44" },
    zoneSub: { fontSize: 11, color: theme.textSecondary, marginTop: 5 },
    zoneSubWarn: { fontSize: 11, color: theme.accent, marginTop: 5, fontWeight: "700" },
    allMetNote: { fontSize: 11.5, color: theme.textSecondary, marginTop: 6, textAlign: "center" },
    zoneBottom: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 8 },
    zoneNum: { fontSize: 12.5, color: theme.textSecondary, fontWeight: "600" },
    stepper: { flexDirection: "row", gap: 8 },
    stepBtn: {
      width: 30, height: 30, borderRadius: 8, backgroundColor: theme.background,
      borderWidth: 1, borderColor: theme.border, justifyContent: "center", alignItems: "center",
    },
    stepBtnText: { fontSize: 16, fontWeight: "700", color: theme.primary },

    // CAN セクション
    canHeading: { fontSize: 13, color: theme.textPrimary, fontWeight: "800", marginTop: 26 },
    canIntro: { fontSize: 11.5, color: theme.textSecondary, marginTop: 4, lineHeight: 16 },
    miniLabel: { fontSize: 12, color: theme.textSecondary, fontWeight: "700", marginTop: 14, marginBottom: 6 },

    chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
    courseChip: {
      paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999,
      backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border,
    },
    courseChipOn: { backgroundColor: theme.primary, borderColor: theme.primary },
    courseChipText: { fontSize: 12, fontWeight: "700", color: theme.textSecondary },
    courseChipTextOn: { color: "#fff" },

    canPrompt: {
      backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, borderStyle: "dashed",
      borderRadius: 12, padding: 16, marginTop: 12, alignItems: "center",
    },
    canPromptText: { fontSize: 12, color: theme.textSecondary, textAlign: "center" },

    canCard: {
      backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, borderRadius: 14,
      padding: 14, marginTop: 12,
    },
    canCardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    canCardTitle: { fontSize: 14, fontWeight: "800", color: theme.textPrimary, flex: 1, paddingRight: 8 },
    canCountBadge: { backgroundColor: theme.primary + "1E", borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
    canCountText: { fontSize: 11, fontWeight: "800", color: theme.primary },
    canYearNote: { fontSize: 11, color: theme.textSecondary, marginTop: 6, lineHeight: 16 },
    lockRow: { backgroundColor: theme.accent + "16", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7, marginTop: 8 },
    lockText: { fontSize: 11.5, fontWeight: "700", color: theme.accent },

    subjWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 12 },
    subjChip: {
      flexDirection: "row", alignItems: "center", gap: 4,
      backgroundColor: theme.background, borderWidth: 1, borderColor: theme.border,
      borderRadius: 8, paddingHorizontal: 9, paddingVertical: 6,
    },
    subjChipDim: { opacity: 0.5 },
    subjText: { fontSize: 11.5, color: theme.textPrimary, fontWeight: "600" },
    subjTextDim: { color: theme.textSecondary },
    subjYear: { fontSize: 9.5, color: theme.primary, fontWeight: "800" },

    rulesHeading: { fontSize: 12.5, color: theme.textPrimary, fontWeight: "800", marginTop: 22, marginBottom: 6 },
    ruleCard: {
      flexDirection: "row", gap: 8, backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border,
      borderRadius: 10, padding: 11, marginTop: 7,
    },
    ruleDot: { fontSize: 13, color: theme.primary, fontWeight: "800", lineHeight: 18 },
    ruleText: { flex: 1, fontSize: 11.5, color: theme.textSecondary, lineHeight: 17 },
    ruleCardWarn: { borderColor: theme.accent },
    ruleTextWarn: { color: theme.accent, fontWeight: "700" },
    mediaWarnCard: {
      backgroundColor: theme.card, borderWidth: 1, borderColor: theme.accent,
      borderRadius: 10, padding: 11, marginTop: 7,
    },
    mediaWarnTitle: { fontSize: 12, color: theme.accent, fontWeight: "800", marginBottom: 3 },
    mediaWarnText: { fontSize: 11.5, color: theme.textSecondary, lineHeight: 17 },
    mediaMarkNote: { fontSize: 10.5, color: theme.textSecondary, marginTop: 6 },

    // 準備中(ゲート)
    soonCard: {
      backgroundColor: theme.card, borderWidth: 1, borderColor: theme.border, borderRadius: 16,
      padding: 22, marginTop: 20, alignItems: "center",
    },
    soonIcon: { fontSize: 34, marginBottom: 10, color: theme.textSecondary },
    soonTitle: { fontSize: 16, fontWeight: "800", color: theme.textPrimary },
    soonBody: { fontSize: 13, color: theme.textSecondary, marginTop: 8, textAlign: "center", lineHeight: 19 },
    soonSupported: {
      backgroundColor: theme.primary + "1A", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, marginTop: 16,
    },
    soonSupportedText: { fontSize: 12, fontWeight: "700", color: theme.primary, textAlign: "center" },
    soonNote: { fontSize: 11, color: theme.textSecondary, marginTop: 12, textAlign: "center" },
    soonBrowse: {
      marginTop: 18, borderRadius: 10, borderWidth: 1, borderColor: theme.border,
      paddingHorizontal: 16, paddingVertical: 11,
    },
    soonBrowseText: { fontSize: 12.5, fontWeight: "700", color: theme.textSecondary },

    // 便覧を送ってください
    binranCard: {
      backgroundColor: theme.primary + "12", borderWidth: 1, borderColor: theme.primary + "40", borderRadius: 16,
      padding: 20, marginTop: 14, alignItems: "center",
    },
    binranIcon: { fontSize: 28, marginBottom: 8, color: theme.primary },
    binranTitle: { fontSize: 15, fontWeight: "800", color: theme.textPrimary, textAlign: "center" },
    binranBody: { fontSize: 12.5, color: theme.textSecondary, marginTop: 8, textAlign: "center", lineHeight: 19 },
    binranButton: {
      flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: theme.primary, borderRadius: 10,
      paddingHorizontal: 18, paddingVertical: 11, marginTop: 16,
    },
    binranButtonText: { fontSize: 13.5, fontWeight: "800", color: "#fff" },
    binranSub: { marginTop: 10, paddingVertical: 6, paddingHorizontal: 10 },
    binranSubText: { fontSize: 12.5, fontWeight: "700", color: theme.primary },
    binranNote: { fontSize: 10.5, color: theme.textSecondary, marginTop: 10, textAlign: "center", lineHeight: 15 },

    disclaimer: {
      backgroundColor: theme.accent + "14", borderRadius: 10, padding: 12, marginTop: 18,
    },
    disclaimerText: { fontSize: 11.5, color: theme.textSecondary, lineHeight: 17 },
  });
}
