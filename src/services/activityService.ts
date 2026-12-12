import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getFunctions, httpsCallable } from "firebase/functions";
import { app } from "../config/firebase";

// ============================================================
// 「今日アプリを開いた」の記録（利用指標: DAU・30 日継続率 — docs/METRICS.md）
// サーバーの markActive を 1 端末・1 アカウント・1 日（日本時間）1 回だけ呼ぶ。
// 送るのは端末の種類（ios / android / web）だけ。日付はサーバーが決める。画面・操作は送らない。
// 失敗しても何もしない（その日の集計が 1 人欠けるだけ。アプリの動作には関係ない）。
// ネイティブ部品を使わないので OTA で出せる（firebase/functions は JS）。
// ============================================================

const KEY = "ichi:activeDay"; // 最後に送った「uid:日付」

function jstDay(now = Date.now()): string {
  return new Date(now + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

let inflight = false;

export async function markActiveToday(uid: string): Promise<void> {
  if (inflight) return;
  const mark = `${uid}:${jstDay()}`;
  inflight = true;
  try {
    if ((await AsyncStorage.getItem(KEY)) === mark) return;
    await httpsCallable(getFunctions(app, "asia-northeast1"), "markActive")({ platform: Platform.OS });
    await AsyncStorage.setItem(KEY, mark);
  } catch {
    // 通信エラー・関数が未デプロイなど。次に開いたときにもう一度試す
  } finally {
    inflight = false;
  }
}
