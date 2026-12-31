import {
  addDoc, average, collection, count, deleteDoc, doc, getAggregateFromServer, getCountFromServer, getDoc, getDocs, limit, query, setDoc, where,
  type DocumentData,
  type QueryConstraint,
} from "firebase/firestore";
import { db } from "../config/firebase";
import type { Course, CourseReview, ReviewTag, Semester } from "../types/course";
import type { Day, Period } from "../types/timetable";
import type { UserLanguage } from "../types/user";
import { makeBigrams, queryGram, matchesQuery, normalizeForSearch } from "../utils/ngram";

// ============================================================
// 講義マスターの検索層
// Firestore パス: schools/{schoolDomain}/departments/{deptId}/courses/{courseId}
// firestore.rules: read は isSignedIn() のみ。update/delete は禁止（クロール投入は Admin SDK）。
//
// 検索方式: nameGrams(講義名2-gram) と teacherGrams(教員名2-gram) の array-contains で
// 候補を**並行して**引き、クライアントで「講義名/教員名にキーワードを含むか」で最終フィルタする（中間一致対応）。
// 年度・学期はサーバー側で絞る。
// ⚠️ 以前は nameGrams だけで候補を引いていたため、教員名だけの検索（例: ゼミの先生の名前）が
//    0件になっていた（2026-11-28 ユーザー指摘。検索欄は「授業名・教員名」なのに）。
//    teacherGrams は scripts/add-teacher-grams.mjs で既存の講義に補う。
// ============================================================

// 20学部・20,022件を Firestore に適載済み（2026-07-22）。実データ検索を使う。
export const COURSE_DATA_LOADED = true;

export const COURSE_SEARCH_LIMIT = 50;
// array-contains の候補上限。年度・学期を**サーバー側**で絞ってから数えるので、
// 「その学部・その学期に実在する該当科目数」が上限。実データ最大は理工の235件(2026春「英語」)。
const CANDIDATE_LIMIT = 500;

// 1文字クエリは 2-gram と噛み合わない（適載データは2-gramのみ）ので必ず0件になる。
// 呼び出し側が「2文字以上」と案内できるよう、長さの下限をエクスポートする。
export const COURSE_SEARCH_MIN_CHARS = 2;

export interface CourseSearchParams {
  schoolDomain: string;
  deptId: string;
  keyword: string;
  year: number;
  semester: Semester;
  // 曜日・時限でも絞るとき（画面のチップ）。**上限で切る前**に絞るためにここで受け取る:
  // 以前は 50 件に切ってから画面側で絞っていたので、該当が多い語（理工「英語」= 235 件）では
  // 月2限の授業があっても、たまたま先頭 50 件に入らなければ「見つかりません」になっていた
  day?: Day | null;
  period?: Period | null;
}

// 講義の文書 → Course。ユーザー登録講義（verified:false）は **書いた人の値がそのまま入る** ので形を確かめる
// （2026-12-31 点検）。name が文字列でない文書が 1 つあるだけで、並べ替え（localeCompare）・表示で
// その学部の検索画面が全員ぶん落ちた。形の合わないものは結果から外す（純粋関数・テスト対象）。
export function toCourse(id: string, data: DocumentData): Course | null {
  if (typeof data.name !== "string" || !data.name) return null;
  return {
    ...(data as Course),
    id,
    teacher: typeof data.teacher === "string" ? data.teacher : "",
  };
}

function toCourses(docs: { id: string; data: () => DocumentData }[]): Course[] {
  return docs.map((d) => toCourse(d.id, d.data())).filter((c): c is Course => c !== null);
}

function coursesRef(schoolDomain: string, deptId: string) {
  return collection(db, "schools", schoolDomain, "departments", deptId, "courses");
}

// 講義詳細画面用: 単一講義ドキュメントを取得（Phase 2 4週目）。
export async function fetchCourse(
  schoolDomain: string, deptId: string, courseId: string
): Promise<Course | null> {
  const snap = await getDoc(doc(db, "schools", schoolDomain, "departments", deptId, "courses", courseId));
  return snap.exists() ? toCourse(snap.id, snap.data()) : null;
}

// 講義名・教員名のどちらかにキーワードを含む講義を返す（部分一致）。
export async function searchCourses(params: CourseSearchParams): Promise<Course[]> {
  const keyword = params.keyword.trim();
  if (!keyword) return [];

  // 1文字では 2-gram に当たらない（必ず0件）。呼び出し側で案内する。
  if (normalizeForSearch(keyword).length < COURSE_SEARCH_MIN_CHARS) return [];

  const gram = queryGram(keyword);
  if (!gram) return []; // 正規化後に空

  // 年度・学期は**サーバー側**で絞る。以前はここをクライアントで落としていたため、
  // 「英語」のような頻出2-gramでは上限300件が別学期の科目で埋まり、該当科目があるのに
  // 結果から消えていた（2026春「英語」: 理工 235件中169件しか出ない = 28%欠落。
  // 商24件・政経5件も同様に欠落）。array-contains + 等価2件は既存インデックスで通る
  // （複合インデックスの追加デプロイ不要 — 実データで確認済み）。
  const byField = (field: "nameGrams" | "teacherGrams") => getDocs(query(
    coursesRef(params.schoolDomain, params.deptId),
    where("year", "==", params.year),
    where("semester", "==", params.semester),
    where(field, "array-contains", gram),
    limit(CANDIDATE_LIMIT)
  ));
  // 教員名側の失敗（索引の準備中など）で講義名検索まで落とさない
  const [byName, byTeacher] = await Promise.all([
    byField("nameGrams"),
    byField("teacherGrams").catch(() => null),
  ]);
  const normKeyword = normalizeForSearch(keyword);

  const seen = new Set<string>();
  const candidates: Course[] = [];
  for (const d of [...byName.docs, ...(byTeacher?.docs ?? [])]) {
    if (seen.has(d.id)) continue;
    seen.add(d.id);
    const c = toCourse(d.id, d.data());
    if (c) candidates.push(c);
  }

  const day = params.day ?? null;
  const period = params.period ?? null;
  return candidates
    .filter(
      (c) =>
        matchesQuery(c.name, keyword) ||
        normalizeForSearch(c.teacher).includes(normKeyword)
    )
    .filter((c) => (day === null || c.day === day) && (period === null || c.period === period))
    .slice(0, COURSE_SEARCH_LIMIT);
}

// ── 曜日・時限で探す（S7 / I-2, 2026-11-28） ─────────────────────
// キーワードなしでも「月曜2限の授業」のように探せる。年度・学期・曜日・時限はすべて等価条件なので
// 既存の単一フィールド索引の組み合わせで通る（nameGrams と同じ。複合索引の追加は不要）。
export const SLOT_SEARCH_LIMIT = 150;

export interface CourseSlotParams {
  schoolDomain: string;
  deptId: string;
  year: number;
  semester: Semester;
  day: Day | null;
  period: Period | null;
}

export async function searchCoursesBySlot(params: CourseSlotParams): Promise<Course[]> {
  if (params.day === null && params.period === null) return [];
  const conds: QueryConstraint[] = [
    where("year", "==", params.year),
    where("semester", "==", params.semester),
  ];
  if (params.day !== null) conds.push(where("day", "==", params.day));
  if (params.period !== null) conds.push(where("period", "==", params.period));
  const snap = await getDocs(query(coursesRef(params.schoolDomain, params.deptId), ...conds, limit(SLOT_SEARCH_LIMIT)));
  const DAY_ORDER = ["月", "火", "水", "木", "金", "土"];
  return toCourses(snap.docs)
    .sort((a, b) =>
      (DAY_ORDER.indexOf(a.day ?? "") - DAY_ORDER.indexOf(b.day ?? "")) ||
      ((a.period ?? 0) - (b.period ?? 0)) ||
      a.name.localeCompare(b.name, "ja")
    );
}

// 検索結果を曜日・時限で絞る（キーワード検索のあと、クライアント側で）
export function filterBySlot(courses: Course[], day: Day | null, period: Period | null): Course[] {
  return courses.filter((c) => (day === null || c.day === day) && (period === null || c.period === period));
}

// ── クラウドソーシング（ユーザー登録講義 + 実在確認） ────────────
// 公式クロールに無い講義をユーザーが登録(verified:false)し、他ユーザーの
// 「確認」がしきい値に達したら verified 相当としてクライアントが扱う。
// courses は update 禁止なので、確認は confirms サブコレクション(create)で行う。
export const CROWD_CONFIRM_THRESHOLD = 3;

export interface CourseContribution {
  name: string;
  teacher: string;
  day: Day;
  period: Period;
}

// ユーザー登録講義を courses に追加する（verified:false 固定・rules強制）。
// nameGrams は検索の要なので必ず付与（クローラーと同じ makeBigrams）。
export async function contributeCourse(
  params: { schoolDomain: string; deptId: string; year: number; semester: Semester; uid: string },
  data: CourseContribution
): Promise<string> {
  const ref = await addDoc(coursesRef(params.schoolDomain, params.deptId), {
    name: data.name,
    teacher: data.teacher,
    day: data.day,
    period: data.period,
    semester: params.semester,
    year: params.year,
    campus: null,
    courseNumber: null,
    lectureCode: null, // ユーザー登録講義にシラバスの講義コードは無い
    credits: null,
    sourceUrl: null,
    addedBy: params.uid,
    verified: false,
    nameGrams: makeBigrams(data.name),
    teacherGrams: makeBigrams(data.teacher),
    createdAt: Date.now(),
  });
  return ref.id;
}

function confirmDoc(schoolDomain: string, deptId: string, courseId: string, uid: string) {
  return doc(db, "schools", schoolDomain, "departments", deptId, "courses", courseId, "confirms", uid);
}

export interface ConfirmState {
  count: number;
  mine: boolean;
  verifiedByCrowd: boolean; // count >= しきい値
}

export async function fetchConfirmState(
  schoolDomain: string, deptId: string, courseId: string, myUid: string
): Promise<ConfirmState> {
  // 件数は集計クエリ（確認が何件あっても読み取り 1 回ぶん）、自分の分は文書 1 件（2026-12-31 点検）。
  // 以前は確認の文書を全部読んでいた → 確認が多い講義ほど、検索結果に出るたびに読み取りが増えた。
  const col = collection(db, "schools", schoolDomain, "departments", deptId, "courses", courseId, "confirms");
  const [agg, own] = await Promise.all([
    getCountFromServer(col),
    getDoc(confirmDoc(schoolDomain, deptId, courseId, myUid)),
  ]);
  const count = agg.data().count;
  return { count, mine: own.exists(), verifiedByCrowd: count >= CROWD_CONFIRM_THRESHOLD };
}

// 「1人1回」はドキュメントID=uidで構造強制。既に確認済みなら何もしない。
export async function confirmCourse(
  schoolDomain: string, deptId: string, courseId: string, uid: string
): Promise<void> {
  const ref = confirmDoc(schoolDomain, deptId, courseId, uid);
  const existing = await getDoc(ref);
  if (existing.exists()) return;
  await setDoc(ref, { uid, createdAt: Date.now() });
}

// ── 講義レビュー（Phase 2 3週目） ──────────────────────────────
// パス: schools/{schoolDomain}/departments/{deptId}/courses/{courseId}/reviews/{uid}
// ドキュメントID = uid で「1人1講義1レビュー」を構造強制（rulesで rating 1〜5 検証済み）。
// 構造化評価（rating + tags、言語中立）と自由テキスト（language付き）を分離保存。
export interface CourseLoc {
  schoolDomain: string;
  deptId: string;
  courseId: string;
}

export interface ReviewInput {
  rating: 1 | 2 | 3 | 4 | 5;
  tags: ReviewTag[];
  text: string | null;
  language: UserLanguage;
  year: number;
  semester: Semester;
}

export interface CourseReviewWithUid extends CourseReview {
  uid: string;
}

function reviewsRef(loc: CourseLoc) {
  return collection(db, "schools", loc.schoolDomain, "departments", loc.deptId, "courses", loc.courseId, "reviews");
}
function reviewDoc(loc: CourseLoc, uid: string) {
  return doc(db, "schools", loc.schoolDomain, "departments", loc.deptId, "courses", loc.courseId, "reviews", uid);
}

// 自分のレビューを作成/更新（docID=uidなので上書き=更新）。createdAtは既存を維持。
export async function setCourseReview(loc: CourseLoc, uid: string, input: ReviewInput): Promise<void> {
  const ref = reviewDoc(loc, uid);
  const existing = await getDoc(ref);
  const now = Date.now();
  invalidateReviewStats(loc);
  await setDoc(ref, {
    rating: input.rating,
    tags: input.tags,
    text: input.text,
    language: input.language,
    year: input.year,
    semester: input.semester,
    createdAt: existing.exists() ? (existing.data().createdAt ?? now) : now,
    updatedAt: existing.exists() ? now : null,
  });
}

// 自分のレビューを削除（ルール: isOwner(reviewerUid) のみ許可）
export async function deleteCourseReview(loc: CourseLoc, uid: string): Promise<void> {
  invalidateReviewStats(loc);
  await deleteDoc(reviewDoc(loc, uid));
}

export async function fetchCourseReviews(loc: CourseLoc): Promise<CourseReviewWithUid[]> {
  // 1 講義あたり REVIEWS_MAX 件まで（上限なしだと、レビューの多い講義は開くたびに全件ぶんの読み取り）
  const snap = await getDocs(query(reviewsRef(loc), limit(REVIEWS_MAX)));
  return snap.docs.map((d) => toReview(d.id, d.data())).filter((r): r is CourseReviewWithUid => r !== null);
}

export const REVIEWS_MAX = 200;

// レビューの文書 → 画面用。書いた人の値がそのまま入るので、画面に出す項目の形を確かめる（toCourse と同じ理由）。
// rating・text は規則が見ているが、tags・year・semester・language は見ていない。
export function toReview(uid: string, data: DocumentData): CourseReviewWithUid | null {
  if (typeof data.rating !== "number" || !(data.rating >= 1 && data.rating <= 5)) return null;
  return {
    ...(data as CourseReview),
    uid,
    tags: Array.isArray(data.tags) ? (data.tags.filter((t: unknown) => typeof t === "string") as ReviewTag[]) : [],
    text: typeof data.text === "string" ? data.text : null,
    year: typeof data.year === "number" ? data.year : (0 as CourseReview["year"]),
    semester: (data.semester === "秋" ? "秋" : "春") as CourseReview["semester"],
    language: (data.language === "ko" ? "ko" : "ja") as CourseReview["language"],
  };
}

export interface ReviewAggregate {
  count: number;
  average: number; // レビューなしは 0
  tagCounts: Partial<Record<ReviewTag, number>>;
  mine: CourseReviewWithUid | null;
}

// 集計はクライアントで（レビュー件数は多くないため全件取得→平均・タグ集計）。
// 一覧用の星（平均と件数）だけを集計クエリで取る（S7 / I-5）。レビュー本文は読まない。
// 料金は講義1件ごとに読み取り1回ぶん（レビュー1000件まで）。同じ講義はアプリを開いている間キャッシュする
export interface ReviewStats { average: number | null; count: number }
const reviewStatsCache = new Map<string, { at: number; stats: ReviewStats }>();
const REVIEW_STATS_TTL = 10 * 60 * 1000;

export async function fetchReviewStats(loc: CourseLoc): Promise<ReviewStats> {
  const key = `${loc.schoolDomain}/${loc.deptId}/${loc.courseId}`;
  const hit = reviewStatsCache.get(key);
  if (hit && Date.now() - hit.at < REVIEW_STATS_TTL) return hit.stats;
  const snap = await getAggregateFromServer(reviewsRef(loc), { n: count(), avg: average("rating") });
  const n = snap.data().n;
  const stats: ReviewStats = { count: n, average: n > 0 ? snap.data().avg ?? null : null };
  reviewStatsCache.set(key, { at: Date.now(), stats });
  return stats;
}

// レビューを書いた・消したら一覧の星も更新されるように
export function invalidateReviewStats(loc: CourseLoc): void {
  reviewStatsCache.delete(`${loc.schoolDomain}/${loc.deptId}/${loc.courseId}`);
}

export function aggregateReviews(reviews: CourseReviewWithUid[], myUid: string): ReviewAggregate {
  const count = reviews.length;
  const average = count ? reviews.reduce((s, r) => s + r.rating, 0) / count : 0;
  const tagCounts: Partial<Record<ReviewTag, number>> = {};
  for (const r of reviews) {
    for (const tag of r.tags ?? []) tagCounts[tag] = (tagCounts[tag] ?? 0) + 1;
  }
  const mine = reviews.find((r) => r.uid === myUid) ?? null;
  return { count, average, tagCounts, mine };
}
