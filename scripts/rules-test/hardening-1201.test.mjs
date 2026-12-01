// firestore.rules 검증: 2026-12-01 점검에서 나온 구멍 6건 (docs/SECURITY-1.1.md §9)
//   ① 쪽지 방을 제3자가 먼저 만들어 대화를 엿봄 / 참가자 바꿔치기
//   ② 친구 신청 status 를 몇 번이든 바꿔 「해제된 뒤 다시 친구」
//   ③ images 에 남의 사진 경로·외부 URL / 익명 게스트의 사진 글
//   ④ createdAt·text 에 엉뚱한 형식(목록이 깨지거나 맨 위에 고정)
//   ⑤ 댓글의 mentionUid·parentId 형식 / 댓글에 images
//   ⑥ 학교를 고르지 않은 사람이 아무 학교에 게시판 만들기
// 🔑 「지금 배포된 앱이 쓰는 모양은 그대로 통과한다」도 같이 확인한다(규칙을 조였는데 앱이 막히면 안 된다).
// 실행: scripts/rules-test 에서 `npm test` (README.md)
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import {
  doc, getDoc, setDoc, addDoc, updateDoc, collection, serverTimestamp, writeBatch, Timestamp, increment,
} from "firebase/firestore";

const RULES = process.argv[2] ?? fileURLToPath(new URL("../../firestore.rules", import.meta.url));
const env = await initializeTestEnvironment({
  projectId: "demo-ichi-hardening",
  firestore: { rules: readFileSync(RULES, "utf8"), host: "127.0.0.1", port: 8085 },
});

const SCHOOL = "meiji.ac.jp";
const POSTS = `schools/${SCHOOL}/boards/free/posts`;
const LOUNGE = "lounges/visa/posts";

await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  for (const u of ["alice", "bob", "mallory", "guest1"]) {
    await setDoc(doc(db, `users/${u}`), { uid: u, schoolDomain: u === "guest1" ? null : SCHOOL });
  }
  // 이미 있는 방(정상) — 참가자 바꿔치기 시험용
  await setDoc(doc(db, "chats/alice_bob"), { participants: ["alice", "bob"], lastMessage: "" });
  // 친구 신청 3종
  await setDoc(doc(db, "friendRequests/r-pending"), { fromUid: "alice", toUid: "bob", status: "pending" });
  await setDoc(doc(db, "friendRequests/r-pending2"), { fromUid: "mallory", toUid: "bob", status: "pending" });
  await setDoc(doc(db, "friendRequests/r-accepted"), { fromUid: "alice", toUid: "mallory", status: "accepted" });
  await setDoc(doc(db, "friendRequests/r-rejected"), { fromUid: "bob", toUid: "mallory", status: "rejected" });
  // 댓글 시험용 글
  await setDoc(doc(db, `${POSTS}/p1`), {
    boardId: "free", schoolDomain: SCHOOL, title: "t", body: "b", authorUid: "alice", commentCount: 0,
  });
});

// 등록 계정(이메일) / 익명 게스트
const registered = (uid) => env.authenticatedContext(uid, { firebase: { sign_in_provider: "password" } }).firestore();
const alice = registered("alice");
const bob = registered("bob");
const mallory = registered("mallory");
const guest = env.authenticatedContext("guest1", { firebase: { sign_in_provider: "anonymous" } }).firestore();

const results = [];
async function t(name, p) {
  try { await p; results.push(["PASS", name]); }
  catch (e) { results.push(["FAIL", name + " :: " + e.message.split("\n")[0]]); }
}

// ── ① 쪽지 방 ─────────────────────────────────────────────
const newRoom = (participants) => ({
  participants, relatedPostTitle: "t", lastMessage: "", lastMessageAt: serverTimestamp(), createdAt: serverTimestamp(),
});
await t("쪽지: 앱 그대로(참가자 [나, 상대]·id 는 정렬) 방 만들기",
  assertSucceeds(setDoc(doc(mallory, "chats/alice_mallory"), newRoom(["mallory", "alice"]))));
await t("🔴 쪽지: 남의 방을 3명으로 먼저 만들기(엿보기) → 거부",
  assertFails(setDoc(doc(mallory, "chats/bob_carol"), newRoom(["bob", "carol", "mallory"]))));
await t("🔴 쪽지: 내가 없는 두 사람의 방 만들기 → 거부",
  assertFails(setDoc(doc(mallory, "chats/bob_carol"), newRoom(["bob", "carol"]))));
await t("🔴 쪽지: id 가 참가자와 안 맞는 방 → 거부",
  assertFails(setDoc(doc(mallory, "chats/anything"), newRoom(["mallory", "alice"]))));
await t("🔴 쪽지: 나 혼자 두 번 들어간 방 → 거부",
  assertFails(setDoc(doc(mallory, "chats/mallory_mallory"), newRoom(["mallory", "mallory"]))));
await t("🔴 쪽지: participants 가 목록이 아님 → 거부",
  assertFails(setDoc(doc(mallory, "chats/mallory_zed"), newRoom({ a: "mallory", b: "zed" }))));
await t("쪽지: 마지막 메시지·읽음 갱신(앱 그대로)",
  assertSucceeds(updateDoc(doc(alice, "chats/alice_bob"), {
    lastMessage: "hi", lastMessageAt: serverTimestamp(), lastSenderUid: "alice", "lastRead.alice": serverTimestamp(),
  })));
await t("🔴 쪽지: 참가자에 사람 추가 → 거부",
  assertFails(updateDoc(doc(alice, "chats/alice_bob"), { participants: ["alice", "bob", "mallory"] })));
await t("🔴 쪽지: 상대를 빼고 나만 남기기 → 거부",
  assertFails(updateDoc(doc(alice, "chats/alice_bob"), { participants: ["alice"] })));
await t("🔴 쪽지: 참가자가 아닌 사람이 방 수정 → 거부",
  assertFails(updateDoc(doc(mallory, "chats/alice_bob"), { lastMessage: "x" })));

const msgs = collection(alice, "chats/alice_bob/messages");
await t("메시지: 앱 그대로(글)", assertSucceeds(addDoc(msgs, { senderUid: "alice", text: "hi", createdAt: serverTimestamp() })));
await t("메시지: 사진만(글은 빈 문자열)",
  assertSucceeds(addDoc(msgs, { senderUid: "alice", text: "", images: ["uploads/alice/1-abc.jpg"], createdAt: serverTimestamp() })));
await t("🔴 메시지: text 가 문자열이 아님(상대 화면이 깨짐) → 거부",
  assertFails(addDoc(msgs, { senderUid: "alice", text: { a: 1 }, createdAt: serverTimestamp() })));
await t("🔴 메시지: text 없음 → 거부",
  assertFails(addDoc(msgs, { senderUid: "alice", createdAt: serverTimestamp() })));
await t("🔴 메시지: 시각을 마음대로 → 거부",
  assertFails(addDoc(msgs, { senderUid: "alice", text: "x", createdAt: Timestamp.fromMillis(32503680000000) })));
await t("🔴 메시지: 남의 사진 경로 → 거부",
  assertFails(addDoc(msgs, { senderUid: "alice", text: "", images: ["uploads/bob/1-abc.jpg"], createdAt: serverTimestamp() })));

// 구 경로 schools/{sd}/chats 는 닫혔다(#91, 2026-12-01) — 올바른 모양이어도 전부 거부.
// 여기를 다시 열면 「방 먼저 만들어 엿보기」가 구 경로에서 되살아난다(자세한 시험은 chats.test.mjs)
await t("🔴 구 경로 쪽지: 올바른 2명 방도 → 거부(경로가 닫힘)",
  assertFails(setDoc(doc(alice, `schools/${SCHOOL}/chats/alice_bob`), { participants: ["alice", "bob"], lastMessageAt: serverTimestamp() })));
await t("🔴 구 경로 쪽지: 3명 방 → 거부",
  assertFails(setDoc(doc(mallory, `schools/${SCHOOL}/chats/bob_carol`), { participants: ["bob", "carol", "mallory"] })));
await t("🔴 구 경로 쪽지: 방 읽기 → 거부",
  assertFails(getDoc(doc(alice, `schools/${SCHOOL}/chats/alice_bob`))));

// ── ② 친구 신청 status ─────────────────────────────────────
await t("친구: 받은 사람이 거절(pending → rejected)",
  assertSucceeds(updateDoc(doc(bob, "friendRequests/r-pending2"), { status: "rejected" })));
{
  const b = writeBatch(bob);
  b.update(doc(bob, "friendRequests/r-pending"), { status: "accepted" });
  b.set(doc(bob, "friendships/alice_bob"), { participants: ["alice", "bob"], requestId: "r-pending", createdAt: Date.now() });
  await t("친구: 승인(pending → accepted + 친구 관계, 앱 그대로)", assertSucceeds(b.commit()));
}
await t("🔴 친구: 승인한 신청을 다른 값으로 바꿔 두기(parked) → 거부",
  assertFails(updateDoc(doc(mallory, "friendRequests/r-accepted"), { status: "parked" })));
await t("🔴 친구: 승인한 신청을 pending 으로 되돌리기 → 거부",
  assertFails(updateDoc(doc(mallory, "friendRequests/r-accepted"), { status: "pending" })));
await t("🔴 친구: 거절한 신청을 나중에 승인으로 → 거부",
  assertFails(updateDoc(doc(mallory, "friendRequests/r-rejected"), { status: "accepted" })));
await t("🔴 친구: pending 을 이상한 값으로 → 거부",
  assertFails(updateDoc(doc(mallory, "friendRequests/r-accepted"), { status: "whatever" })));

// ── ③ images / ④ createdAt ────────────────────────────────
const post = (uid, over = {}) => ({
  boardId: "free", schoolDomain: SCHOOL, title: "t", body: "b", authorUid: uid, commentCount: 0,
  createdAt: serverTimestamp(), ...over,
});
await t("글: 앱 그대로(사진 없음)", assertSucceeds(addDoc(collection(alice, POSTS), post("alice"))));
await t("글: 익명 게스트도 글만은 쓸 수 있다(숲)",
  assertSucceeds(addDoc(collection(guest, LOUNGE), { loungeId: "visa", title: "t", body: "b", authorUid: "guest1", commentCount: 0, likeCount: 0, createdAt: serverTimestamp() })));
await t("글: 내 사진 4장", assertSucceeds(addDoc(collection(alice, POSTS), post("alice", {
  images: ["uploads/alice/1-a.jpg", "uploads/alice/2-b.png", "uploads/alice/3-c.webp", "uploads/alice/4-d.jpg"],
}))));
await t("글: images 가 빈 목록(게스트도)",
  assertSucceeds(addDoc(collection(guest, LOUNGE), { loungeId: "visa", title: "t", body: "b", authorUid: "guest1", commentCount: 0, likeCount: 0, createdAt: serverTimestamp(), images: [] })));
await t("🔴 글: 5장 → 거부", assertFails(addDoc(collection(alice, POSTS), post("alice", {
  images: ["uploads/alice/1.jpg", "uploads/alice/2.jpg", "uploads/alice/3.jpg", "uploads/alice/4.jpg", "uploads/alice/5.jpg"],
}))));
await t("🔴 글: 남의 사진 경로(재게시) → 거부",
  assertFails(addDoc(collection(alice, POSTS), post("alice", { images: ["uploads/bob/1-a.jpg"] }))));
await t("🔴 글: 4번째만 남의 경로 → 거부", assertFails(addDoc(collection(alice, POSTS), post("alice", {
  images: ["uploads/alice/1.jpg", "uploads/alice/2.jpg", "uploads/alice/3.jpg", "uploads/bob/4.jpg"],
}))));
await t("🔴 글: 외부 URL → 거부",
  assertFails(addDoc(collection(alice, POSTS), post("alice", { images: ["https://evil.example/p.gif"] }))));
await t("🔴 글: 경로 밖으로 나가기(../) → 거부",
  assertFails(addDoc(collection(alice, POSTS), post("alice", { images: ["uploads/alice/../bob/1.jpg"] }))));
await t("🔴 글: images 안에 문자열이 아닌 것 → 거부",
  assertFails(addDoc(collection(alice, POSTS), post("alice", { images: [{ url: "x" }] }))));
await t("🔴 글: 익명 게스트가 사진 경로를 직접 적기 → 거부",
  assertFails(addDoc(collection(guest, LOUNGE), { loungeId: "visa", title: "t", body: "b", authorUid: "guest1", commentCount: 0, likeCount: 0, createdAt: serverTimestamp(), images: ["uploads/guest1/1.jpg"] })));
await t("🔴 글: createdAt 이 문자열(목록 맨 앞에 박힘) → 거부",
  assertFails(addDoc(collection(alice, POSTS), post("alice", { createdAt: "zzz" }))));
await t("🔴 글: createdAt 이 2999년(맨 위 고정) → 거부",
  assertFails(addDoc(collection(alice, POSTS), post("alice", { createdAt: Timestamp.fromMillis(32503680000000) }))));
await t("🔴 글: createdAt 없음 → 거부",
  assertFails(addDoc(collection(alice, POSTS), { boardId: "free", schoolDomain: SCHOOL, title: "t", body: "b", authorUid: "alice", commentCount: 0 })));
await t("🔴 숲 글: createdAt 이 숫자 → 거부",
  assertFails(addDoc(collection(alice, LOUNGE), { loungeId: "visa", title: "t", body: "b", authorUid: "alice", commentCount: 0, likeCount: 0, createdAt: 1 })));

// ── ⑤ 댓글 ────────────────────────────────────────────────
const comment = (over = {}) => ({
  postId: "p1", body: "c", authorUid: "bob", parentId: null, mentionUid: null, likeCount: 0, createdAt: serverTimestamp(), ...over,
});
async function writeComment(db, id, data) {
  // 앱과 같은 배치: 댓글 + 글의 댓글 수 +1 (boardService.createComment)
  const b = writeBatch(db);
  b.set(doc(db, `${POSTS}/p1/comments/${id}`), data);
  b.update(doc(db, `${POSTS}/p1`), { commentCount: increment(1), lastCommentId: id });
  return b.commit();
}
await t("댓글: 앱 그대로", assertSucceeds(writeComment(bob, "c1", comment())));
await t("댓글: 답글(mentionUid·parentId 문자열)",
  assertSucceeds(writeComment(bob, "c2", comment({ parentId: "c1", mentionUid: "alice" }))));
await t("🔴 댓글: mentionUid 가 문자열이 아님 → 거부",
  assertFails(writeComment(bob, "c3", comment({ mentionUid: ["alice", "mallory"] }))));
await t("🔴 댓글: parentId 가 문자열이 아님 → 거부",
  assertFails(writeComment(bob, "c4", comment({ parentId: 1 }))));
await t("🔴 댓글: images 붙이기 → 거부",
  assertFails(writeComment(bob, "c5", comment({ images: ["uploads/bob/1.jpg"] }))));
await t("🔴 댓글: createdAt 이 문자열 → 거부",
  assertFails(writeComment(bob, "c6", comment({ createdAt: "zzz" }))));

// ── ⑥ 게시판 만들기 ───────────────────────────────────────
const meta = (uid, over = {}) => ({
  label: "ゼミ", description: "d", category: "custom", createdBy: uid, createdAt: serverTimestamp(), ...over,
});
await t("게시판 만들기: 그 학교 학생(앱 그대로)",
  assertSucceeds(addDoc(collection(alice, `schools/${SCHOOL}/boardMetas`), meta("alice"))));
await t("🔴 게시판 만들기: 학교를 안 고른 게스트 → 거부",
  assertFails(addDoc(collection(guest, `schools/${SCHOOL}/boardMetas`), meta("guest1"))));
await t("🔴 게시판 만들기: 다른 학교에 → 거부",
  assertFails(addDoc(collection(alice, "schools/waseda.jp/boardMetas"), meta("alice"))));
await t("🔴 게시판 만들기: createdAt 이 문자열(목록이 깨짐) → 거부",
  assertFails(addDoc(collection(alice, `schools/${SCHOOL}/boardMetas`), meta("alice", { createdAt: "zzz" }))));
await t("🔴 게시판 만들기: description 이 문자열이 아님 → 거부",
  assertFails(addDoc(collection(alice, `schools/${SCHOOL}/boardMetas`), meta("alice", { description: ["x"] }))));

await env.cleanup();
for (const [s, n] of results) console.log(s, n);
console.log(`${results.filter(([s]) => s === "PASS").length}/${results.length} passed`);
process.exit(results.some(([s]) => s === "FAIL") ? 1 : 0);
