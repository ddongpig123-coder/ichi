import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  FlatList,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Keyboard,
  Modal,
  Pressable,
} from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "../src/contexts/AuthContext";
import { useTheme } from "../src/contexts/ThemeContext";
import { useI18n } from "../src/contexts/I18nContext";
import {
  departmentName,
  hasDepartmentData,
  matchDepartment,
  orderDepartments,
} from "../src/data/departments";
import {
  COURSE_SEARCH_MIN_CHARS,
  contributeCourse,
  confirmCourse,
  fetchConfirmState,
  CROWD_CONFIRM_THRESHOLD,
  type ConfirmState,
  SLOT_SEARCH_LIMIT,
  fetchReviewStats,
  type ReviewStats,
} from "../src/services/courseService";
import {
  resolveCourseDataYear,
  searchCoursesAcrossYears,
  searchCoursesBySlotAcrossYears,
} from "../src/services/courseYearService";
import { useFriends } from "../src/contexts/FriendsContext";
import { useFriendSessions, friendsTakingCourse } from "../src/hooks/useFriendSessions";
import { dayLabel } from "../src/i18n/translations";
import { Ionicons } from "@expo/vector-icons";
import { getTimetable, saveTimetableSessions } from "../src/services/timetableService";
import { getUserProfile } from "../src/services/userService";
import type { Course, Semester } from "../src/types/course";
import { lectureCodeOf } from "../src/utils/courseCode";
import { getCurrentAcademicYear } from "../src/data/semesterTimetables";
import { DAYS, PERIODS, isPlaced, type ClassSession, type Day, type Period } from "../src/types/timetable";
import type { Theme } from "../src/theme/themes";
import ScreenHeader from "../src/components/common/ScreenHeader";
import SchoolPrompt from "../src/components/common/SchoolPrompt";

// ============================================================
// 講義検索 → 時間割にワンタップ追加（Phase 1c / 10月3週）
// - 学部を選び、講義名・教員名で検索し、結果をタップすると時間割に入る。
// - 対象学期は呼び出し元（ホーム）から year / semester で受け取る。
// - 講義データ未投入の間は courseService がモックを返す（画面側は同じ形なので変更不要）。
// - 見つからない講義は従来どおり時間割のマスを直接タップして手入力する（フォールバック）。
// ============================================================

// 「同じ枠の講義」を見分けるキー。科目ナンバー（クラス）は**入れない** —
// 名前・教員・曜限まで同じで科目ナンバーだけ違う＝分反、を見つけるためのキーだから。
function slotKey(c: Course): string {
  return `${c.name}@@${c.teacher}@@${c.day}${c.period}`;
}

// 同じ講義が毎回同じ色になるよう、講義名から決定的に色を選ぶ。
function colorFor(name: string, palette: string[]): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) % 100000;
  return palette[hash % palette.length];
}

function courseToSession(course: Course, palette: string[]): ClassSession {
  return {
    id: `${Date.now()}-${course.id}`,
    day: course.day,
    period: course.period,
    name: course.name,
    teacher: course.teacher,
    room: "",
    ...(course.campus ? { campus: course.campus } : {}),
    color: colorFor(course.name, palette),
  };
}

export default function CourseSearchScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, schoolDomain: mySchool, schoolReady } = useAuth();
  const { theme } = useTheme();

  // 講義データは学校別スコープ(schools/{schoolDomain}/...)。AuthContext の実校ドメインを使う。
  // 以前は meiji.ac.jp にフォールバックしていて、学校未選択（その他）の人にも明治の学部が見えていた。
  // 未選択なら掲示板と同じく「学校を選択」導線を出す（下の早期 return）。
  const noSchool = schoolReady && !mySchool;
  const schoolDomain = mySchool ?? "";
  // ユーザーの所属学部（プロフィールの department）。学部チップの既定選択＆先頭並びに使う。
  // ※ department はプロフィールの自由入力なので、DEPARTMENTS とは id か名称(ja/ko)で照合する。
  const [myDeptRaw, setMyDeptRaw] = useState<string | null>(null);
  useEffect(() => {
    if (!user) return;
    getUserProfile(user.uid)
      .then((p) => {
        if (p?.department) setMyDeptRaw(p.department);
      })
      .catch(() => {});
  }, [user]);
  const { t, language } = useI18n();
  const styles = useMemo(() => makeStyles(theme), [theme]);

  const params = useLocalSearchParams<{ year?: string; semester?: string; dept?: string }>();
  const year = Number(params.year) || getCurrentAcademicYear();
  const semester: Semester = params.semester === "秋" ? "秋" : "春";
  const semesterKey = `${year}-${semester}`;

  const [deptId, setDeptId] = useState<string | null>(null);
  // 学部は学校ごと（1.1 S2）。プロフィールの department は自由記述のことがあるので
  // id・日本語名・韓国語名のいずれかで照合する。
  const myDept = useMemo(
    () => matchDepartment(schoolDomain, myDeptRaw),
    [schoolDomain, myDeptRaw]
  );
  // 卒業要件から来たときは、その画面で選んでいる学部を最初に選んでおく（S8 / I-3。id か名前で照合）
  const paramDept = useMemo(
    () => (params.dept ? matchDepartment(schoolDomain, params.dept) : null),
    [schoolDomain, params.dept]
  );
  // 本人の学部（卒業要件から来たときはその学部）を先頭に、残りは元の並び（学部コード順）で表示する。
  // 先頭に来ないと、横スクロールの外にあって選ばれているのが見えない
  const orderedDepartments = useMemo(
    () => orderDepartments(schoolDomain, paramDept ?? myDept),
    [schoolDomain, myDept, paramDept]
  );
  // 講義データが無い学校では学部チップを出さない（明治の学部が他校の人に見えてしまうため）。
  const deptReady = hasDepartmentData(schoolDomain);
  useEffect(() => {
    if (paramDept) setDeptId(paramDept.id);
  }, [paramDept]);
  // 既定選択は本人の学部（ユーザーが未選択で、呼び出し元の指定も無いときのみ）。
  useEffect(() => {
    if (myDept && !paramDept) setDeptId((cur) => cur ?? myDept.id);
  }, [myDept, paramDept]);
  // 新年度のシラバスが入るまでは前年度の講義データで代用する（courseYearService）。
  // 代用しているあいだだけ、画面の上に「○年度の授業を表示しています」と出す。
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
  const [keyword, setKeyword] = useState("");
  const [results, setResults] = useState<Course[]>([]);
  // 曜日・時限で絞る / 探す（S7 / I-2）。もう一度押すと解除
  const [slotDay, setSlotDay] = useState<Day | null>(null);
  const [slotPeriod, setSlotPeriod] = useState<Period | null>(null);
  // この授業を取っている友達（S7 / I-2）・星の平均（S7 / I-5）
  const { allFriends } = useFriends();
  const friendSessions = useFriendSessions(semesterKey);
  const [stats, setStats] = useState<Record<string, ReviewStats>>({});

  // 共通外国語などは同じ講義名・教員・曜限で**クラス（分反）だけが違う**講義が並ぶ。
  // そのままだと検索結果が同じ行の重複に見えるので（COLLAB-DATA-TAEHUI §4-6）、
  // 「この結果の中で区別がつかない行」にだけ講義コードを出す。
  // 常に出すと、重複していない大多数の行にコードが増えるだけになる。
  const ambiguousSlots = useMemo(() => {
    const count = new Map<string, number>();
    for (const c of results) {
      const k = slotKey(c);
      count.set(k, (count.get(k) ?? 0) + 1);
    }
    return new Set([...count].filter(([, n]) => n > 1).map(([k]) => k));
  }, [results]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  // 追加済みの講義ID（ボタン表示の切り替え用）と、追加処理中のID
  const [addedIds, setAddedIds] = useState<Set<string>>(new Set());
  const [addingId, setAddingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // クラウドソーシング: 未確認(verified:false)講義の確認状態と、講義登録モーダル
  const [confirmMap, setConfirmMap] = useState<Record<string, ConfirmState>>({});
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [regTeacher, setRegTeacher] = useState("");
  const [regDay, setRegDay] = useState<Day>("月");
  const [regPeriod, setRegPeriod] = useState<Period>(1);
  const [registering, setRegistering] = useState(false);

  // keyword state を使わず引数で検索できる版（登録直後の即時再検索に使う）
  // 連続で押したとき、遅れて返ってきた古い検索で結果・案内を上書きしない
  const searchSeq = useRef(0);
  async function runSearch(kw: string) {
    if (!deptId) {
      setNotice(t("courseSearch.selectDepartmentFirst"));
      return;
    }
    const bySlot = !kw.trim();
    if (bySlot && slotDay === null && slotPeriod === null) return;
    Keyboard.dismiss();
    setNotice(null);
    setLoading(true);
    setSearched(true);
    const seq = ++searchSeq.current;
    try {
      // 語があれば語で探して曜日・時限で絞る。語が無ければ曜日・時限そのもので探す
      // その年度の公式データがまだ無いあいだは前年度のデータも引く（courseYearService）
      const found = bySlot
        ? await searchCoursesBySlotAcrossYears({ schoolDomain, deptId, year, semester, day: slotDay, period: slotPeriod })
        : await searchCoursesAcrossYears({ schoolDomain, deptId, keyword: kw, year, semester, day: slotDay, period: slotPeriod });
      if (seq !== searchSeq.current) return;
      setResults(found);
      if (bySlot && found.length >= SLOT_SEARCH_LIMIT) setNotice(t("courseSearch.slotLimit"));
      // 未確認講義の確認状態をまとめてロード（公式=verified:true はスキップ）
      const unverified = found.filter((c) => !c.verified);
      if (unverified.length && user) {
        const entries = await Promise.all(
          unverified.map(async (c) => {
            const st = await fetchConfirmState(schoolDomain, deptId, c.id, user.uid).catch(() => null);
            return [c.id, st] as const;
          })
        );
        setConfirmMap((prev) => {
          const next = { ...prev };
          entries.forEach(([id, st]) => { if (st) next[id] = st; });
          return next;
        });
      }
    } catch (e) {
      if (seq !== searchSeq.current) return;
      console.warn("course search failed:", e);
      setResults([]);
      setNotice(t("common.error"));
    } finally {
      if (seq === searchSeq.current) setLoading(false);
    }
  }

  const handleSearch = () => runSearch(keyword);

  // 学部を選び直したら: 「先に学部を選んで」の注意は消し、入力済みの語があれば
  // その学部で検索し直す（前の学部の結果が残ったままにならないように）。
  const prevDeptRef = useRef(deptId);
  useEffect(() => {
    if (prevDeptRef.current === deptId) return;
    prevDeptRef.current = deptId;
    if (!deptId) return;
    setNotice((cur) => (cur === t("courseSearch.selectDepartmentFirst") ? null : cur));
    // 星は学部ごとの講義に付く。前の学部の星を残すと、同じ id の別の講義に付いて見える
    setStats({});
    // 語が無くても曜日・時限で探している最中なら、その学部で探し直す
    // （以前は語があるときしか探し直さず、前の学部の結果が残って、開くと「講義が見つかりません」になった）
    if (keyword.trim() || slotDay !== null || slotPeriod !== null) runSearch(keyword);
    else { searchSeq.current++; setResults([]); setSearched(false); setLoading(false); }
    // keyword は「選び直した時点の値」を使えばよい（入力のたびに検索しない）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deptId]);

  // 曜日・時限を変えたら検索し直す（語も曜日も無くなったら結果を消す）
  const prevSlotRef = useRef(`${slotDay}-${slotPeriod}`);
  useEffect(() => {
    const k = `${slotDay}-${slotPeriod}`;
    if (prevSlotRef.current === k) return;
    prevSlotRef.current = k;
    if (!deptId) return;
    if (keyword.trim() || slotDay !== null || slotPeriod !== null) runSearch(keyword);
    else {
      // 探している途中でチップを全部外したとき、遅れて返ってきた結果を出さない
      // （以前は番号を進めていなかったので、語もチップも無いのに結果だけが現れた）
      searchSeq.current++;
      setLoading(false);
      setResults([]); setSearched(false); setNotice(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slotDay, slotPeriod]);

  // 講義の詳細で評価を書いて戻ってきたら、星を読み直す（以前は戻っても古い ★ のままだった）。
  // 読み直しは fetchReviewStats のキャッシュ（10 分）を通るので、評価を書いた講義だけが実際に読まれる
  const [statsEpoch, setStatsEpoch] = useState(0);
  const statsFirstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (statsFirstFocus.current) { statsFirstFocus.current = false; return; }
      setStats({});
      setStatsEpoch((n) => n + 1);
    }, [])
  );

  // 結果の星（平均・件数）を少しずつ読む。1講義=読み取り1回。結果が変わったら古い読み込みは捨てる
  useEffect(() => {
    if (!deptId || results.length === 0) return;
    let alive = true;
    const todo = results.filter((c) => !stats[c.id]).slice(0, 60);
    (async () => {
      for (let i = 0; i < todo.length && alive; i += 6) {
        const chunk = todo.slice(i, i + 6);
        const got = await Promise.all(chunk.map((c) =>
          fetchReviewStats({ schoolDomain, deptId, courseId: c.id }).then((st) => [c.id, st] as const).catch(() => null)
        ));
        if (!alive) return;
        setStats((prev) => {
          const next = { ...prev };
          for (const g of got) if (g) next[g[0]] = g[1];
          return next;
        });
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [results, deptId, schoolDomain, statsEpoch]);

  // 実在確認（1人1回。confirms サブコレクションに create）
  async function handleConfirm(course: Course) {
    if (!user || confirmingId) return;
    setConfirmingId(course.id);
    try {
      await confirmCourse(schoolDomain, deptId!, course.id, user.uid);
      const st = await fetchConfirmState(schoolDomain, deptId!, course.id, user.uid);
      setConfirmMap((prev) => ({ ...prev, [course.id]: st }));
    } catch (e) {
      console.warn("confirm failed:", e);
      setNotice(t("courseSearch.confirmFailed"));
    } finally {
      setConfirmingId(null);
    }
  }

  // 講義登録（公式クロールに無い講義を verified:false で追加）
  async function handleRegister() {
    if (!deptId || !user) return;
    const name = keyword.trim();
    if (!name) { setNotice(t("courseSearch.registerNameRequired")); return; }
    setRegistering(true);
    try {
      await contributeCourse(
        { schoolDomain, deptId, year, semester, uid: user.uid },
        { name, teacher: regTeacher.trim(), day: regDay, period: regPeriod }
      );
      setRegisterOpen(false);
      setRegTeacher("");
      setNotice(t("courseSearch.registerDone"));
      await runSearch(name); // 登録した講義が結果に出るよう再検索
    } catch (e) {
      console.warn("contribute failed:", e);
      setNotice(t("courseSearch.registerFailed"));
    } finally {
      setRegistering(false);
    }
  }

  // 時間割ドキュメントを読み → 重複チェック → 追記保存。
  // ホーム画面の state は触らず Firestore を正とする（ホームは復帰時に読み直す）。
  // 講義名タップで詳細画面へ（Phase 2 4週目）。学期は検索対象と同じものを渡す。
  function openDetail(course: Course) {
    if (!deptId) return;
    router.push(
      `/course-detail?schoolDomain=${encodeURIComponent(schoolDomain)}&deptId=${encodeURIComponent(deptId)}` +
      `&courseId=${encodeURIComponent(course.id)}&year=${year}&semester=${semester}`
    );
  }

  async function handleAdd(course: Course) {
    if (!user || addingId) return;
    setAddingId(course.id);
    setNotice(null);
    try {
      const doc = await getTimetable(user.uid, semesterKey);
      const current = doc?.sessions ?? [];
      // 曜日・時限の無い講義（集中・オンデマンド）はホームの「その他」欄へ。同じ名前が入っていれば重複（I-8）
      const toOther = course.day === null || course.period === null;
      if (toOther) {
        if (current.some((s) => !isPlaced(s) && s.name.trim() === course.name.trim())) {
          setNotice(t("courseSearch.alreadyOther"));
          return;
        }
      } else if (current.some((s) => s.day === course.day && s.period === course.period)) {
        setNotice(t("courseSearch.occupied"));
        return;
      }
      const next = [...current, courseToSession(course, theme.timetableCells)];
      await saveTimetableSessions(user.uid, semesterKey, next, { initVisibility: doc === null });
      setAddedIds((prev) => new Set(prev).add(course.id));
      setNotice(t(toOther ? "courseSearch.addedOther" : "courseSearch.added"));
    } catch (e) {
      console.warn("course add failed:", e);
      setNotice(t("common.saveFailed"));
    } finally {
      setAddingId(null);
    }
  }

  // 学校が未確定（読み込み中）／未選択の間は本体を出さない。hooks は全て上で呼び終えている。
  if (!schoolReady || noSchool) {
    return (
      <View style={styles.container}>
        <ScreenHeader title={t("courseSearch.title")} />
        {noSchool ? <SchoolPrompt /> : <ActivityIndicator style={{ marginTop: 40 }} color={theme.primary} />}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScreenHeader title={t("courseSearch.title")} right={<Text style={styles.semesterBadge}>{`${year} ${semester === "春" ? t("timetable.springSemester") : t("timetable.fallSemester")}`}</Text>} />
      {dataYear !== year ? (
        <Text style={styles.yearNotice}>
          {t("courseSearch.prevYearNotice").replace("{year}", String(year)).replace("{dataYear}", String(dataYear))}
        </Text>
      ) : null}

      <Text style={styles.sectionLabel}>{t("courseSearch.departmentLabel")}</Text>
      {!deptReady ? (
        // この学校はまだ講義データが入っていない。学部チップを出すと選べてしまい
        // 0件になるので、準備中であることを明示する。
        <Text style={styles.deptEmpty}>{t("courseSearch.schoolNotReady")}</Text>
      ) : (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.deptScroll}
        contentContainerStyle={styles.deptRow}
      >
        {orderedDepartments.map((dept) => {
          const selected = dept.id === deptId;
          return (
            <TouchableOpacity
              key={dept.id}
              style={[styles.deptChip, selected && styles.deptChipOn]}
              onPress={() => setDeptId(dept.id)}
            >
              <Text style={[styles.deptChipText, selected && styles.deptChipTextOn]}>
                {departmentName(dept, language)}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
      )}

      <View style={styles.searchBar}>
        <TextInput
          style={styles.input}
          placeholder={t("courseSearch.keywordPlaceholder")}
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

      {deptReady && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.slotScroll}
          contentContainerStyle={styles.slotRow}
          keyboardShouldPersistTaps="handled"
        >
          {DAYS.map((d) => {
            const on = slotDay === d;
            return (
              <TouchableOpacity key={d} style={[styles.slotChip, on && styles.slotChipOn]} onPress={() => setSlotDay(on ? null : d)}>
                <Text style={[styles.slotChipText, on && styles.slotChipTextOn]}>{dayLabel(language, d)}</Text>
              </TouchableOpacity>
            );
          })}
          <View style={styles.slotDivider} />
          {PERIODS.map((p) => {
            const on = slotPeriod === p;
            return (
              <TouchableOpacity key={p} style={[styles.slotChip, on && styles.slotChipOn]} onPress={() => setSlotPeriod(on ? null : p)}>
                <Text style={[styles.slotChipText, on && styles.slotChipTextOn]}>{p}{t("timetable.periodSuffix")}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      {notice && <Text style={styles.notice}>{notice}</Text>}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={theme.primary} />
        </View>
      ) : (
        <FlatList
          data={results}
          style={styles.list}
          contentContainerStyle={{ paddingBottom: insets.bottom }}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          ItemSeparatorComponent={() => <View style={styles.sep} />}
          ListEmptyComponent={
            searched ? (
              <View style={styles.center}>
                {/* 1文字は2-gram適載データと噛み合わず必ず0件 → 「ない」ではなく入力案内を出す */}
                <Text style={styles.empty}>
                  {keyword.trim().length > 0 && keyword.trim().length < COURSE_SEARCH_MIN_CHARS
                    ? t("courseSearch.tooShort")
                    : t("courseSearch.noResults")}
                </Text>
                <Text style={styles.hint}>{t("courseSearch.manualHint")}</Text>
                {deptId && keyword.trim() ? (
                  <TouchableOpacity style={styles.registerCta} onPress={() => setRegisterOpen(true)}>
                    <Text style={styles.registerCtaText}>{t("courseSearch.registerCta")}</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : (
              // 検索前は空白だったので、何をすればいいか1行だけ案内する
              <View style={styles.center}>
                <Text style={styles.hint}>{t("courseSearch.searchHint")}</Text>
                {deptReady && <Text style={styles.hint}>{t("courseSearch.slotHint")}</Text>}
              </View>
            )
          }
          renderItem={({ item }) => {
            const added = addedIds.has(item.id);
            const cs = item.verified ? null : confirmMap[item.id];
            return (
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <TouchableOpacity activeOpacity={0.6} onPress={() => openDetail(item)}>
                  <View style={styles.nameRow}>
                    <Text style={styles.courseName}>{item.name}</Text>
                    {stats[item.id]?.count ? (
                      <Text style={styles.stars}>
                        {`★${(stats[item.id].average ?? 0).toFixed(1)}`}
                        <Text style={styles.starsCount}>{` (${stats[item.id].count})`}</Text>
                      </Text>
                    ) : null}
                    {item.verified ? (
                      <Text style={styles.badgeOfficial}>{t("courseSearch.official")}</Text>
                    ) : cs?.verifiedByCrowd ? (
                      <Text style={styles.badgeCrowd}>{t("courseSearch.crowdVerified")}</Text>
                    ) : (
                      <Text style={styles.badgeUnverified}>{t("courseSearch.unverified")}</Text>
                    )}
                  </View>
                  <Text style={styles.courseMeta}>
                    {item.teacher} · {item.day !== null ? `${item.day}${item.period}` : t("courseSearch.noSlot")}
                    {item.campus ? ` · ${item.campus}` : ""}
                    {item.credits !== null ? ` · ${item.credits}${t("courseSearch.credits")}` : ""}
                  </Text>
                  {/* 曜限まで同じ分反が並ぶときだけ、講義コードで区別できるようにする。
                      科目ナンバーは分反どうしで同じなので使えない（src/utils/courseCode.ts） */}
                  {ambiguousSlots.has(slotKey(item)) && lectureCodeOf(item) ? (
                    <Text style={styles.courseSection}>
                      {t("courseSearch.lectureCode")}: {lectureCodeOf(item)}
                    </Text>
                  ) : null}
                  {(() => {
                    const taking = friendsTakingCourse(item, friendSessions, allFriends);
                    if (taking.length === 0) return null;
                    const names = taking.slice(0, 3).map((f) => f.nickname).join("・");
                    const more = taking.length > 3 ? ` +${taking.length - 3}` : "";
                    return (
                      <View style={styles.friendsRow}>
                        <Ionicons name="people" size={12} color={theme.primary} />
                        <Text style={styles.friendsText} numberOfLines={1}>{`${names}${more}${t("courseSearch.friendsTaking")}`}</Text>
                      </View>
                    );
                  })()}
                  </TouchableOpacity>
                  {/* 未確認講義: 確認数 + 確認ボタン（自分が未確認のときだけ押せる） */}
                  {!item.verified && (
                    <View style={styles.confirmRow}>
                      <Text style={styles.confirmCount}>
                        {(cs?.count ?? 0)}{t("courseSearch.confirmSuffix")}
                      </Text>
                      {cs?.mine ? (
                        <Text style={styles.confirmedMine}>✓ {t("courseSearch.confirmedMine")}</Text>
                      ) : (
                        <TouchableOpacity
                          style={styles.confirmBtn}
                          disabled={confirmingId !== null}
                          onPress={() => handleConfirm(item)}
                        >
                          {confirmingId === item.id ? (
                            <ActivityIndicator size="small" color={theme.primary} />
                          ) : (
                            <Text style={styles.confirmBtnText}>{t("courseSearch.confirmButton")}</Text>
                          )}
                        </TouchableOpacity>
                      )}
                    </View>
                  )}
                </View>
                <View style={styles.rowActions}>
                  {/* 行は「追加」だけ。レビューは講義詳細から書く（ボタン2段は行が重かった） */}
                  <TouchableOpacity
                    style={[styles.addBtn, added && styles.addBtnDone]}
                    disabled={added || addingId !== null}
                    onPress={() => handleAdd(item)}
                  >
                    {addingId === item.id ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.addBtnText}>
                        {added ? "✓" : t("courseSearch.add")}
                      </Text>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            );
          }}
        />
      )}

      {/* 講義登録モーダル（公式に無い講義を verified:false で登録） */}
      <Modal visible={registerOpen} transparent animationType="none" onRequestClose={() => setRegisterOpen(false)}>
        <Pressable style={styles.modalOverlay} onPress={() => setRegisterOpen(false)}>
          <Pressable style={styles.modalBox} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.modalTitle}>{t("courseSearch.registerTitle")}</Text>
            <Text style={styles.modalName}>{keyword.trim()}</Text>
            <TextInput
              style={styles.modalInput}
              placeholder={t("courseSearch.registerTeacherPlaceholder")}
              placeholderTextColor={theme.textSecondary}
              value={regTeacher}
              onChangeText={setRegTeacher}
            />
            <Text style={styles.modalLabel}>{t("courseSearch.registerDayLabel")}</Text>
            <View style={styles.chipWrap}>
              {DAYS.map((d) => (
                <TouchableOpacity
                  key={d}
                  style={[styles.pickChip, regDay === d && styles.pickChipOn]}
                  onPress={() => setRegDay(d)}
                >
                  <Text style={[styles.pickChipText, regDay === d && styles.pickChipTextOn]}>{d}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.modalLabel}>{t("courseSearch.registerPeriodLabel")}</Text>
            <View style={styles.chipWrap}>
              {PERIODS.map((p) => (
                <TouchableOpacity
                  key={p}
                  style={[styles.pickChip, regPeriod === p && styles.pickChipOn]}
                  onPress={() => setRegPeriod(p)}
                >
                  <Text style={[styles.pickChipText, regPeriod === p && styles.pickChipTextOn]}>{p}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity
              style={[styles.modalSubmit, registering && styles.addBtnDone]}
              disabled={registering}
              onPress={handleRegister}
            >
              {registering ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.modalSubmitText}>{t("courseSearch.registerSubmit")}</Text>
              )}
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.background },
    semesterBadge: { fontSize: 13, color: theme.textSecondary },
    sectionLabel: {
      fontSize: 12,
      color: theme.textSecondary,
      paddingHorizontal: 16,
      paddingTop: 12,
      paddingBottom: 6,
    },
    // flexGrow:0 がないと横スクロールビューが縦方向の余白を全部吸って
    // チップが縦に引き伸ばされる（列レイアウト内の ScrollView の既定挙動）。
    // flexShrink:0 は逆向きの潰れ対策 — 検索結果が入って縦が足りなくなると、
    // 高さ指定の無いこのビューが縮められて学部チップが潰れて見えていた。
    deptScroll: { flexGrow: 0, flexShrink: 0 },
    // 新年度のシラバスが入るまで前年度のデータで代用しているときの案内
    yearNotice: {
      fontSize: 12,
      color: theme.textSecondary,
      paddingHorizontal: 16,
      paddingTop: 2,
      paddingBottom: 8,
      lineHeight: 18,
    },
    // 講義データ未投入の学校に出す案内（学部チップの代わり）
    deptEmpty: {
      fontSize: 13,
      color: theme.textSecondary,
      paddingHorizontal: 16,
      paddingBottom: 10,
      lineHeight: 19,
    },
    // 結果リストが残りの余白を取る（これが無いと中身の高さのぶんだけ上を押しのける）
    list: { flex: 1 },
    deptRow: { paddingHorizontal: 12, gap: 8, paddingBottom: 4, alignItems: "center" },
    deptChip: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 16,
      backgroundColor: theme.card,
      borderWidth: 1,
      borderColor: theme.border,
    },
    deptChipOn: { backgroundColor: theme.primary, borderColor: theme.primary },
    deptChipText: { fontSize: 13, color: theme.textPrimary },
    deptChipTextOn: { color: "#FFFFFF", fontWeight: "600" },
    searchBar: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    input: {
      flex: 1,
      height: 40,
      borderRadius: 8,
      paddingHorizontal: 12,
      backgroundColor: theme.card,
      borderWidth: 1,
      borderColor: theme.border,
      color: theme.textPrimary,
    },
    searchBtn: {
      height: 40,
      justifyContent: "center",
      paddingHorizontal: 16,
      borderRadius: 8,
      backgroundColor: theme.primary,
    },
    searchBtnText: { color: "#FFFFFF", fontWeight: "600" },
    notice: {
      fontSize: 13,
      color: theme.primary,
      paddingHorizontal: 16,
      paddingBottom: 8,
    },
    sep: { height: 1, backgroundColor: theme.border },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      backgroundColor: theme.card,
      paddingHorizontal: 16,
      paddingVertical: 14,
    },
    courseName: { fontSize: 15, fontWeight: "600", color: theme.textPrimary },
    courseMeta: { fontSize: 12, color: theme.textSecondary, marginTop: 4 },
    // 分反の区別（曜限まで同じ行が並ぶときだけ出る）。メタ行より一段弱く見せる。
    courseSection: { fontSize: 11, color: theme.textSecondary, opacity: 0.8, marginTop: 2 },
    addBtn: {
      minWidth: 88,
      height: 34,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 8,
      backgroundColor: theme.primary,
    },
    addBtnDone: { backgroundColor: theme.textSecondary },
    addBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "600" },
    rowActions: { gap: 6, alignItems: "stretch" },
    center: { alignItems: "center", paddingTop: 40, paddingHorizontal: 24, gap: 8 },
    empty: { color: theme.textSecondary, fontSize: 14 },
    hint: { color: theme.textSecondary, fontSize: 12, textAlign: "center" },

    // 배지 + 확인
    nameRow: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
    stars: { fontSize: 12, fontWeight: "800", color: "#F5A623" },
    starsCount: { fontSize: 11, fontWeight: "600", color: theme.textSecondary },
    friendsRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 },
    friendsText: { flexShrink: 1, fontSize: 11.5, fontWeight: "700", color: theme.primary },
    slotScroll: { flexGrow: 0 },
    slotRow: { paddingHorizontal: 12, paddingBottom: 8, gap: 6, alignItems: "center" },
    slotChip: {
      minWidth: 34, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 999, alignItems: "center",
      borderWidth: 1, borderColor: theme.border, backgroundColor: theme.card,
    },
    slotChipOn: { borderColor: theme.primary, backgroundColor: theme.primary },
    slotChipText: { fontSize: 12, fontWeight: "700", color: theme.textSecondary },
    slotChipTextOn: { color: "#fff" },
    slotDivider: { width: 1, height: 18, backgroundColor: theme.border, marginHorizontal: 4 },
    badgeOfficial: {
      fontSize: 10, fontWeight: "700", color: theme.primary,
      backgroundColor: theme.primary + "1A", paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4,
    },
    badgeUnverified: {
      fontSize: 10, fontWeight: "700", color: theme.textSecondary,
      backgroundColor: theme.border, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4,
    },
    badgeCrowd: {
      fontSize: 10, fontWeight: "700", color: theme.success,
      backgroundColor: theme.success + "1A", paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4,
    },
    confirmRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 6 },
    confirmCount: { fontSize: 12, color: theme.textSecondary },
    confirmedMine: { fontSize: 12, color: theme.success, fontWeight: "600" },
    confirmBtn: {
      paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6,
      borderWidth: 1, borderColor: theme.primary,
    },
    confirmBtnText: { fontSize: 12, color: theme.primary, fontWeight: "600" },

    // 등록 CTA + 모달
    registerCta: {
      marginTop: 12, paddingHorizontal: 16, paddingVertical: 10,
      borderRadius: 8, backgroundColor: theme.primary,
    },
    registerCtaText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
    modalOverlay: {
      flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center", alignItems: "center",
    },
    modalBox: {
      width: "86%", maxWidth: 360, backgroundColor: theme.card, borderRadius: 14,
      padding: 20,
    },
    modalTitle: { fontSize: 16, fontWeight: "700", color: theme.textPrimary, marginBottom: 4 },
    modalName: { fontSize: 15, fontWeight: "600", color: theme.primary, marginBottom: 14 },
    modalInput: {
      height: 40, borderRadius: 8, paddingHorizontal: 12, color: theme.textPrimary,
      backgroundColor: theme.background, borderWidth: 1, borderColor: theme.border,
    },
    modalLabel: { fontSize: 12, color: theme.textSecondary, marginTop: 14, marginBottom: 6 },
    chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    pickChip: {
      minWidth: 34, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8,
      alignItems: "center", backgroundColor: theme.background, borderWidth: 1, borderColor: theme.border,
    },
    pickChipOn: { backgroundColor: theme.primary, borderColor: theme.primary },
    pickChipText: { fontSize: 13, color: theme.textPrimary },
    pickChipTextOn: { color: "#FFFFFF", fontWeight: "700" },
    modalSubmit: {
      marginTop: 20, height: 44, borderRadius: 8, backgroundColor: theme.primary,
      alignItems: "center", justifyContent: "center",
    },
    modalSubmitText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  });
}
