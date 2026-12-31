// 利用指標の集計（純粋関数。Firestore に触らない → test/metrics.test.js でそのまま試せる）
// 定義は docs/METRICS.md。日付はすべて日本時間の "YYYY-MM-DD"。

const DAY_MS = 24 * 3600 * 1000;
const JST_MS = 9 * 3600 * 1000;

export function jstDay(ms = Date.now()) {
  return new Date(ms + JST_MS).toISOString().slice(0, 10);
}

// "2026-12-12" → その日の 0:00（日本時間）の UTC ミリ秒
export function jstDayStartMs(day) {
  return Date.parse(`${day}T00:00:00Z`) - JST_MS;
}

export function addDays(day, n) {
  return jstDay(jstDayStartMs(day) + n * DAY_MS);
}

export function isDay(v) {
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && addDays(v, 0) === v;
}

function pct(num, den) {
  return den > 0 ? Math.round((num / den) * 1000) / 10 : null;
}

/**
 * @param {object} p
 * @param {string} p.day 集計する日
 * @param {Map<string, Set<string>>} p.activeByDay 日 → その日アプリを開いた uid（運営アカウントを含んでよい）
 * @param {Map<string, string>} p.createdDayByUid uid → アカウントを作った日（Auth の creationTime）
 * @param {Set<string>} p.operators 運営アカウント（自動投稿の bot・準熙）。すべての数から除く
 * @param {Array<{day: string, authorUid: string}>} p.posts 削除されていない投稿（作成日つき）
 * @param {Array<{day: string, authorUid: string}>} p.comments コメント（作成日つき）
 */
export function computeDailyMetrics({ day, activeByDay, createdDayByUid, operators, posts, comments }) {
  const real = (uid) => !operators.has(uid);
  const activeOn = (d) => new Set([...(activeByDay.get(d) ?? [])].filter(real));
  const activeIn = (from, to) => {
    const s = new Set();
    for (let d = from; d <= to; d = addDays(d, 1)) for (const u of activeOn(d)) s.add(u);
    return s;
  };

  const dauSet = activeOn(day);
  const wauSet = activeIn(addDays(day, -6), day);
  const mauSet = activeIn(addDays(day, -29), day);

  // DAU/MAU は「直近 7 日の DAU の平均 ÷ MAU」。1 日だけの DAU は人数が少ないうちは上下が大きすぎるため
  let dauSum7 = 0;
  for (let d = addDays(day, -6); d <= day; d = addDays(d, 1)) dauSum7 += activeOn(d).size;
  const dauAvg7 = Math.round((dauSum7 / 7) * 10) / 10;

  // 30 日継続率（2 種類）
  //  d30  … 30 日前に作られたアカウントのうち、今日アプリを開いた割合（一般的な定義・人数が少ないと 0 か 100 になりやすい）
  //  d30w … 30〜36 日前（1 週間分）に作られたアカウントのうち、直近 7 日に 1 回でも開いた割合（判断にはこちらを使う）
  const created = [...createdDayByUid].filter(([uid]) => real(uid));
  const cohort1 = created.filter(([, d]) => d === addDays(day, -30)).map(([u]) => u);
  const cohortW = created.filter(([, d]) => d >= addDays(day, -36) && d <= addDays(day, -30)).map(([u]) => u);
  const d30Retained = cohort1.filter((u) => dauSet.has(u)).length;
  const d30wRetained = cohortW.filter((u) => wauSet.has(u)).length;

  const userPosts = posts.filter((p) => p.day === day && real(p.authorUid));
  const userComments = comments.filter((c) => c.day === day && real(c.authorUid));
  const writers = new Set([...userPosts, ...userComments].map((x) => x.authorUid));

  return {
    day,
    dau: dauSet.size,
    dauAvg7,
    wau: wauSet.size,
    mau: mauSet.size,
    dauMauPct: pct(dauAvg7, mauSet.size),
    newAccounts: created.filter(([, d]) => d === day).length,
    userPosts: userPosts.length,
    userComments: userComments.length,
    writers: writers.size,
    d30: { cohort: cohort1.length, retained: d30Retained, pct: pct(d30Retained, cohort1.length) },
    d30w: { cohort: cohortW.length, retained: d30wRetained, pct: pct(d30wRetained, cohortW.length) },
  };
}

// Firestore の「索引が無い」エラー（gRPC の FAILED_PRECONDITION = 9）か。
// これ以外のエラー（権限・一時的な障害）で全件読みに切り替えないために見分ける
export function isMissingIndex(e) {
  return e?.code === 9 || e?.code === "failed-precondition" || /FAILED_PRECONDITION/.test(String(e?.message ?? ""));
}
