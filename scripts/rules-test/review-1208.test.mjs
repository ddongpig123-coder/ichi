// firestore.rules 검증: 2026-12-08 외부 검토(Gemini)에서 나온 구멍
//   ① 시간표: 옛 공개범위 값("public"·"department")으로 남이 읽기
//   ② 신고·문의: status 를 처음부터 "actioned" 로 / 거대한 본문 / 모르는 필드
//   ③ 강의 등록·확인·강의평: 학교 미선택 게스트·타교생의 쓰기, 태그에 아무 문자열
//   ④ 검색 색인: 본체 글 없이 색인만 만들기(읽기 한도 낭비)
//   ⑤ 유저 게시판 메타: 만든 사람이 category 를 "official" 로 / 긴 이름으로 수정
//   ⑥ 쪽지 방: 상대의 읽음 시각·relatedPostTitle 바꾸기
// 「지금 앱·옛 스토어 빌드가 쓰는 모양은 통과」도 같이 본다.
// 실행: scripts/rules-test 에서 `npm test` (README.md)
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const RULES = process.argv[2] ?? fileURLToPath(new URL("../../firestore.rules", import.meta.url));
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import {
  doc, collection, getDoc, setDoc, updateDoc, addDoc, deleteDoc, serverTimestamp, writeBatch,
} from "firebase/firestore";

const env = await initializeTestEnvironment({
  projectId: "demo-ichi-review1208",
  firestore: { rules: readFileSync(RULES, "utf8"), host: "127.0.0.1", port: 8085 },
});

const SCHOOL = "meiji.ac.jp";
const COURSES = `schools/${SCHOOL}/departments/12/courses`;
const SEM = "2026-秋";

await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  await setDoc(doc(db, "users/alice"), { uid: "alice", schoolDomain: SCHOOL, department: null });
  await setDoc(doc(db, "users/bob"), { uid: "bob", schoolDomain: SCHOOL, department: null });
  await setDoc(doc(db, "users/wase"), { uid: "wase", schoolDomain: "waseda.jp", department: null });
  await setDoc(doc(db, "users/guest1"), { uid: "guest1", schoolDomain: null, department: null });
  // 옛 값이 남은 시간표
  await setDoc(doc(db, `users/alice/timetables/${SEM}`), { visibility: "public", sessions: [] });
  await setDoc(doc(db, `users/alice/timetables/2025-秋`), { visibility: "department", sessions: [] });
  // 강의 1건(공식) + 유저 등록 1건
  await setDoc(doc(db, `${COURSES}/c1`), { name: "経営学", verified: true, addedBy: "official" });
  await setDoc(doc(db, `${COURSES}/c1/reviews/alice`), { rating: 4, tags: [], text: null });
  // 게시판 메타(alice 가 만든 것)
  await setDoc(doc(db, `schools/${SCHOOL}/boardMetas/b1`), {
    createdBy: "alice", label: "板", description: "", category: "custom",
  });
  // 쪽지 방
  await setDoc(doc(db, "chats/alice_bob"), {
    participants: ["alice", "bob"], relatedPostTitle: "t", lastMessage: "", lastRead: {},
  });
});

const reg = (uid) => env.authenticatedContext(uid, { firebase: { sign_in_provider: "password" } }).firestore();
const alice = reg("alice");
const bob = reg("bob");
const wase = reg("wase");
const guest = env.authenticatedContext("guest1", { firebase: { sign_in_provider: "anonymous" } }).firestore();

const results = [];
async function t(name, p) {
  try { await p; results.push(["PASS", name]); }
  catch (e) { results.push(["FAIL", name + " :: " + e.message.split("\n")[0]]); }
}

// ── ① 시간표 ─────────────────────────────────────────────
await t("시간표: 본인은 옛 값(public) 문서도 읽기", assertSucceeds(getDoc(doc(alice, `users/alice/timetables/${SEM}`))));
await t("🔴 시간표: 남이 visibility=public 문서 읽기 → 거부", assertFails(getDoc(doc(guest, `users/alice/timetables/${SEM}`))));
await t("🔴 시간표: 학부 미설정끼리(null==null) department 문서 읽기 → 거부", assertFails(getDoc(doc(bob, `users/alice/timetables/2025-秋`))));
await t("🔴 시간표: 타교생이 department 문서 읽기 → 거부", assertFails(getDoc(doc(wase, `users/alice/timetables/2025-秋`))));

// ── ② 신고·문의 ───────────────────────────────────────────
const report = (over = {}) => ({
  reporterUid: "bob", targetType: "post", targetPath: `schools/${SCHOOL}/boards/free/posts/p1`,
  targetAuthorUid: "alice", reason: "abuse", detail: "ひどい", status: "pending",
  snapshot: { title: "t", body: "b", images: ["uploads/alice/a.jpg"] }, createdAt: serverTimestamp(), ...over,
});
await t("신고: 지금 앱 그대로(스냅샷·사진 포함)", assertSucceeds(addDoc(collection(bob, "reports"), report())));
await t("신고: 옛 스토어 빌드(snapshot 없음·detail null)", assertSucceeds(addDoc(collection(bob, "reports"), (() => { const r = report({ detail: null }); delete r.snapshot; return r; })())));
await t("신고: snapshot null", assertSucceeds(addDoc(collection(bob, "reports"), report({ snapshot: null }))));
await t("🔴 신고: status 를 actioned 로(운영 목록에서 빠짐) → 거부", assertFails(addDoc(collection(bob, "reports"), report({ status: "actioned" }))));
await t("🔴 신고: createdAt 이 0 → 거부", assertFails(addDoc(collection(bob, "reports"), report({ createdAt: 0 }))));
await t("🔴 신고: detail 2001자 → 거부", assertFails(addDoc(collection(bob, "reports"), report({ detail: "あ".repeat(2001) }))));
await t("🔴 신고: 모르는 reason → 거부", assertFails(addDoc(collection(bob, "reports"), report({ reason: "zzz" }))));
await t("🔴 신고: 모르는 필드 → 거부", assertFails(addDoc(collection(bob, "reports"), report({ junk: "x".repeat(1000) }))));
await t("🔴 신고: snapshot 본문이 거대 → 거부", assertFails(addDoc(collection(bob, "reports"), report({ snapshot: { title: null, body: "あ".repeat(5001) } }))));

const inquiry = (over = {}) => ({
  uid: "bob", message: "こんにちは", contact: null, schoolDomain: SCHOOL, platform: "ios", createdAt: serverTimestamp(), ...over,
});
await t("문의: 앱 그대로", assertSucceeds(addDoc(collection(bob, "inquiries"), inquiry())));
await t("문의: 연락처 있음·학교 없음", assertSucceeds(addDoc(collection(bob, "inquiries"), inquiry({ contact: "a@example.com", schoolDomain: null }))));
await t("🔴 문의: 본문 10001자 → 거부", assertFails(addDoc(collection(bob, "inquiries"), inquiry({ message: "あ".repeat(10001) }))));
await t("🔴 문의: 빈 본문 → 거부", assertFails(addDoc(collection(bob, "inquiries"), inquiry({ message: "" }))));
await t("🔴 문의: createdAt 이 문자열 → 거부", assertFails(addDoc(collection(bob, "inquiries"), inquiry({ createdAt: "zzz" }))));
await t("🔴 문의: 모르는 필드 → 거부", assertFails(addDoc(collection(bob, "inquiries"), inquiry({ junk: 1 }))));

// ── ③ 강의 등록·확인·강의평 ───────────────────────────────
const course = (uid, over = {}) => ({
  name: "ゼミナール", teacher: "山田", day: 1, period: 2, semester: "秋", year: 2026, campus: null,
  courseNumber: null, lectureCode: null, credits: null, sourceUrl: null, addedBy: uid, verified: false,
  nameGrams: ["ゼミ"], teacherGrams: ["山田"], createdAt: 1, ...over,
});
await t("강의 등록: 자기 학교에(앱 그대로)", assertSucceeds(addDoc(collection(alice, COURSES), course("alice"))));
await t("🔴 강의 등록: 학교 미선택 게스트 → 거부", assertFails(addDoc(collection(guest, COURSES), course("guest1"))));
await t("🔴 강의 등록: 타교생 → 거부", assertFails(addDoc(collection(wase, COURSES), course("wase"))));
await t("🔴 강의 등록: 이름 201자 → 거부", assertFails(addDoc(collection(alice, COURSES), course("alice", { name: "あ".repeat(201) }))));
await t("🔴 강의 등록: 이름이 문자열이 아님 → 거부", assertFails(addDoc(collection(alice, COURSES), course("alice", { name: ["x"] }))));
await t("확인: 자기 학교 강의", assertSucceeds(setDoc(doc(bob, `${COURSES}/c1/confirms/bob`), { uid: "bob", createdAt: 1 })));
await t("🔴 확인: 학교 미선택 게스트 → 거부", assertFails(setDoc(doc(guest, `${COURSES}/c1/confirms/guest1`), { uid: "guest1", createdAt: 1 })));
await t("🔴 확인: 타교생 → 거부", assertFails(setDoc(doc(wase, `${COURSES}/c1/confirms/wase`), { uid: "wase", createdAt: 1 })));
const review = (over = {}) => ({
  rating: 5, tags: ["easyCredit", "noAttendance"], text: "よい", language: "ja", year: 2026, semester: "秋",
  createdAt: 1, updatedAt: null, ...over,
});
await t("강의평: 자기 학교 강의(앱 그대로)", assertSucceeds(setDoc(doc(bob, `${COURSES}/c1/reviews/bob`), review())));
await t("강의평: 태그 없음(빈 목록)", assertSucceeds(setDoc(doc(alice, `${COURSES}/c1/reviews/alice`), review({ tags: [] }))));
await t("🔴 강의평: 타교생 → 거부", assertFails(setDoc(doc(wase, `${COURSES}/c1/reviews/wase`), review())));
await t("🔴 강의평: 학교 미선택 게스트 → 거부", assertFails(setDoc(doc(guest, `${COURSES}/c1/reviews/guest1`), review())));
await t("🔴 강의평: 모르는 태그(toString) → 거부", assertFails(setDoc(doc(bob, `${COURSES}/c1/reviews/bob`), review({ tags: ["toString"] }))));
await t("🔴 강의평: 태그가 목록이 아님 → 거부", assertFails(setDoc(doc(bob, `${COURSES}/c1/reviews/bob`), review({ tags: "easyCredit" }))));
await t("강의평: 본인 삭제는 그대로 가능", assertSucceeds(deleteDoc(doc(bob, `${COURSES}/c1/reviews/bob`))));

// ── ④ 검색 색인 ───────────────────────────────────────────
const index = (uid, boardId = "free") => ({ boardId, authorUid: uid, grams: ["さー"], createdAt: 1 });
const post = (uid) => ({
  boardId: "free", schoolDomain: SCHOOL, title: "サークル", body: "いつ", authorUid: uid, commentCount: 0, createdAt: serverTimestamp(),
});
await t("색인: 글과 같은 배치(앱 그대로)", assertSucceeds((async () => {
  const b = writeBatch(alice);
  b.set(doc(alice, `schools/${SCHOOL}/boards/free/posts/np1`), post("alice"));
  b.set(doc(alice, `schools/${SCHOOL}/postIndex/np1`), index("alice"));
  await b.commit();
})()));
await t("🔴 색인: 본체 글 없이 색인만 → 거부", assertFails(setDoc(doc(alice, `schools/${SCHOOL}/postIndex/ghost1`), index("alice"))));
await t("🔴 색인: 남의 글 id 로 색인 → 거부", assertFails(setDoc(doc(bob, `schools/${SCHOOL}/postIndex/np1x`), index("bob"))));
await t("🔴 색인: 다른 게시판 이름으로(본체와 어긋남) → 거부", assertFails((async () => {
  const b = writeBatch(alice);
  b.set(doc(alice, `schools/${SCHOOL}/boards/free/posts/np2`), post("alice"));
  b.set(doc(alice, `schools/${SCHOOL}/postIndex/np2`), index("alice", "question"));
  await b.commit();
})()));
await t("숲 색인: 글과 같은 배치", assertSucceeds((async () => {
  const b = writeBatch(alice);
  b.set(doc(alice, "lounges/visa/posts/lp1"), {
    loungeId: "visa", title: "ビザ", body: "どこ", authorUid: "alice", commentCount: 0, likeCount: 0, createdAt: serverTimestamp(),
  });
  b.set(doc(alice, "lounges/visa/postIndex/lp1"), index("alice", "visa"));
  await b.commit();
})()));
await t("🔴 숲 색인: 본체 글 없이 색인만 → 거부", assertFails(setDoc(doc(alice, "lounges/visa/postIndex/ghost2"), index("alice", "visa"))));

// ── ⑤ 유저 게시판 메타 ────────────────────────────────────
const meta = (uid, over = {}) => ({ label: "ゼミ板", description: "", category: "custom", createdBy: uid, createdAt: serverTimestamp(), ...over });
await t("게시판 만들기: custom(앱 그대로)", assertSucceeds(addDoc(collection(alice, `schools/${SCHOOL}/boardMetas`), meta("alice"))));
await t("게시판 만들기: department(옛 스토어 빌드)", assertSucceeds(addDoc(collection(alice, `schools/${SCHOOL}/boardMetas`), meta("alice", { category: "department" }))));
await t("🔴 게시판 만들기: category=official → 거부", assertFails(addDoc(collection(alice, `schools/${SCHOOL}/boardMetas`), meta("alice", { category: "official" }))));
await t("게시판 수정: 이름·설명만", assertSucceeds(updateDoc(doc(alice, `schools/${SCHOOL}/boardMetas/b1`), { label: "新しい名前", description: "説明" })));
await t("🔴 게시판 수정: category 를 official 로 → 거부", assertFails(updateDoc(doc(alice, `schools/${SCHOOL}/boardMetas/b1`), { category: "official" })));
await t("🔴 게시판 수정: 이름 31자 → 거부", assertFails(updateDoc(doc(alice, `schools/${SCHOOL}/boardMetas/b1`), { label: "あ".repeat(31) })));
await t("🔴 게시판 수정: createdBy 넘기기 → 거부", assertFails(updateDoc(doc(alice, `schools/${SCHOOL}/boardMetas/b1`), { createdBy: "bob" })));
await t("🔴 게시판 수정: 남이 → 거부", assertFails(updateDoc(doc(bob, `schools/${SCHOOL}/boardMetas/b1`), { label: "x" })));

// ── ⑥ 쪽지 방 ─────────────────────────────────────────────
await t("쪽지: 보내기 뒤 방 갱신(앱 그대로)", assertSucceeds(updateDoc(doc(alice, "chats/alice_bob"), {
  lastMessage: "やあ", lastMessageAt: serverTimestamp(), lastSenderUid: "alice",
})));
await t("쪽지: 내 읽음 시각 갱신(앱 그대로)", assertSucceeds(updateDoc(doc(bob, "chats/alice_bob"), { "lastRead.bob": serverTimestamp() })));
await t("쪽지: 상대가 읽은 뒤 나도 읽음 갱신", assertSucceeds(updateDoc(doc(alice, "chats/alice_bob"), { "lastRead.alice": serverTimestamp() })));
await t("🔴 쪽지: 상대의 읽음 시각 바꾸기 → 거부", assertFails(updateDoc(doc(alice, "chats/alice_bob"), { "lastRead.bob": serverTimestamp() })));
await t("🔴 쪽지: relatedPostTitle 바꾸기 → 거부", assertFails(updateDoc(doc(alice, "chats/alice_bob"), { relatedPostTitle: "嘘" })));
await t("🔴 쪽지: 보낸 사람을 상대로 위장 → 거부", assertFails(updateDoc(doc(alice, "chats/alice_bob"), {
  lastMessage: "x", lastMessageAt: serverTimestamp(), lastSenderUid: "bob",
})));
await t("🔴 쪽지: lastMessage 가 거대 → 거부", assertFails(updateDoc(doc(alice, "chats/alice_bob"), {
  lastMessage: "あ".repeat(101), lastMessageAt: serverTimestamp(), lastSenderUid: "alice",
})));
await t("🔴 쪽지: lastMessageAt 을 먼 미래로(목록 맨 위 고정) → 거부", assertFails(updateDoc(doc(alice, "chats/alice_bob"), {
  lastMessage: "x", lastMessageAt: new Date("2999-01-01"), lastSenderUid: "alice",
})));

await env.cleanup();
for (const [s, n] of results) console.log(s, n);
console.log(`${results.filter(([s]) => s === "PASS").length}/${results.length} passed`);
process.exit(results.some(([s]) => s === "FAIL") ? 1 : 0);
