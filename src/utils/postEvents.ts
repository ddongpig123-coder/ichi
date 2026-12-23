import { invalidateFeedCache } from "../services/forestFeedService";

// 投稿を作った・消した直後に、開いている一覧（板の一覧・掲示板タブのホーム）へ知らせる。
// 一覧は「画面に戻ってきたとき」にも読み直すが、それだけに頼ると戻った直後に新しい投稿が
// 出ないことがあった（2026-12-24 準熙の iPhone）。ここで確実に読み直させる。
type Listener = () => void;
const listeners = new Set<Listener>();

export function onPostsChanged(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function notifyPostsChanged(): void {
  // 掲示板タブのホーム（最近の投稿）は 60 秒キャッシュ → 先に消す
  invalidateFeedCache();
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // 一覧側の失敗で投稿の流れを止めない
    }
  });
}
