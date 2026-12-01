// 가입자·활동 통계 (읽기 전용 · 합계만 출력) — 「지금 몇 명이 쓰고 있나」를 1분 안에 보는 용도.
//
//   node user-stats.mjs
//   node user-stats.mjs --key keys/serviceAccount.json
//   node user-stats.mjs --json            # 숫자만 JSON 으로(스프레드시트에 붙일 때)
//
// 왜 필요한가: 앱에 분석 도구(Firebase Analytics 등)를 넣지 않았다(STORE-PRIVACY-LABELS — 추적 없음).
//   스토어 콘솔은 다운로드 수만 알려 주고, Firebase 콘솔은 가입자 총수를 숫자로 보여 주지 않는다.
//   → Auth 와 Firestore 를 직접 세어 「가입 → 학교 선택 → 시간표 → 친구 → 글」 깔때기를 본다.
//
// 성질:
//   - 🔴 **이메일·uid·닉네임·글 내용은 출력하지 않는다.** 합계와 학교별 인원만 낸다
//     (학교별 인원이 3명 미만인 학교는 「その他」로 묶는다 — 한 사람을 가리키지 않게)
//   - 읽기 수: Auth 목록(무료) + users·시간표·글·댓글 등을 1번씩(2026-12 기준 1,500건 안팎)
//   - 「활동」은 Auth 의 마지막 토큰 갱신 시각(lastRefreshTime)으로 본다. 앱을 열면 갱신되므로
//     「최근 7일에 앱을 연 사람」의 근사치다(정확한 DAU 는 아니다)

import { readFile } from "node:fs/promises";
import { initializeApp, cert } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, Timestamp } from "firebase-admin/firestore";

const argv = process.argv.slice(2);
const opt = (name) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const keyPath = opt("key") ?? "keys/serviceAccount.json";
const asJson = argv.includes("--json");

initializeApp({ credential: cert(JSON.parse(await readFile(keyPath, "utf8"))) });
const auth = getAuth();
const db = getFirestore();

const now = Date.now();
const DAY = 24 * 3600 * 1000;
const within = (ms, days) => ms !== null && now - ms <= days * DAY;
const parse = (s) => (s ? Date.parse(s) : null);

// ── Auth: 전체 · 등록(이메일) / 게스트(익명) · 최근 가입 · 최근 활동
const a = { total: 0, registered: 0, guest: 0, new1: 0, new7: 0, new30: 0, active1: 0, active7: 0, active30: 0, regActive7: 0 };
let token;
do {
  const page = await auth.listUsers(1000, token);
  for (const u of page.users) {
    a.total++;
    const registered = u.providerData.length > 0;
    if (registered) a.registered++; else a.guest++;
    const created = parse(u.metadata.creationTime);
    const active = parse(u.metadata.lastRefreshTime) ?? parse(u.metadata.lastSignInTime);
    if (within(created, 1)) a.new1++;
    if (within(created, 7)) a.new7++;
    if (within(created, 30)) a.new30++;
    if (within(active, 1)) a.active1++;
    if (within(active, 7)) { a.active7++; if (registered) a.regActive7++; }
    if (within(active, 30)) a.active30++;
  }
  token = page.pageToken;
} while (token);

// ── users: 학교 선택 · 언어
const users = await db.collection("users").select("schoolDomain", "language").get();
const bySchool = new Map();
let noSchool = 0;
for (const d of users.docs) {
  const s = d.get("schoolDomain");
  if (typeof s === "string" && s) bySchool.set(s, (bySchool.get(s) ?? 0) + 1);
  else noSchool++;
}
const schools = [...bySchool].sort((x, y) => y[1] - x[1]);
const shown = schools.filter(([, n]) => n >= 3);
const smallSum = schools.filter(([, n]) => n < 3).reduce((s, [, n]) => s + n, 0);

// ── 시간표: 이번 학기 문서가 있고 수업이 1개 이상인 사람
function currentSemesterKey(d = new Date()) {
  const m = d.getMonth() + 1; // 4〜9 = 春 / 10〜3 = 秋 (1〜3月 は前年度の秋)
  const year = m <= 3 ? d.getFullYear() - 1 : d.getFullYear();
  return `${year}-${m >= 4 && m <= 9 ? "春" : "秋"}`;
}
const semKey = currentSemesterKey();
const tts = await db.collectionGroup("timetables").select("sessions", "visibility").get();
let ttAny = new Set(), ttNow = 0, ttNowPrivate = 0, otherClassUsers = 0;
for (const d of tts.docs) {
  const sessions = d.get("sessions");
  if (!Array.isArray(sessions) || sessions.length === 0) continue;
  const uid = d.ref.parent.parent?.id;
  if (uid) ttAny.add(uid);
  if (d.id === semKey) {
    ttNow++;
    if (d.get("visibility") === "private") ttNowPrivate++;
    if (sessions.some((s) => s && s.day == null)) otherClassUsers++;
  }
}

// ── 친구 · 글 · 댓글 · 쪽지 · 강의평 · 알림 기기
const [friendships, posts, comments, chats, reviews, pushTokens, reports] = await Promise.all([
  db.collection("friendships").select("participants").get(),
  db.collectionGroup("posts").select("createdAt", "authorUid", "deleted", "images").get(),
  db.collectionGroup("comments").select("createdAt", "authorUid").get(),
  db.collection("chats").select("lastMessageAt").get(),
  db.collectionGroup("reviews").count().get(),
  db.collection("pushTokens").select("uid", "platform").get(),
  db.collection("reports").select("status").get(),
]);
const friendUsers = new Set();
for (const f of friendships.docs) for (const u of f.get("participants") ?? []) friendUsers.add(u);
const ms = (v) => (v instanceof Timestamp ? v.toMillis() : typeof v === "number" ? v : null);
const operators = new Set((await db.collection("operators").select().get()).docs.map((d) => d.id));
const livePosts = posts.docs.filter((d) => d.get("deleted") !== true);
const userPosts = livePosts.filter((d) => !operators.has(d.get("authorUid")));
const posts7 = userPosts.filter((d) => within(ms(d.get("createdAt")), 7)).length;
const userComments = comments.docs.filter((d) => !operators.has(d.get("authorUid")));
const comments7 = userComments.filter((d) => within(ms(d.get("createdAt")), 7)).length;
const writers = new Set([...userPosts, ...userComments].map((d) => d.get("authorUid")));
const chats7 = chats.docs.filter((d) => within(ms(d.get("lastMessageAt")), 7)).length;
const photoPosts = livePosts.filter((d) => Array.isArray(d.get("images")) && d.get("images").length > 0).length;
const pushUsers = new Set(pushTokens.docs.map((d) => d.get("uid")));
const pushByPlatform = {};
for (const d of pushTokens.docs) pushByPlatform[d.get("platform") ?? "?"] = (pushByPlatform[d.get("platform") ?? "?"] ?? 0) + 1;
const pendingReports = reports.docs.filter((d) => (d.get("status") ?? "pending") === "pending").length;

const out = {
  date: new Date().toISOString().slice(0, 10),
  accounts: { total: a.total, registered: a.registered, guest: a.guest },
  newAccounts: { last1d: a.new1, last7d: a.new7, last30d: a.new30 },
  active: { last1d: a.active1, last7d: a.active7, last30d: a.active30, registeredLast7d: a.regActive7 },
  school: { chosen: users.size - noSchool, notChosen: noSchool, schools: schools.length },
  timetable: { semester: semKey, usersThisSemester: ttNow, privateThisSemester: ttNowPrivate, usersAnySemester: ttAny.size, withOtherClasses: otherClassUsers },
  friends: { friendships: friendships.size, usersWithFriend: friendUsers.size },
  content: {
    posts: livePosts.length, postsByUsers: userPosts.length, postsByUsersLast7d: posts7,
    commentsByUsers: userComments.length, commentsByUsersLast7d: comments7,
    distinctWriters: writers.size, photoPosts, reviews: reviews.data().count,
  },
  chats: { rooms: chats.size, activeLast7d: chats7 },
  push: { devices: pushTokens.size, users: pushUsers.size, byPlatform: pushByPlatform },
  reports: { total: reports.size, pending: pendingReports },
};

if (asJson) {
  console.log(JSON.stringify(out, null, 1));
  process.exit(0);
}

const pct = (n, d) => (d ? ` (${Math.round((n / d) * 100)}%)` : "");
console.log(`\n大学の森 — 가입자·활동 통계  ${out.date}\n`);
console.log(`계정        전체 ${a.total}  = 등록(이메일) ${a.registered}${pct(a.registered, a.total)} + 게스트 ${a.guest}`);
console.log(`새 계정     어제~오늘 ${a.new1} · 7일 ${a.new7} · 30일 ${a.new30}`);
console.log(`앱을 연 사람(근사)  1일 ${a.active1} · 7일 ${a.active7} · 30일 ${a.active30}   (7일 중 등록 계정 ${a.regActive7})`);
console.log(`학교 선택   ${out.school.chosen}명${pct(out.school.chosen, users.size)} · 미선택 ${noSchool}명 · 학교 ${schools.length}곳`);
for (const [s, n] of shown.slice(0, 15)) console.log(`              ${String(n).padStart(4)}  ${s}`);
if (shown.length > 15) console.log(`              …외 ${shown.length - 15}곳`);
if (smallSum) console.log(`              ${String(smallSum).padStart(4)}  (3명 미만인 학교 합계)`);
console.log(`시간표      이번 학기(${semKey}) ${ttNow}명${pct(ttNow, a.total)} · 그중 비공개 ${ttNowPrivate} · 「その他」 수업 있는 사람 ${otherClassUsers} · 한 번이라도 만든 사람 ${ttAny.size}`);
console.log(`친구        관계 ${friendships.size}쌍 · 친구가 1명 이상인 사람 ${friendUsers.size}명${pct(friendUsers.size, a.total)}`);
console.log(`글·댓글     (운영 계정 제외) 글 ${userPosts.length} · 댓글 ${userComments.length} · 쓴 사람 ${writers.size}명 / 최근 7일 글 ${posts7} · 댓글 ${comments7}`);
console.log(`            전체 글 ${livePosts.length}(운영 시딩 포함) · 사진 글 ${photoPosts} · 강의평 ${out.content.reviews}`);
console.log(`쪽지        방 ${chats.size} · 최근 7일 대화 ${chats7}`);
console.log(`알림        기기 ${pushTokens.size}대(${Object.entries(pushByPlatform).map(([k, v]) => `${k} ${v}`).join(" · ") || "-"}) · 사람 ${pushUsers.size}명`);
console.log(`신고        전체 ${reports.size} · 미처리 ${pendingReports}${pendingReports ? "  ← 🔴 24시간 안에 처리(약관)" : ""}\n`);
process.exit(0);
