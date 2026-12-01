// 2026-12-01 점검에서 찾은 구멍이 **실제 데이터에서 악용된 흔적이 있는지** 본다 (docs/SECURITY-1.1.md §9).
//
//   node audit-abuse.mjs                              # 점검만. 아무것도 쓰지 않는다
//   node audit-abuse.mjs --key keys/serviceAccount.json
//
// 보는 것 (전부 읽기 전용. 🔴 글·쪽지의 **내용은 출력하지 않는다** — 문서 경로와 개수만):
//   ① 쪽지 방: 참가자가 2명이 아니거나, 방 id 가 두 사람의 uid 와 안 맞는 방 (방 선점 엿보기의 흔적)
//   ② 쪽지 메시지: text 가 문자열이 아닌 것 · 보낸 사람이 참가자가 아닌 것 · images 가 본인 경로가 아닌 것
//   ③ 친구 신청: status 가 pending/accepted/rejected 가 아닌 것 (「parked」 재친구 수법의 흔적)
//   ④ 글(학교 게시판·숲): createdAt 이 시각이 아니거나 미래 · images 가 본인 폴더 경로가 아닌 것 · 익명으로 사진
//   ⑤ 댓글: images 가 있는 것 · mentionUid/parentId 형식이 이상한 것 · createdAt 이상
//   ⑥ 게시판 메타: createdAt 이상
//   ⑦ 올라간 사진(Storage uploads/): 형식별 장수 · 위치정보(Exif GPS)가 든 JPEG · 원본 형식(HEIC 등) — 파일 머리의 Exif 만 읽는다
//
// 읽기 수: 방·메시지·신청·글·댓글을 전부 1번씩 읽는다(2026-12 기준 수백~수천 건). 큰 서비스가 되면 범위를 좁힐 것.
// 못 보는 것: Storage 의 **목록 조회가 있었는지**는 기록이 없어 알 수 없다(규칙을 고쳐 막는 것만 가능).

import { readFile } from "node:fs/promises";
import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";

const argv = process.argv.slice(2);
const opt = (name) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const keyPath = opt("key") ?? "keys/serviceAccount.json";

initializeApp({ credential: cert(JSON.parse(await readFile(keyPath, "utf8"))) });
const db = getFirestore();

const now = Date.now();
const FUTURE_SLACK_MS = 10 * 60 * 1000; // 서버·단말 시계 오차
const OWN_PATH = (uid) => new RegExp(`^uploads/${String(uid).replace(/[^A-Za-z0-9:_-]/g, "")}/[A-Za-z0-9._-]{1,80}$`);

const findings = [];
const add = (kind, path, detail) => findings.push({ kind, path, detail });

function badCreatedAt(v) {
  if (v === undefined || v === null) return "없음";
  if (!(v instanceof Timestamp)) return `시각이 아님(${typeof v})`;
  if (v.toMillis() > now + FUTURE_SLACK_MS) return `미래(${v.toDate().toISOString().slice(0, 10)})`;
  return null;
}
function badImages(images, ownerUid) {
  if (images === undefined) return null;
  if (!Array.isArray(images)) return "목록이 아님";
  if (images.length > 4) return `${images.length}장`;
  const own = OWN_PATH(ownerUid);
  const foreign = images.filter((p) => typeof p !== "string" || !own.test(p)).length;
  return foreign ? `본인 경로가 아닌 것 ${foreign}개` : null;
}

// ① ② 쪽지
const chats = await db.collection("chats").get();
let messageCount = 0;
for (const c of chats.docs) {
  const p = c.data().participants;
  const okShape = Array.isArray(p) && p.length === 2 && p.every((x) => typeof x === "string") && p[0] !== p[1];
  if (!okShape) add("① 쪽지 방 참가자", c.ref.path, `participants ${Array.isArray(p) ? p.length + "명" : typeof p}`);
  else if (c.id !== `${p[0]}_${p[1]}` && c.id !== `${p[1]}_${p[0]}`) add("① 쪽지 방 id", c.ref.path, "id 가 참가자와 안 맞음");
  if (c.data().lastMessage !== undefined && typeof c.data().lastMessage !== "string") add("② 쪽지 미리보기", c.ref.path, "lastMessage 가 문자열이 아님");
  const msgs = await c.ref.collection("messages").get();
  messageCount += msgs.size;
  for (const m of msgs.docs) {
    const d = m.data();
    if (typeof d.text !== "string") add("② 메시지 text", m.ref.path, `text 가 ${typeof d.text}`);
    if (Array.isArray(p) && !p.includes(d.senderUid)) add("② 메시지 보낸 사람", m.ref.path, "참가자가 아님");
    const bi = badImages(d.images, d.senderUid);
    if (bi) add("② 메시지 images", m.ref.path, bi);
  }
}

// ③ 친구 신청
const reqs = await db.collection("friendRequests").get();
for (const r of reqs.docs) {
  const s = r.data().status;
  if (!["pending", "accepted", "rejected"].includes(s)) add("③ 친구 신청 status", r.ref.path, `status = ${JSON.stringify(s)}`);
}

// ④ 글 (학교 게시판 + 숲). collectionGroup("posts") 는 둘 다 잡는다
const posts = await db.collectionGroup("posts").get();
let anonImagePosts = 0;
for (const p of posts.docs) {
  const d = p.data();
  const bc = badCreatedAt(d.createdAt);
  if (bc) add("④ 글 createdAt", p.ref.path, bc);
  const bi = badImages(d.images, d.authorUid);
  if (bi) add("④ 글 images", p.ref.path, bi);
  if (Array.isArray(d.images) && d.images.length > 0) anonImagePosts += 0; // 익명 여부는 Auth 를 봐야 해서 여기선 세지 않는다
}

// ⑤ 댓글
const comments = await db.collectionGroup("comments").get();
for (const c of comments.docs) {
  const d = c.data();
  const bc = badCreatedAt(d.createdAt);
  if (bc) add("⑤ 댓글 createdAt", c.ref.path, bc);
  if (d.images !== undefined) add("⑤ 댓글 images", c.ref.path, "댓글에 images");
  if (d.mentionUid != null && typeof d.mentionUid !== "string") add("⑤ 댓글 mentionUid", c.ref.path, typeof d.mentionUid);
  if (d.parentId != null && typeof d.parentId !== "string") add("⑤ 댓글 parentId", c.ref.path, typeof d.parentId);
}

// ⑥ 게시판 메타
const metas = await db.collectionGroup("boardMetas").get();
for (const m of metas.docs) {
  const bc = badCreatedAt(m.data().createdAt);
  if (bc) add("⑥ 게시판 메타 createdAt", m.ref.path, bc);
}

// ⑦ 올라간 사진: 형식과 위치정보(Exif GPS) 유무. 🔴 사진 내용은 보지 않는다 — 파일 머리(최대 256KB)의 Exif 만 읽는다.
//    1.1.0 앱(축소 부품 없음)은 아이폰 HEIC 원본·안드로이드 Exif 복사본이 그대로 올라갈 수 있었다(2026-12-01 수정).
function jpegHasGps(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null; // JPEG 아님
  let o = 2;
  while (o + 4 <= buf.length && buf[o] === 0xff) {
    const marker = buf[o + 1];
    if (marker === 0xda || marker === 0xd9) break; // 화상 데이터 시작
    const len = buf.readUInt16BE(o + 2);
    if (marker === 0xe1 && buf.slice(o + 4, o + 8).toString("latin1") === "Exif" && buf[o + 8] === 0 && buf[o + 9] === 0) {
      const t = o + 10; // TIFF 머리
      if (t + 8 > buf.length) return false;
      const le = buf.slice(t, t + 2).toString("latin1") === "II";
      const u16 = (p) => (le ? buf.readUInt16LE(p) : buf.readUInt16BE(p));
      const u32 = (p) => (le ? buf.readUInt32LE(p) : buf.readUInt32BE(p));
      const ifd0 = t + u32(t + 4);
      if (ifd0 + 2 > buf.length) return false;
      const n = u16(ifd0);
      for (let i = 0; i < n; i++) {
        const e = ifd0 + 2 + i * 12;
        if (e + 12 > buf.length) break;
        if (u16(e) === 0x8825) { // GPSInfo 포인터
          const gps = t + u32(e + 8);
          if (gps + 2 > buf.length) return true; // 포인터는 있는데 범위 밖 = 있다고 본다
          const gn = u16(gps);
          for (let j = 0; j < gn; j++) {
            const ge = gps + 2 + j * 12;
            if (ge + 12 > buf.length) break;
            const tag = u16(ge);
            if (tag === 0x0002 || tag === 0x0004) return true; // 위도·경도
          }
          return false;
        }
      }
      return false;
    }
    o += 2 + len;
  }
  return false;
}
let uploads = { total: 0, byType: {}, gps: [], raw: [], bucket: null };
try {
  const { getStorage } = await import("firebase-admin/storage");
  const pid = JSON.parse(await readFile(keyPath, "utf8")).project_id;
  for (const name of [`${pid}.firebasestorage.app`, `${pid}.appspot.com`]) {
    try {
      const bucket = getStorage().bucket(name);
      const [files] = await bucket.getFiles({ prefix: "uploads/" });
      uploads.bucket = name;
      for (const f of files) {
        uploads.total++;
        const type = f.metadata.contentType ?? "?";
        uploads.byType[type] = (uploads.byType[type] ?? 0) + 1;
        if (/hei[cf]|tiff|avif/i.test(type)) { uploads.raw.push(f.name); continue; }
        if (/jpeg/i.test(type)) {
          const [head] = await f.download({ start: 0, end: 256 * 1024 - 1 });
          if (jpegHasGps(head) === true) uploads.gps.push(f.name);
        }
      }
      break;
    } catch (e) { if (!/does not exist|notFound|404/i.test(String(e?.message))) throw e; }
  }
} catch (e) { console.log("⑦ Storage 점검 실패:", String(e?.message ?? e).slice(0, 160)); }
const maskUid = (path) => path.replace(new RegExp("^uploads/([A-Za-z0-9]{4})[A-Za-z0-9]*/"), "uploads/$1…/");
if (uploads.bucket) {
  console.log(`⑦ 올라간 사진 ${uploads.total}장 (${Object.entries(uploads.byType).map(([k, v]) => `${k} ${v}`).join(" · ") || "없음"})`);
  if (uploads.gps.length) { console.log(`  🔴 위치정보(GPS)가 들어 있는 JPEG ${uploads.gps.length}장:`); uploads.gps.slice(0, 30).forEach((n) => console.log(`    ${maskUid(n)}`)); }
  if (uploads.raw.length) { console.log(`  🔴 원본 형식 그대로(HEIC 등 — 위치정보가 들어 있을 수 있다) ${uploads.raw.length}장:`); uploads.raw.slice(0, 30).forEach((n) => console.log(`    ${maskUid(n)}`)); }
  if (!uploads.gps.length && !uploads.raw.length) console.log("  ✅ 위치정보가 든 사진·원본 형식 사진 0장");
}
console.log(`읽은 문서: 쪽지 방 ${chats.size} · 메시지 ${messageCount} · 친구 신청 ${reqs.size} · 글 ${posts.size} · 댓글 ${comments.size} · 게시판 메타 ${metas.size}`);
if (findings.length === 0) {
  console.log("✅ 이상 0건 — 점검한 6종 모두 악용 흔적이 없다.");
} else {
  console.log(`⚠️ 이상 ${findings.length}건 (내용은 출력하지 않는다. 경로를 Firebase 콘솔에서 확인):`);
  const byKind = new Map();
  for (const f of findings) byKind.set(f.kind, [...(byKind.get(f.kind) ?? []), f]);
  for (const [kind, list] of byKind) {
    console.log(`\n${kind}: ${list.length}건`);
    for (const f of list.slice(0, 20)) console.log(`  ${f.path}  — ${f.detail}`);
    if (list.length > 20) console.log(`  … 외 ${list.length - 20}건`);
  }
}
process.exit(0);
