import {
  getDoc,
  increment,
  type DocumentSnapshot,
  serverTimestamp,
  writeBatch,
  type DocumentReference,
} from "firebase/firestore";
import { db } from "../config/firebase";

// いいねの切り替え（投稿・コメント、学校掲示板・森で共通）。
// いいね文書（likes/{uid}）とカウンター（likeCount）を1つのバッチで書く。
// 以前は2回に分けて書いていたため、間で失敗すると「いいね済みなのに数が増えていない」
// 状態が残った。バッチなら両方成功か両方失敗のどちらかになる。
export async function toggleLikeDoc(
  likeRef: DocumentReference,
  targetRef: DocumentReference,
  uid: string
): Promise<{ liked: boolean; likeCount: number }> {
  const likeSnap = await getDoc(likeRef);
  const liked = !likeSnap.exists();
  const batch = writeBatch(db);
  if (liked) batch.set(likeRef, { uid, createdAt: serverTimestamp() });
  else batch.delete(likeRef);
  batch.update(targetRef, { likeCount: increment(liked ? 1 : -1) });
  await batch.commit();
  const updated = await getDoc(targetRef);
  return { liked, likeCount: Math.max(0, (updated.data()?.likeCount ?? 0) as number) };
}

// コメント一覧のうち、自分がいいね済みのものの id 集合。
// 🔑 likeCount が 0 のコメントは読まない（2026-12-31 点検）。いいね文書とカウンターは同じバッチで
//    書くので（上の toggleLikeDoc・規則 isValidLikeCountChange）、0 のコメントに自分のいいね文書は無い。
//    以前はコメントの数だけ getDoc していた → コメント 100 件の投稿を開くたびに読み取り 100 回。
//    いいねの付いたコメントは少ないので、ほとんどの投稿で 0〜数回になる。
// getLike は差し替えられる（テスト用）。
export async function likedIdsAmong(
  comments: { id: string; likeCount?: number }[],
  likeRefOf: (commentId: string) => DocumentReference,
  getLike: (ref: DocumentReference) => Promise<Pick<DocumentSnapshot, "exists">> = getDoc
): Promise<Set<string>> {
  const liked = new Set<string>();
  await Promise.all(
    comments
      .filter((c) => (c.likeCount ?? 0) > 0)
      .map(async (c) => {
        const snap = await getLike(likeRefOf(c.id));
        if (snap.exists()) liked.add(c.id);
      })
  );
  return liked;
}
