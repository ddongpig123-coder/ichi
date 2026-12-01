// storage.rules 검증: 사진 첨부(uploads/{uid}/{file}) — 2026-12-01
// 실행: scripts/rules-test 에서 `npm run test:storage` (Storage 에뮬레이터. README.md)
//   run-all.mjs 는 Firestore 전용이라 이 파일은 따로 돈다(파일 이름이 *.test.mjs 가 아닌 이유).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { ref, uploadBytes, getBytes, listAll, list, deleteObject, updateMetadata } from "firebase/storage";

const RULES = process.argv[2] ?? fileURLToPath(new URL("../../../storage.rules", import.meta.url));
const env = await initializeTestEnvironment({
  projectId: "demo-ichi-rules",
  storage: { rules: readFileSync(RULES, "utf8"), host: "127.0.0.1", port: 9199 },
});

const registered = (uid) => env.authenticatedContext(uid, { firebase: { sign_in_provider: "password" } }).storage();
const alice = registered("alice");
const bob = registered("bob");
const guest = env.authenticatedContext("guest1", { firebase: { sign_in_provider: "anonymous" } }).storage();
const nobody = env.unauthenticatedContext().storage();

const jpeg = { contentType: "image/jpeg" };
const bytes = (n) => new Uint8Array(n).fill(7);

const results = [];
async function t(name, p) {
  try { await p; results.push(["PASS", name]); }
  catch (e) { results.push(["FAIL", name + " :: " + String(e.message).split("\n")[0]]); }
}

// ── 올리기 ────────────────────────────────────────────────
await t("올리기: 등록 계정이 자기 폴더에 JPEG", assertSucceeds(uploadBytes(ref(alice, "uploads/alice/1-abc.jpg"), bytes(1000), jpeg)));
await t("올리기: PNG·WebP 도", assertSucceeds(uploadBytes(ref(alice, "uploads/alice/2-abc.png"), bytes(1000), { contentType: "image/png" })));
await t("🔴 올리기: 익명 게스트 → 거부", assertFails(uploadBytes(ref(guest, "uploads/guest1/1-abc.jpg"), bytes(1000), jpeg)));
await t("🔴 올리기: 남의 폴더 → 거부", assertFails(uploadBytes(ref(alice, "uploads/bob/1-abc.jpg"), bytes(1000), jpeg)));
await t("🔴 올리기: 로그인 안 함 → 거부", assertFails(uploadBytes(ref(nobody, "uploads/alice/9-abc.jpg"), bytes(1000), jpeg)));
await t("🔴 올리기: 5MB 이상 → 거부", assertFails(uploadBytes(ref(alice, "uploads/alice/3-big.jpg"), bytes(5 * 1024 * 1024), jpeg)));
await t("🔴 올리기: SVG → 거부", assertFails(uploadBytes(ref(alice, "uploads/alice/4-x.svg"), bytes(100), { contentType: "image/svg+xml" })));
await t("🔴 올리기: HTML → 거부", assertFails(uploadBytes(ref(alice, "uploads/alice/5-x.html"), bytes(100), { contentType: "text/html" })));
await t("🔴 올리기: 하위 폴더 → 거부", assertFails(uploadBytes(ref(alice, "uploads/alice/sub/6.jpg"), bytes(100), jpeg)));
await t("🔴 올리기: uploads 밖 → 거부", assertFails(uploadBytes(ref(alice, "other/alice/7.jpg"), bytes(100), jpeg)));
await t("🔴 덮어쓰기: 같은 경로에 다시 → 거부", assertFails(uploadBytes(ref(alice, "uploads/alice/1-abc.jpg"), bytes(2000), jpeg)));

// ── 읽기 ──────────────────────────────────────────────────
await t("읽기: 경로를 아는 로그인 사용자는 1장씩 볼 수 있다", assertSucceeds(getBytes(ref(bob, "uploads/alice/1-abc.jpg"))));
await t("읽기: 익명 게스트도(게시판 글의 사진)", assertSucceeds(getBytes(ref(guest, "uploads/alice/1-abc.jpg"))));
await t("🔴 읽기: 로그인 안 함 → 거부", assertFails(getBytes(ref(nobody, "uploads/alice/1-abc.jpg"))));
// 🔴 2026-12-01 점검: 예전 규칙(allow read)은 목록 조회까지 열려 있어, uid 만 알면 그 사람의 사진을 전부 꺼낼 수 있었다
await t("🔴 목록: 남의 폴더 listAll → 거부", assertFails(listAll(ref(bob, "uploads/alice"))));
await t("🔴 목록: 남의 폴더 list(1) → 거부", assertFails(list(ref(guest, "uploads/alice"), { maxResults: 1 })));
await t("🔴 목록: 자기 폴더도 → 거부(앱은 목록을 쓰지 않는다)", assertFails(listAll(ref(alice, "uploads/alice"))));
await t("🔴 목록: uploads 전체 → 거부", assertFails(listAll(ref(bob, "uploads"))));

// ── 고치기·지우기 ─────────────────────────────────────────
await t("🔴 지우기: 본인도 → 거부(글과 같이 남긴다)", assertFails(deleteObject(ref(alice, "uploads/alice/1-abc.jpg"))));
await t("🔴 메타데이터 고치기 → 거부", assertFails(updateMetadata(ref(alice, "uploads/alice/1-abc.jpg"), { contentType: "text/html" })));

await env.cleanup();
for (const [s, n] of results) console.log(s, n);
console.log(`${results.filter(([s]) => s === "PASS").length}/${results.length} passed`);
process.exit(results.some(([s]) => s === "FAIL") ? 1 : 0);
