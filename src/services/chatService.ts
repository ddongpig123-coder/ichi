import {
  collection,
  getDocs,
  getDoc,
  setDoc,
  doc,
  query,
  where,
  limit,
  limitToLast,
  writeBatch,
  onSnapshot,
  orderBy,
  serverTimestamp,
  updateDoc,
  Timestamp,
  type DocumentData,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { db } from "../config/firebase";
import type { ChatRoom, ChatMessage } from "../types/chat";
import { toMs } from "../utils/firestoreTime";

// lastRead マップ（uid → Timestamp）を ms に正規化する。
// 既読を書いた直後のローカルスナップショットは serverTimestamp が null で届くので
// toMs が「今」を返す＝サーバ確定までの間もバッジは消えたまま（ちらつかない）。
// 旧データ（端末の Date.now() を入れていた頃の number）もそのまま読める。
function toMsMap(val: unknown): Record<string, number> | undefined {
  if (!val || typeof val !== "object") return undefined;
  const out: Record<string, number> = {};
  Object.entries(val as Record<string, Timestamp | number | null>).forEach(([uid, v]) => {
    out[uid] = toMs(v);
  });
  return out;
}

// チャット文書 → ChatRoom（時刻は全部 ms に正規化してから画面に渡す）
function mapChat(d: QueryDocumentSnapshot): ChatRoom {
  return toChatRoom(d.id, d.data());
}

// 純粋関数（テスト対象）。部屋の文書は **相手が作れる**（規則は participants の形しか見ない）ので、
// 画面にそのまま出す値は形を確かめる。
export function toChatRoom(id: string, data: DocumentData): ChatRoom {
  return {
    id,
    ...(data as Omit<ChatRoom, "id">),
    // 一覧の文面は参加者が書く値。文字列でなければ空にする（<Text> に物を渡すと一覧ごと落ちる）
    lastMessage: typeof data.lastMessage === "string" ? data.lastMessage : "",
    // 部屋を作るときに相手が入れる値（2026-12-31 点検）。以前はそのまま <Text> に渡していたので、
    // 文字列でない値で部屋を作られると、作られた側のメッセージ一覧が開くたびに落ちた（部屋は消せない）
    relatedPostTitle: typeof data.relatedPostTitle === "string" ? data.relatedPostTitle.slice(0, 100) : "",
    lastRead: toMsMap(data.lastRead),
    lastMessageAt: toMs(data.lastMessageAt),
    createdAt: toMs(data.createdAt),
  };
}

// チャットは全国スコープ（1.1 で schools/{sd}/chats から移設）。
// 旧パスは学校ごとに分かれていたため、森から他校ユーザーに送った
// メッセージが相手に届かなかった（送信者の学校の下に部屋ができ、
// 受信者は自分の学校の下だけを購読していた）。
// 権限は participants ベースなので学校とは無関係に成立する
// → 学校未選択（その他）のユーザーもメッセージを使える。
// 旧パスの既存ルームは scripts/migrate-chats-to-global.mjs で移す。
function chatsCol() {
  return collection(db, "chats");
}

function messagesCol(chatId: string) {
  return collection(db, "chats", chatId, "messages");
}

function chatId(uid1: string, uid2: string): string {
  return [uid1, uid2].sort().join("_");
}

export async function getOrCreateChat(
  myUid: string,
  otherUid: string,
  relatedPostTitle: string
): Promise<string> {
  const id = chatId(myUid, otherUid);
  const ref = doc(chatsCol(), id);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    await setDoc(ref, {
      participants: [myUid, otherUid],
      relatedPostTitle,
      lastMessage: "",
      lastMessageAt: serverTimestamp(),
      createdAt: serverTimestamp(),
    });
  }
  return id;
}

export async function sendMessage(
  chatRoomId: string,
  senderUid: string,
  text: string,
  images: string[] = []
): Promise<void> {
  // メッセージ本体と部屋の「最後のメッセージ」を 1 つのバッチで書く（2026-12-31 点検）。
  // 以前は 2 回に分けていたので、2 回目だけ失敗すると「届いているのに一覧に出ない・未読が付かない」が残った。
  const batch = writeBatch(db);
  batch.set(doc(messagesCol(chatRoomId)), {
    senderUid,
    text,
    ...(images.length ? { images } : {}),
    createdAt: serverTimestamp(),
  });
  batch.update(doc(chatsCol(), chatRoomId), {
    lastMessage: messagePreview(text, images.length),
    lastMessageAt: serverTimestamp(),
    lastSenderUid: senderUid, // 未読バッジ判定（自分が送ったものは未読にしない）
  });
  await batch.commit();
}

// 一覧の「最後のメッセージ」: 写真だけなら「[写真]」（一覧は日本語固定の表示）。40 字で切る
export function messagePreview(text: string, imageCount: number): string {
  const preview = text || (imageCount ? "[写真]" : "");
  return preview.length > 40 ? preview.slice(0, 40) + "…" : preview;
}

// メッセージ画面が一度に購読する件数（新しい順に N 件）。
// 以前は部屋の全メッセージを購読していた → 長く続いた部屋は開くたびに全件ぶんの読み取り（2,000 通なら 2,000 回）。
// 画面の「以前のメッセージを見る」で MESSAGE_PAGE ずつ増やす。
export const MESSAGE_PAGE = 100;

export function subscribeToMessages(
  chatRoomId: string,
  callback: (messages: ChatMessage[]) => void,
  max: number = MESSAGE_PAGE
): () => void {
  const q = query(messagesCol(chatRoomId), orderBy("createdAt", "asc"), limitToLast(max));
  return onSnapshot(q, (snap) => {
    const messages: ChatMessage[] = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<ChatMessage, "id">),
      // 本文は相手が書く値。文字列でなければ空にする（<Text> に物を渡すとチャット画面ごと落ちる）
      text: typeof d.data().text === "string" ? d.data().text : "",
      createdAt: toMs(d.data().createdAt),
    }));
    callback(messages);
  });
}

export async function fetchMyChats(uid: string): Promise<ChatRoom[]> {
  // array-contains는 orderBy와 조합 시 인덱스 불필요, 정렬은 클라이언트에서
  const q = query(
    chatsCol(),
    where("participants", "array-contains", uid),
    limit(50)
  );
  const snap = await getDocs(q);
  return snap.docs.map(mapChat).sort((a, b) => b.lastMessageAt - a.lastMessageAt);
}

// ── 未読バッジ ──────────────────────────────────────────
// 「最後に読んだ時刻」はチャット文書の lastRead マップ（キー=uid）に持つ。
// firestore.rules の chats update は参加者に許可済みなのでルール変更は不要。
// 端末をまたいで同期される（ローカル保存にしない理由）。
// lastMessageAt と同じ serverTimestamp で保存する（端末の時計がずれていても
// 比較の基準が同じサーバ時刻になるので、バッジが誤って点く・消えるのを防ぐ）。

export function isChatUnread(chat: ChatRoom, uid: string): boolean {
  if (chat.lastSenderUid === uid) return false; // 自分が最後に送った
  if (!chat.lastMessage) return false;          // まだ本文なし（作成直後）
  return chat.lastMessageAt > (chat.lastRead?.[uid] ?? 0);
}

// 自分が参加するチャットの購読（未読バッジ用。リアルタイムで届く）
export function subscribeToMyChats(
  uid: string,
  callback: (chats: ChatRoom[]) => void
): () => void {
  const q = query(chatsCol(), where("participants", "array-contains", uid), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      callback(snap.docs.map(mapChat));
    },
    (e) => console.warn("chats subscribe failed:", e)
  );
}

// 既読にする（チャット画面を開いたとき）。失敗しても表示は壊さない。
export async function markChatRead(
  chatRoomId: string,
  uid: string
): Promise<void> {
  await updateDoc(doc(chatsCol(), chatRoomId), {
    [`lastRead.${uid}`]: serverTimestamp(),
  }).catch((e) => console.warn("markChatRead failed:", e));
}
