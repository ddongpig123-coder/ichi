// 메모리 안에서 도는 가짜 Firestore — 서비스 코드가 쓰는 함수만 흉내 낸다.
// 🔑 **읽기 횟수를 센다**(stats.reads). Firestore 요금과 같은 방식:
//    문서 1건 = 1회 / 결과가 0건인 조회 = 1회 / 개수·평균 집계 = 1회(1,000건까지).
//    「이 화면을 열면 몇 번 읽는가」를 테스트로 못박아 두려고 만든 것이다.
// 보안 규칙은 흉내 내지 않는다(규칙은 scripts/rules-test 가 에뮬레이터로 따로 본다).

const store = new Map(); // "a/b/c/d" → data
export const stats = { reads: 0, writes: 0, queries: 0 };
let clock = 1_700_000_000_000;
let autoId = 0;

export function __reset() { store.clear(); stats.reads = stats.writes = stats.queries = 0; autoId = 0; listeners.clear(); }
export function __seed(path, data) { store.set(path, structuredCloneKeep(data)); }
export function __get(path) { return store.get(path); }
export function __paths(prefix = "") { return [...store.keys()].filter((p) => p.startsWith(prefix)); }

export class Timestamp {
  constructor(ms) { this.ms = ms; }
  toMillis() { return this.ms; }
  static fromMillis(ms) { return new Timestamp(ms); }
  static now() { return new Timestamp(++clock); }
}
const SERVER_TS = { __op: "serverTimestamp" };
const DELETE = { __op: "delete" };
export const serverTimestamp = () => SERVER_TS;
export const deleteField = () => DELETE;
export const increment = (n) => ({ __op: "increment", n });
export const documentId = () => "__name__";
export const getFirestore = () => ({ __fake: true });

function structuredCloneKeep(v) {
  if (v instanceof Timestamp) return v;
  if (Array.isArray(v)) return v.map(structuredCloneKeep);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, structuredCloneKeep(x)]));
  return v;
}

const segs = (args) => args.filter((a) => typeof a === "string").flatMap((s) => s.split("/")).filter(Boolean);
export function collection(...args) {
  const parent = args.find((a) => a && a.__type);
  return { __type: "col", path: [...(parent ? [parent.path] : []), ...segs(args)].join("/") };
}
export function doc(...args) {
  const parent = args.find((a) => a && a.__type);
  const rest = segs(args);
  if (parent?.__type === "col" && rest.length === 0) rest.push(`auto${String(++autoId).padStart(6, "0")}`);
  const p = [...(parent ? [parent.path] : []), ...rest].join("/");
  return { __type: "doc", path: p, id: p.split("/").pop() };
}

function snapOf(path) {
  const data = store.get(path);
  return {
    id: path.split("/").pop(),
    ref: { __type: "doc", path, id: path.split("/").pop() },
    exists: () => data !== undefined,
    data: () => (data === undefined ? undefined : structuredCloneKeep(data)),
    get: (f) => data?.[f],
    __path: path,
  };
}

function applyWrite(path, patch, { merge }) {
  const base = merge ? structuredCloneKeep(store.get(path) ?? {}) : {};
  for (const [k, v] of Object.entries(patch)) {
    // "lastRead.uid" 같은 점 표기(updateDoc)
    const keys = merge && k.includes(".") ? k.split(".") : [k];
    let o = base;
    for (const kk of keys.slice(0, -1)) o = o[kk] = { ...(o[kk] ?? {}) };
    const last = keys[keys.length - 1];
    if (v === DELETE) delete o[last];
    else if (v === SERVER_TS) o[last] = Timestamp.now();
    else if (v && v.__op === "increment") o[last] = (typeof o[last] === "number" ? o[last] : 0) + v.n;
    else o[last] = structuredCloneKeep(v);
  }
  store.set(path, base);
  stats.writes++;
  notify();
}

export async function getDoc(ref) { stats.reads++; return snapOf(ref.path); }
export async function setDoc(ref, data, opts = {}) { applyWrite(ref.path, data, { merge: !!opts.merge }); }
export async function updateDoc(ref, data) {
  if (!store.has(ref.path)) throw Object.assign(new Error("not-found"), { code: "not-found" });
  applyWrite(ref.path, data, { merge: true });
}
export async function deleteDoc(ref) { store.delete(ref.path); stats.writes++; notify(); }
export async function addDoc(col, data) { const r = doc(col); applyWrite(r.path, data, { merge: false }); return r; }

export const where = (field, op, value) => ({ k: "where", field, op, value });
export const orderBy = (field, dir = "asc") => ({ k: "orderBy", field, dir });
export const limit = (n) => ({ k: "limit", n });
export const limitToLast = (n) => ({ k: "limitToLast", n });
export const startAfter = (snap) => ({ k: "startAfter", snap });
export function query(col, ...cs) { return { __type: "query", path: col.path, cs: [...(col.cs ?? []), ...cs] }; }

const cmpVal = (v) => (v instanceof Timestamp ? v.toMillis() : v);
function run(q) {
  const depth = q.path.split("/").length + 1;
  let docs = [...store.keys()]
    .filter((p) => p.startsWith(q.path + "/") && p.split("/").length === depth)
    .map(snapOf);
  const cs = q.cs ?? [];
  for (const c of cs.filter((c) => c.k === "where")) {
    docs = docs.filter((d) => {
      const v = c.field === "__name__" ? d.id : d.data()[c.field];
      if (c.op === "==") return v === c.value;
      if (c.op === "array-contains") return Array.isArray(v) && v.includes(c.value);
      if (c.op === "in") return c.value.includes(v);
      if (c.op === ">=") return cmpVal(v) >= cmpVal(c.value);
      if (c.op === "<") return cmpVal(v) < cmpVal(c.value);
      throw new Error(`fake firestore: unsupported op ${c.op}`);
    });
  }
  const ob = cs.find((c) => c.k === "orderBy");
  if (ob) {
    // Firestore 와 같이, 정렬 항목이 없는 문서는 결과에서 빠진다
    docs = docs.filter((d) => d.data()[ob.field] !== undefined);
    docs.sort((a, b) => {
      const x = cmpVal(a.data()[ob.field]), y = cmpVal(b.data()[ob.field]);
      return (x < y ? -1 : x > y ? 1 : a.id < b.id ? -1 : 1) * (ob.dir === "desc" ? -1 : 1);
    });
  } else docs.sort((a, b) => (a.id < b.id ? -1 : 1));
  const sa = cs.find((c) => c.k === "startAfter");
  if (sa) docs = docs.slice(docs.findIndex((d) => d.__path === sa.snap.__path) + 1);
  const lim = cs.find((c) => c.k === "limit");
  if (lim) docs = docs.slice(0, lim.n);
  const ltl = cs.find((c) => c.k === "limitToLast");
  if (ltl) docs = docs.slice(-ltl.n);
  return docs;
}
const asQuery = (q) => (q.__type === "col" ? { path: q.path, cs: [] } : q);

export async function getDocs(q) {
  const docs = run(asQuery(q));
  stats.queries++;
  stats.reads += Math.max(1, docs.length); // 0건이어도 1회
  return { docs, size: docs.length, empty: docs.length === 0, forEach: (f) => docs.forEach(f) };
}
export const count = () => ({ agg: "count" });
export const average = (field) => ({ agg: "avg", field });
export async function getCountFromServer(q) {
  const n = run(asQuery(q)).length;
  stats.queries++; stats.reads += Math.max(1, Math.ceil(n / 1000));
  return { data: () => ({ count: n }) };
}
export async function getAggregateFromServer(q, spec) {
  const docs = run(asQuery(q));
  stats.queries++; stats.reads += Math.max(1, Math.ceil(docs.length / 1000));
  const out = {};
  for (const [k, s] of Object.entries(spec)) {
    if (s.agg === "count") out[k] = docs.length;
    else out[k] = docs.length ? docs.reduce((a, d) => a + d.data()[s.field], 0) / docs.length : null;
  }
  return { data: () => out };
}

export function writeBatch() {
  const ops = [];
  return {
    set: (ref, data, opts = {}) => ops.push(() => applyWrite(ref.path, data, { merge: !!opts.merge })),
    update: (ref, data) => ops.push(() => {
      if (!store.has(ref.path)) throw Object.assign(new Error("not-found"), { code: "not-found" });
      applyWrite(ref.path, data, { merge: true });
    }),
    delete: (ref) => ops.push(() => { store.delete(ref.path); stats.writes++; }),
    // 「전부 아니면 전무」: 하나라도 실패하면 처음 상태로 되돌린다
    commit: async () => {
      const backup = new Map(store);
      try { ops.forEach((f) => f()); } catch (e) { store.clear(); backup.forEach((v, k) => store.set(k, v)); throw e; }
      notify();
    },
  };
}
export async function runTransaction(_db, fn) {
  const b = writeBatch();
  const r = await fn({ get: getDoc, set: b.set, update: b.update, delete: b.delete });
  await b.commit();
  return r;
}

const listeners = new Set();
function notify() { listeners.forEach((f) => f()); }
export function onSnapshot(q, cb) {
  const fire = () => { const docs = run(asQuery(q)); cb({ docs, size: docs.length, empty: docs.length === 0 }); };
  const docs = run(asQuery(q));
  stats.queries++; stats.reads += Math.max(1, docs.length);
  cb({ docs, size: docs.length, empty: docs.length === 0 });
  listeners.add(fire);
  return () => listeners.delete(fire);
}

// 타입으로만 쓰이는 이름(서비스 파일이 값처럼 import 하는 것)
export class QueryDocumentSnapshot {}
export class DocumentData {}
