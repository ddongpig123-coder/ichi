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
//
// 🔴 位置情報（Exif の GPS）を絶対にアップロードしない（2026-12-01 点検で判明・修正）。
//    写真は掲示板では匿名で出るのに、撮影場所（＝自宅など）が入ったまま上がると本人が割れる。
//    どの経路で「描き直し」されるかを決めておき、描き直せなかった写真は **上げない**:
//      1.1.1 以降（縮小部品あり）… manipulateAsync が JPEG に描き直す → Exif は残らない
//      Web                      … canvas で描き直す。描き直せなければ中止（元ファイルは上げない）
//      1.1.0 iOS（縮小部品なし）… picker は HEIC を **元データのまま** 返す（quality を下げても同じ
//                                 — expo-image-picker ios/ImageUtils.swift readDataAndFileExtension）。
//                                 → preferredAssetRepresentationMode = compatible で JPEG に変換させ、
//                                   quality < 1 の JPEG/PNG（= UIImage から描き直したもの）だけ通す
//      1.1.0 Android（同上）    … picker が圧縮後のファイルに元の Exif を **書き戻す**（GPS タグも —
//                                 android ImagePickerUtils.copyExifData）。→ exif を受け取って
//                                 GPS が入っている写真は外す（Android 13+ の写真選択は元から位置を消してくれる）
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

export interface PendingImage {
  uri: string;
  width: number;
  height: number;
  // アップロード済みならそのパス。投稿が失敗してやり直すときに同じ写真を上げ直さない
  // （Storage は消せないので、上げ直すたびに孤児ファイルが増える）
  path?: string;
}

export interface PickOutcome {
  images: PendingImage[];
  // 位置情報を消せない形式・位置情報入りで、安全のため外した枚数（縮小部品の無い 1.1.0 だけで起きる）
  rejected: number;
}

// 縮小部品の無い iOS で「picker が描き直した」と言える拡張子（上のコメント参照）
const REENCODED_ON_IOS = /\.(jpe?g|png)$/i;
// Exif の位置情報（値が入っていれば位置が分かるもの）
const GPS_KEYS = ["GPSLatitude", "GPSLongitude", "GPSDestLatitude", "GPSDestLongitude", "GPSAreaInformation"];

/** Exif に位置情報が入っているか（Android の picker が返す exif を見る） */
export function exifHasLocation(exif: unknown): boolean {
  if (!exif || typeof exif !== "object") return false;
  const e = exif as Record<string, unknown>;
  return GPS_KEYS.some((k) => {
    const v = e[k];
    return v !== undefined && v !== null && v !== "" && v !== 0;
  });
}

/** 縮小部品の無いアプリで、この写真をそのまま上げてよいか（= picker が描き直したと言えるか） */
export function isSafeWithoutManipulator(
  os: string,
  asset: { uri: string; exif?: unknown }
): boolean {
  if (os === "ios") return REENCODED_ON_IOS.test(asset.uri.split("?")[0]);
  if (os === "android") return !exifHasLocation(asset.exif);
  return true;
}

/** 写真を選ぶ（複数可・残り枚数まで）。キャンセルは images: [] */
export async function pickAttachImages(remaining: number): Promise<PickOutcome> {
  const Picker = loadPicker();
  if (!Picker || remaining <= 0) return { images: [], rejected: 0 };
  const res = await Picker.launchImageLibraryAsync({
    mediaTypes: "images",
    allowsMultipleSelection: remaining > 1,
    selectionLimit: remaining,
    allowsEditing: false,
    // 縮小部品が無いアプリ（1.1.0）では、ここで画質を落として軽くする（JPEG は描き直される）
    quality: hasManipulator ? 1 : 0.6,
    // 1.1.0 の Android は圧縮後も Exif が残るので、位置情報の有無を確かめるためにだけ受け取る
    exif: !hasManipulator && Platform.OS === "android",
    // iOS: HEIC を JPEG に変換して受け取る（元データのままだと位置情報ごと上がる・Web で表示できない）
    ...(Platform.OS === "ios"
      ? { preferredAssetRepresentationMode: Picker.UIImagePickerPreferredAssetRepresentationMode.Compatible }
      : {}),
  });
  if (res.canceled) return { images: [], rejected: 0 };
  const assets = (res.assets ?? []).slice(0, remaining);
  const safe = hasManipulator || Platform.OS === "web"
    ? assets
    : assets.filter((a) => isSafeWithoutManipulator(Platform.OS, a));
  return {
    images: safe.map((a) => ({ uri: a.uri, width: a.width ?? 0, height: a.height ?? 0 })),
    rejected: assets.length - safe.length,
  };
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
  if (img.path) return img.path; // やり直し: 上げ済みの写真は上げ直さない
  let blob: Blob | null;
  if (Platform.OS === "web") {
    // 描き直せない画像（ブラウザが読めない HEIC など）は上げない — 元ファイルを上げると Exif が残る
    blob = await shrinkWeb(img).catch(() => null);
    if (!blob) throw new Error("attach/cannot-reencode");
  } else {
    blob = await (await fetch(await shrink(img))).blob();
  }
  const type = blob.type && blob.type.startsWith("image/") ? blob.type : "image/jpeg";
  const ext = type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
  const path = `uploads/${uid}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  await uploadBytes(ref(storage, path), blob, { contentType: type });
  img.path = path;
  return path;
}

/** 選んだ写真を順にアップロード（途中で失敗したら例外。成功分は img.path に残り、やり直しで再利用する） */
export async function uploadAttachImages(uid: string, imgs: PendingImage[]): Promise<string[]> {
  const paths: string[] = [];
  for (const img of imgs) paths.push(await uploadAttachImage(uid, img));
  return paths;
}

// 表示してよいパスか（uploads/{uid}/{ファイル名} だけ）。投稿の images はクライアントが書く値なので、
// 外部 URL や他の場所のパスが入っていても読みに行かない（追跡ピクセル対策 — SECURITY-1.1 §8 と同じ考え方）
const ATTACH_PATH = /^uploads\/([A-Za-z0-9]{1,128})\/[A-Za-z0-9._-]{1,80}$/;
export function isAttachPath(p: unknown): p is string {
  return typeof p === "string" && ATTACH_PATH.test(p);
}

/**
 * 投稿者（送信者）本人のフォルダの写真か。
 * 他人の写真のパスを自分の投稿に書き込んで「転載」されても表示しない
 * （規則でも作成時に本人のパスだけに絞るが、古い文書・規則の配備前に備えて表示側でも見る）
 */
export function isAttachPathOf(p: unknown, ownerUid: string | null | undefined): p is string {
  if (typeof p !== "string" || !ownerUid) return false;
  const m = ATTACH_PATH.exec(p);
  return !!m && m[1] === ownerUid;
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
