// Firestore の時刻（Timestamp / 端末時刻の number / 未確定の null）→ ミリ秒。
//
// 🔴 形のおかしい値で **例外を投げない**（2026-12-01 点検）。
//    以前は `val.toMillis()` を無条件に呼んでいたので、誰かが createdAt に文字列を入れた文書を
//    1 つ作るだけで、その一覧を読む全員の画面が「読み込めませんでした」になった
//    （orderBy("createdAt","desc") で文字列は Timestamp より前に並ぶ → 先頭に居座る。
//      削除フラグで隠す処理より前に落ちるので、運営が消しても直らなかった）。
//    規則でも createdAt == request.time を求めるようにしたが、既にある文書・規則の配備前に備えて
//    読む側でも落ちないようにしておく。
//
// ・null / undefined … serverTimestamp() を書いた直後のローカルスナップショット → 「今」
// ・number           … 旧データ（端末の Date.now()）
// ・Timestamp        … toMillis()
// ・それ以外         … 0（いちばん古い扱い。一覧の先頭に居座らせない）
export function toMs(val: unknown): number {
  if (val === null || val === undefined) return Date.now();
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  const fn = (val as { toMillis?: unknown }).toMillis;
  if (typeof fn === "function") {
    try {
      const ms = (fn as () => unknown).call(val);
      return typeof ms === "number" && Number.isFinite(ms) ? ms : 0;
    } catch {
      return 0;
    }
  }
  return 0;
}
