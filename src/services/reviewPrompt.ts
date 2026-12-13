import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";
import AsyncStorage from "@react-native-async-storage/async-storage";

// ============================================================
// ストアの評価ダイアログ（2026-12 成長計画: 星評価を増やしてストア検索の順位を上げる）
// OS 標準のダイアログ（iOS: SKStoreReviewController / Android: In-App Review）を出すだけ。
// 星やレビューを書くかは本人が決める。こちらから文言で評価をお願いしたり、
// 星の数で出し分けたりはしない（Apple・Google のガイドライン違反になる）。
//
// 出すのは「満足していそうな場面」だけ:
//   ・時間割を保存した直後 ／ 招待リンクで友達になった直後
//   ・かつ アプリを使った日が 3 日以上（日本時間の日付で数える）
//   ・かつ 前回から 120 日以上たっている（初回はいつでも）
// OS 側にも回数制限があり（iOS は 1 年 3 回まで）、呼んでも出ないことがある。
//
// 🔴 旧バイナリ（1.1.1 以前）を落とさないこと。expo-store-review は 1.2.0 から入るネイティブ部品。
//   トップレベルで import せず、部品があるか requireOptionalNativeModule で確かめてから
//   関数の中で require する（timetableOcrService.ts と同じ形。OTA-2026-11 §0）。
//   部品が無いアプリでは何もしないだけ。
// ============================================================

type StoreReviewModule = typeof import("expo-store-review");

const DAYS_KEY = "ichi:reviewUseDays"; // 使った日の数と最後の日 {count, last}
const ASKED_KEY = "ichi:reviewAskedAt"; // 最後にダイアログを呼んだ時刻（ms）

const MIN_USE_DAYS = 3;
const INTERVAL_MS = 120 * 24 * 3600 * 1000;
const DELAY_MS = 1500; // 画面遷移が終わってから出す

const available: boolean =
  Platform.OS !== "web" && requireOptionalNativeModule("ExpoStoreReview") != null;

function loadStoreReview(): StoreReviewModule | null {
  if (!available) return null;
  try {
    return require("expo-store-review") as StoreReviewModule;
  } catch {
    return null;
  }
}

function jstDay(now = Date.now()): string {
  return new Date(now + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

interface UseDays {
  count: number;
  last: string;
}

async function readDays(): Promise<UseDays> {
  try {
    const raw = await AsyncStorage.getItem(DAYS_KEY);
    if (raw) {
      const v = JSON.parse(raw) as Partial<UseDays>;
      if (typeof v.count === "number" && typeof v.last === "string") return { count: v.count, last: v.last };
    }
  } catch {
    // 壊れていたら数え直す
  }
  return { count: 0, last: "" };
}

/** アプリを開いた日を数える（1 日 1 回だけ増える）。失敗しても何もしない */
export async function noteUseDay(): Promise<void> {
  if (!available) return;
  try {
    const today = jstDay();
    const d = await readDays();
    if (d.last === today) return;
    await AsyncStorage.setItem(DAYS_KEY, JSON.stringify({ count: d.count + 1, last: today }));
  } catch {
    // 端末の保存に失敗しても、評価ダイアログが出ないだけ
  }
}

let busy = false;

/**
 * 満足していそうな場面で呼ぶ。条件を満たしたときだけ OS の評価ダイアログを出す。
 * 待たなくてよい（void で呼ぶ）。失敗しても何もしない。
 */
export async function maybeAskForReview(): Promise<void> {
  const mod = loadStoreReview();
  if (!mod || busy) return;
  busy = true;
  try {
    const d = await readDays();
    if (d.count < MIN_USE_DAYS) return;
    const askedAt = Number((await AsyncStorage.getItem(ASKED_KEY)) ?? 0);
    if (askedAt && Date.now() - askedAt < INTERVAL_MS) return;
    if (!(await mod.isAvailableAsync())) return;
    await new Promise((r) => setTimeout(r, DELAY_MS));
    await AsyncStorage.setItem(ASKED_KEY, String(Date.now()));
    await mod.requestReview();
  } catch {
    // 出なくても困らない
  } finally {
    busy = false;
  }
}
