import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { storage } from "../config/firebase";

// ============================================================
// 掲示板・メッセージの写真添付（2026-12-01〜）
//
// ・写真選び = expo-image-picker（1.1.0 から入っている部品。1.0.0 には無いので
//   timetableOcrService と同じく requireOptionalNativeModule で確かめてから関数の中で require）
// ・縮小 = expo-image-manipulator（1.1.1 で入る部品）。無いアプリ（1.1.0）では picker の画質指定だけで軽くする。Web は canvas
// ・保存先 = Storage `uploads/{uid}/{時刻}-{乱数}.jpg`（storage.rules: 本人だけ作成・登録アカウントのみ・5MB・画像のみ・消せない）
// ・投稿/メッセージには **パス** を保存し、表示のときに URL に変える（外部 URL を書き込ませない）
// ============================================================

export const MAX_ATTACH = 4;
const MAX_EDGE = 1600; // 長い辺をここまで縮める（画面で見るには十分・1枚 200〜500KB 程度）

type PickerModule = typeof import("expo-image-picker");
type ManipulatorModule = typeof import("expo-image-manipulator");

export const canAttachImages: boolean =
  Platform.OS === "web" || requireOptionalNativeModule("ExponentImagePicker") != null;
const hasManipulator = Platform.OS !== "web" && requireOptionalNativeModule("ExpoImageManipulator") != null;

function loadPicker(): PickerModule | null {
  if (!canAttachImages) return null;
  try { return require("expo-image-picker") as PickerModule; } catch { return null; }
}
function loadManipulator(): ManipulatorModule | null {
  if (!hasManipulator) return null;
  try { return require("expo-image-manipulator") as ManipulatorModule; } catch { return null; }
}

export interface PendingImage { uri: string; width: number; height: number }

/** 写真を選ぶ（複数可・残り枚数まで）。キャンセルは [] */
export async function pickAttachImages(remaining: number): Promise<PendingImage[]> {
  const Picker = loadPicker();
  if (!Picker || remaining <= 0) return [];
  const res = await Picker.launchImageLibraryAsync({
    mediaTypes: "images",
    allowsMultipleSelection: remaining > 1,
    selectionLimit: remaining,
    allowsEditing: false,
    // 縮小部品が無いアプリ（1.1.0）では、ここで画質を落として軽くする
    quality: hasManipulator ? 1 : 0.6,
    exif: false, // 位置情報などを持ち出さない
  });
  if (res.canceled) return [];
  return (res.assets ?? []).slice(0, remaining).map((a) => ({ uri: a.uri, width: a.width ?? 0, height: a.height ?? 0 }));
}

async function shrink(img: PendingImage): Promise<string> {
  const M = loadManipulator();
  if (!M) return img.uri;
  const long = Math.max(img.width, img.height);
  const actions = long > MAX_EDGE
    ? [{ resize: img.width >= img.height ? { width: MAX_EDGE } : { height: MAX_EDGE } }]
    : [];
  const out = await M.manipulateAsync(img.uri, actions, { compress: 0.7, format: M.SaveFormat.JPEG });
  return out.uri;
}

// Web: canvas で描き直して縮小（JPEG に描き直すので位置情報などの Exif も落ちる）
async function shrinkWeb(img: PendingImage): Promise<Blob | null> {
  if (typeof document === "undefined") return null;
  const el = document.createElement("img");
  el.src = img.uri;
  await el.decode();
  const w = el.naturalWidth, h = el.naturalHeight;
  if (!w || !h) return null;
  const scale = Math.min(1, MAX_EDGE / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
  return new Promise((r) => canvas.toBlob((b) => r(b), "image/jpeg", 0.7));
}

/** 1枚アップロードして Storage のパスを返す */
export async function uploadAttachImage(uid: string, img: PendingImage): Promise<string> {
  let blob: Blob | null = null;
  if (Platform.OS === "web") blob = await shrinkWeb(img).catch(() => null);
  if (!blob) blob = await (await fetch(await shrink(img))).blob();
  const type = blob.type && blob.type.startsWith("image/") ? blob.type : "image/jpeg";
  const ext = type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
  const path = `uploads/${uid}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  await uploadBytes(ref(storage, path), blob, { contentType: type });
  return path;
}

/** 選んだ写真を順にアップロード（途中で失敗したら例外。成功分のパスは捨てる＝投稿しない） */
export async function uploadAttachImages(uid: string, imgs: PendingImage[]): Promise<string[]> {
  const paths: string[] = [];
  for (const img of imgs) paths.push(await uploadAttachImage(uid, img));
  return paths;
}

// 表示してよいパスか（uploads/{uid}/{ファイル名} だけ）。投稿の images はクライアントが書く値なので、
// 外部 URL や他の場所のパスが入っていても読みに行かない（追跡ピクセル対策 — SECURITY-1.1 §8 と同じ考え方）
const ATTACH_PATH = /^uploads\/[A-Za-z0-9]{1,128}\/[A-Za-z0-9._-]{1,80}$/;
export function isAttachPath(p: unknown): p is string {
  return typeof p === "string" && ATTACH_PATH.test(p);
}

// 表示用 URL（パス → ダウンロード URL）。同じ写真はアプリを開いている間キャッシュ
const urlCache = new Map<string, Promise<string>>();
export function attachImageUrl(path: string): Promise<string> {
  let p = urlCache.get(path);
  if (!p) {
    p = getDownloadURL(ref(storage, path));
    p.catch(() => urlCache.delete(path));
    urlCache.set(path, p);
  }
  return p;
}
