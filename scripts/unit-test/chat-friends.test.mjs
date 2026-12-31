// 쪽지 · 친구 서비스
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { __reset, __seed, __get, __paths, stats, Timestamp } from "./fakes/firestore.mjs";
import * as chat from "../../src/services/chatService.ts";
import * as fr from "../../src/services/friendRequestService.ts";

beforeEach(() => __reset());

test("isChatUnread: 내가 마지막에 보냈으면 안 읽음 아님 / 읽은 시각보다 새 쪽지면 안 읽음", () => {
  const base = { id: "a_b", participants: ["a", "b"], lastMessage: "hi", lastMessageAt: 100, lastSenderUid: "b" };
  assert.equal(chat.isChatUnread(base, "a"), true);
  assert.equal(chat.isChatUnread({ ...base, lastRead: { a: 100 } }, "a"), false);
  assert.equal(chat.isChatUnread({ ...base, lastRead: { a: 99 } }, "a"), true);
  assert.equal(chat.isChatUnread({ ...base, lastSenderUid: "a" }, "a"), false);
  assert.equal(chat.isChatUnread({ ...base, lastMessage: "" }, "a"), false);
});

test("🛡 toChatRoom: 상대가 넣은 이상한 값으로 목록이 멈추지 않게 글자만 통과", () => {
  const room = chat.toChatRoom("a_b", { participants: ["a", "b"], relatedPostTitle: { evil: 1 }, lastMessage: ["x"], lastMessageAt: "bad", createdAt: Timestamp.fromMillis(5) });
  assert.equal(room.relatedPostTitle, "");
  assert.equal(room.lastMessage, "");
  assert.equal(room.lastMessageAt, 0);
  assert.equal(room.createdAt, 5);
  assert.equal(chat.toChatRoom("a_b", { relatedPostTitle: "あ".repeat(500) }).relatedPostTitle.length, 100);
});

test("messagePreview: 40자에서 자르고, 사진만 보내면 [写真]", () => {
  assert.equal(chat.messagePreview("こんにちは", 0), "こんにちは");
  assert.equal(chat.messagePreview("", 2), "[写真]");
  assert.equal(chat.messagePreview("", 0), "");
  assert.equal(chat.messagePreview("a".repeat(41), 0), "a".repeat(40) + "…");
});

test("getOrCreateChat → sendMessage: 방 id 는 두 사람 uid 순서와 무관, 쪽지와 목록 갱신이 한 번에", async () => {
  const id1 = await chat.getOrCreateChat("zed", "amy", "教科書ゆずります");
  const id2 = await chat.getOrCreateChat("amy", "zed", "別の題名");
  assert.equal(id1, "amy_zed");
  assert.equal(id2, id1);
  assert.equal(__get("chats/amy_zed").relatedPostTitle, "教科書ゆずります", "이미 있는 방은 덮어쓰지 않는다");
  await chat.sendMessage(id1, "amy", "こんにちは");
  const room = __get("chats/amy_zed");
  assert.equal(room.lastMessage, "こんにちは");
  assert.equal(room.lastSenderUid, "amy");
  assert.equal(__paths("chats/amy_zed/messages/").length, 1);
});

test("sendMessage: 방이 없으면 쪽지도 남지 않는다(둘 다 성공하거나 둘 다 실패)", async () => {
  await assert.rejects(chat.sendMessage("no_room", "amy", "hi"));
  assert.equal(__paths("chats/no_room/messages/").length, 0);
});

test("💰 subscribeToMessages: 최근 100통만 구독 (2,000통 방 → 읽기 100회)", async () => {
  __seed("chats/a_b", { participants: ["a", "b"] });
  for (let i = 1; i <= 2000; i++) __seed(`chats/a_b/messages/m${String(i).padStart(4, "0")}`, { senderUid: "a", text: `t${i}`, createdAt: Timestamp.fromMillis(i) });
  stats.reads = 0;
  let got = [];
  const unsub = chat.subscribeToMessages("a_b", (m) => { got = m; });
  assert.equal(got.length, chat.MESSAGE_PAGE);
  assert.equal(got[got.length - 1].text, "t2000", "가장 새 쪽지가 맨 아래");
  assert.equal(got[0].text, "t1901");
  assert.equal(stats.reads, 100, "예전에는 2,000회");
  unsub();
  let more = [];
  chat.subscribeToMessages("a_b", (m) => { more = m; }, 200)();
  assert.equal(more.length, 200, "「이전 쪽지 보기」로 100통씩 늘린다");
});

test("pairId: 순서와 무관하게 같은 id", () => {
  assert.equal(fr.pairId("b", "a"), "a_b");
  assert.equal(fr.pairId("a", "b"), "a_b");
});

test("sendFriendRequest: 자기 자신·이미 친구·이미 보냄·상대가 먼저 보냄을 구분한다", async () => {
  assert.equal(await fr.sendFriendRequest("a", "a"), "self");
  assert.equal(await fr.sendFriendRequest("a", "b"), "sent");
  assert.equal(await fr.sendFriendRequest("a", "b"), "already-sent");
  assert.equal(await fr.sendFriendRequest("b", "a"), "incoming-exists");
  __seed("friendships/a_c", { participants: ["a", "c"] });
  assert.equal(await fr.sendFriendRequest("c", "a"), "already-friends");
});

test("acceptFriendRequest → removeFriendship: 수락하면 친구, 끊으면 수락한 신청 기록도 지운다", async () => {
  await fr.sendFriendRequest("a", "b");
  const [req] = await fr.fetchReceivedRequests("b");
  await fr.acceptFriendRequest(req);
  assert.deepEqual(__get("friendships/a_b").participants, ["a", "b"]);
  assert.equal(__get("friendships/a_b").requestId, req.id, "규칙이 「정말 수락된 신청인지」 확인하는 값");
  assert.deepEqual(await fr.fetchFriendUids("a"), ["b"]);
  assert.equal((await fr.fetchReceivedRequests("b")).length, 0);
  await fr.removeFriendship("a", "b");
  assert.equal(__get("friendships/a_b"), undefined);
  assert.equal(__paths("friendRequests/").length, 0, "남아 있으면 끊긴 뒤에도 친구를 다시 만들 수 있다");
});

test("addFriendByInvite: 자기 링크·빈 토큰·이미 친구", async () => {
  assert.equal(await fr.addFriendByInvite("a", "a", "tok"), "self");
  assert.equal(await fr.addFriendByInvite("a", "b", ""), "invalid");
  assert.equal(await fr.addFriendByInvite("a", "b", "token-1234567890ab"), "added");
  assert.equal(__get("friendships/a_b").via, "invite");
  assert.equal(await fr.addFriendByInvite("a", "b", "token-1234567890ab"), "already-friends");
});

test("🛡💰 받은 친구 신청: 10,000건을 보내도 50건만 읽는다", async () => {
  for (let i = 0; i < 10000; i++) __seed(`friendRequests/r${i}`, { fromUid: `spam${i}`, toUid: "victim", status: "pending", createdAt: i });
  stats.reads = 0;
  let live = [];
  const unsub = fr.subscribeReceivedRequests("victim", (r) => { live = r; });
  unsub();
  assert.equal(live.length, fr.RECEIVED_REQUESTS_MAX);
  assert.equal(stats.reads, 50, "예전에는 10,000회(앱을 켤 때마다)");
});
