// 게시판(학교·숲) 서비스 — 글·댓글·좋아요·게시판 목록
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { __reset, __seed, __get, stats, Timestamp } from "./fakes/firestore.mjs";
import * as board from "../../src/services/boardService.ts";
import * as lounge from "../../src/services/loungeService.ts";
import { likedIdsAmong } from "../../src/services/likeToggle.ts";

const SD = "meiji.ac.jp";
const P = `schools/${SD}/boards/free/posts`;
beforeEach(() => __reset());

test("createPost: 글과 검색 색인이 함께 생기고, 댓글 수는 0 에서 시작", async () => {
  const id = await board.createPost(SD, "free", "u1", "履修登録の質問", "本文です");
  const post = __get(`${P}/${id}`);
  assert.equal(post.authorUid, "u1");
  assert.equal(post.commentCount, 0);
  assert.ok(post.createdAt instanceof Timestamp, "작성 시각은 서버 시각");
  const idx = __get(`schools/${SD}/postIndex/${id}`);
  assert.equal(idx.boardId, "free");
  assert.ok(idx.grams.includes("履修"));
});

test("fetchPosts: 지운 글은 숨기되, 다음 쪽 유무는 가져온 문서 수로 판단", async () => {
  for (let i = 1; i <= 5; i++) __seed(`${P}/p${i}`, { title: `t${i}`, body: "b", authorUid: "u", createdAt: Timestamp.fromMillis(i), deleted: i === 4 });
  const page1 = await board.fetchPosts(SD, "free", 3);
  assert.deepEqual(page1.posts.map((p) => p.id), ["p5", "p3"]); // p4 는 지운 글
  assert.equal(page1.hasMore, true);
  const page2 = await board.fetchPosts(SD, "free", 3, page1.lastDoc);
  assert.deepEqual(page2.posts.map((p) => p.id), ["p2", "p1"]);
  assert.equal(page2.hasMore, false);
});

test("createComment → softDeleteComment: 댓글 수가 +1, -1 로 맞게 움직인다", async () => {
  const id = await board.createPost(SD, "free", "u1", "題名", "本文");
  await board.createComment(SD, "free", id, "u2", "コメント");
  assert.equal(__get(`${P}/${id}`).commentCount, 1);
  const [c] = await board.fetchComments(SD, "free", id);
  assert.equal(__get(`${P}/${id}`).lastCommentId, c.id);
  await board.softDeleteComment(SD, "free", id, c.id);
  assert.equal(__get(`${P}/${id}`).commentCount, 0);
  assert.equal(__get(`${P}/${id}/comments/${c.id}`).deleted, true, "댓글 문서는 남긴다(법적 대응)");
});

test("toggleLike: 누르면 1, 다시 누르면 0 (좋아요 문서와 숫자가 같이 움직인다)", async () => {
  const id = await board.createPost(SD, "free", "u1", "題名", "本文");
  assert.deepEqual(await board.toggleLike(SD, "free", id, "u2"), { liked: true, likeCount: 1 });
  assert.equal(await board.checkLiked(SD, "free", id, "u2"), true);
  assert.deepEqual(await board.toggleLike(SD, "free", id, "u2"), { liked: false, likeCount: 0 });
  assert.equal(await board.checkLiked(SD, "free", id, "u2"), false);
});

test("💰 fetchLikedCommentIds: 좋아요가 0 인 댓글은 읽지 않는다 (댓글 100개 → 읽기 2회)", async () => {
  const comments = Array.from({ length: 100 }, (_, i) => ({ id: `c${i}`, likeCount: i < 2 ? 1 : 0 }));
  __seed(`${P}/p1/comments/c0/likes/me`, { uid: "me" });
  stats.reads = 0;
  const liked = await board.fetchLikedCommentIds(SD, "free", "p1", comments, "me");
  assert.deepEqual([...liked], ["c0"]);
  assert.equal(stats.reads, 2, "예전에는 100회");
  stats.reads = 0;
  __seed(`lounges/chat/posts/p1/comments/c1/likes/me`, { uid: "me" });
  const liked2 = await lounge.fetchLikedLoungeCommentIds("chat", "p1", comments, "me");
  assert.deepEqual([...liked2], ["c1"]);
  assert.equal(stats.reads, 2);
});

test("likedIdsAmong: likeCount 가 없는 옛 댓글도 0 으로 본다", async () => {
  let calls = 0;
  const liked = await likedIdsAmong([{ id: "a" }, { id: "b", likeCount: 3 }], (id) => ({ id }), async () => { calls++; return { exists: () => true }; });
  assert.deepEqual([...liked], ["b"]);
  assert.equal(calls, 1);
});

test("🛡 fetchCustomBoards: 최대 50개만 읽고, 형식이 이상한 게시판은 버린다", async () => {
  for (let i = 0; i < 300; i++) __seed(`schools/${SD}/boardMetas/b${String(i).padStart(3, "0")}`, { label: `板${i}`, description: "", category: "custom", createdBy: "u", createdAt: Timestamp.fromMillis(i + 1) });
  stats.reads = 0;
  const boards = await board.fetchCustomBoards(SD);
  assert.equal(boards.length, board.CUSTOM_BOARDS_MAX);
  assert.equal(stats.reads, 50, "300개가 있어도 50회");
  assert.equal(boards[0].id, "b000", "오래된 순(먼저 만든 게시판이 남는다)");
});

test("🛡 toBoardMeta: 글자가 아닌 값·'공식' 위장을 걸러 낸다", () => {
  assert.equal(board.toBoardMeta("x", { label: { a: 1 } }), null);
  assert.equal(board.toBoardMeta("x", { label: "" }), null);
  const m = board.toBoardMeta("x", { label: "板", description: 5, category: "official", labelKo: { evil: true }, bodyTemplate: [1], createdAt: "bad" });
  assert.equal(m.category, "custom");
  assert.equal(m.description, "");
  assert.equal("labelKo" in m, false);
  assert.equal("bodyTemplate" in m, false);
  assert.equal(m.createdAt, 0);
});

test("normalizeForSearch: 전각·반각, 대문자·소문자를 같게 본다", () => {
  assert.equal(board.normalizeForSearch("ＴＯＥＩＣ　Ａ"), "toeic a");
  assert.equal(board.normalizeForSearch(null), "");
});

test("fetchBestPosts: 좋아요 0 과 지운 글은 빼고 많은 순으로", async () => {
  __seed(`${P}/a`, { title: "a", body: "b", authorUid: "u", likeCount: 3, createdAt: Timestamp.fromMillis(1) });
  __seed(`${P}/b`, { title: "b", body: "b", authorUid: "u", likeCount: 9, deleted: true, createdAt: Timestamp.fromMillis(2) });
  __seed(`schools/${SD}/boards/question/posts/c`, { title: "c", body: "b", authorUid: "u", likeCount: 5, createdAt: Timestamp.fromMillis(3) });
  __seed(`${P}/d`, { title: "d", body: "b", authorUid: "u", likeCount: 0, createdAt: Timestamp.fromMillis(4) });
  const best = await board.fetchBestPosts(SD, 20, [{ id: "free", label: "自由" }, { id: "question", label: "質問" }]);
  assert.deepEqual(best.map((p) => p.id), ["c", "a"]);
});
