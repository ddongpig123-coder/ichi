// 利用指標を表で見る（読み取り専用）— docs/METRICS.md
//
//   node metrics.mjs                 # 直近 30 日
//   node metrics.mjs --days 90
//   node metrics.mjs --key keys/serviceAccount.json --json
//
// metricsDaily/{日付} は Cloud Function dailyMetrics が毎朝 3:30 に前日分を書く（合計だけ。uid は無い）。
// Firebase コンソール → Firestore → metricsDaily でも同じ数字が見られる。

import { readFile } from "node:fs/promises";
import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const argv = process.argv.slice(2);
const opt = (name) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const keyPath = opt("key") ?? "keys/serviceAccount.json";
const days = Number(opt("days") ?? 30);

initializeApp({ credential: cert(JSON.parse(await readFile(keyPath, "utf8"))) });
const snap = await getFirestore().collection("metricsDaily").orderBy("day", "desc").limit(days).get();
const rows = snap.docs.map((d) => d.data()).reverse();

if (argv.includes("--json")) {
  console.log(JSON.stringify(rows, null, 2));
} else if (rows.length === 0) {
  console.log("metricsDaily がまだ空です（dailyMetrics のデプロイ翌朝から入ります）");
} else {
  const p = (v) => (v === null || v === undefined ? "-" : `${v}%`);
  console.table(
    rows.map((m) => ({
      日付: m.day,
      DAU: m.dau,
      "DAU7日平均": m.dauAvg7,
      MAU: m.mau,
      "DAU/MAU": p(m.dauMauPct),
      "30日継続(週)": `${p(m.d30w?.pct)} (${m.d30w?.retained ?? 0}/${m.d30w?.cohort ?? 0})`,
      投稿: m.userPosts,
      コメント: m.userComments,
      新規: m.newAccounts,
    }))
  );
}
