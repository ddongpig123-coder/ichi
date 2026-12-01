import { useEffect, useState } from "react";
import { Platform } from "react-native";
import * as Updates from "expo-updates";

// ============================================================
// 新しくインストールした人の**初回起動**で、最新の OTA を先に当ててから始める（2026-11-30）。
//
// なぜ: ストア版アプリの初回起動はアプリに内蔵された JS（ビルドした時点の版）で動き、OTA は
//       「次の起動」から当たる。そのため 2026-11-28 に学校一覧を 10 → 69 校に増やしたあとも、
//       新しく入れた東洋大学の学生には初回のオンボーディングで古い一覧（10校）が出ていた。
// どう: オンボーディングを開いたとき、内蔵版で動いている（= まだ OTA を一度も当てていない）なら
//       更新を確認 → あれば取ってきて再起動。合計で最大 CHECK_MS + FETCH_MS 待つ。
//       間に合わなければそのまま続ける（次の起動で当たる。今までと同じ）。
// ・毎回の起動を遅くしないよう、app.json の fallbackToCacheTimeout ではなくここだけで待つ
// ・expo-updates は 1.0.0 から入っている部品なので先頭 import で問題ない（storeVersion.ts と同じ）
// ============================================================

const CHECK_MS = 4000;
const FETCH_MS = 15000;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);
}

// "checking" = 確認中（オンボーディングはこの間スピナー）/ "ready" = 始めてよい
export function useFirstLaunchUpdate(enabled: boolean): "checking" | "ready" {
  const shouldCheck =
    enabled && Platform.OS !== "web" && !__DEV__ && Updates.isEnabled && Updates.isEmbeddedLaunch;
  const [state, setState] = useState<"checking" | "ready">(shouldCheck ? "checking" : "ready");

  useEffect(() => {
    if (!shouldCheck) return;
    let alive = true;
    (async () => {
      try {
        const check = await withTimeout(Updates.checkForUpdateAsync(), CHECK_MS);
        if (check?.isAvailable) {
          const fetched = await withTimeout(Updates.fetchUpdateAsync(), FETCH_MS);
          if (fetched?.isNew) {
            await Updates.reloadAsync(); // 最新の JS で起動し直す（オンボーディングの最初から）
            return;
          }
        }
      } catch {
        // オフライン等 — そのまま始める
      }
      if (alive) setState("ready");
    })();
    return () => { alive = false; };
  }, [shouldCheck]);

  return state;
}
