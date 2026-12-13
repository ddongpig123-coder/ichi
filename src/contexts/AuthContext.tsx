import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import { usePathname } from "expo-router";
import { onAuthStateChanged, signInAnonymously, User } from "firebase/auth";
import { auth } from "../config/firebase";
import { ensureUserProfile, getUserProfile } from "../services/userService";
import { markActiveToday } from "../services/activityService";
import { noteUseDay } from "../services/reviewPrompt";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  // 実際の学校ドメイン（users.schoolDomain = オンボーディングで保存）。
  // null = 学校未選択(「その他」) または まだ未ロード。
  // 「未ロード」と「学校なし」は schoolReady で区別する（schoolReady=true かつ null なら学校なし）。
  // ※ 学校未選択のユーザーには学校掲示板を出さず、全国の留学生ラウンジに誘導する方針（§5）。
  schoolDomain: string | null;
  // users プロフィール読み込み完了フラグ。false の間は schoolDomain の判断を保留すること
  // （例: 掲示板は schoolReady まで待ってから、null なら「学校を選択」導線を出す）。
  schoolReady: boolean;
  // プロフィールの読み込みに失敗した（オフライン起動など）。このとき schoolDomain は null だが
  // 「学校を選んでいない」とは限らない → 「学校を選んでください」系の案内は出さないこと
  schoolLoadFailed: boolean;
  // オンボーディング等で学校を保存した後に呼ぶ（reload せずに schoolDomain を反映するため）。
  refreshSchoolDomain: () => Promise<void>;
}

// Web でゲスト口座を作らないページ（2026-12-05）。
// 友達招待リンク（https://…web.app/add-friend?…）は LINE などからブラウザで開かれ、
// 画面は「App Store / アプリで開く」ボタンだけなのに、ここで匿名ログインすると
// 開いた回数だけゲスト口座が増えていた（user-stats の加入者数が実人数より大きく見える原因）。
// 規約・プライバシーも単体で開かれるだけなので同じ扱い。
// ※ ネイティブは対象外（アプリで /add-friend を開いたときは uid が要る）。
// ※ ここからアプリ内の別画面へ移ったら、その時点で匿名ログインする（下の effect）。
const GUEST_FREE_WEB_PAGES = /^\/(add-friend|terms|privacy)\/?$/;
function isGuestFreeWebPage(pathname: string | null | undefined): boolean {
  return Platform.OS === "web" && GUEST_FREE_WEB_PAGES.test(pathname ?? "");
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  loading: true,
  schoolDomain: null,
  schoolReady: false,
  schoolLoadFailed: false,
  refreshSchoolDomain: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [schoolDomain, setSchoolDomain] = useState<string | null>(null);
  const [schoolReady, setSchoolReady] = useState(false);
  const [schoolLoadFailed, setSchoolLoadFailed] = useState(false);
  // Firebase が「ログインなし」と答えた状態（このとき匿名ログインするかを下の effect で決める）
  const [signedOut, setSignedOut] = useState(false);
  const signingInRef = useRef(false); // 匿名ログインを二重に呼ばない
  const pathname = usePathname();

  const loadSchoolDomain = useCallback(async (uid: string) => {
    try {
      const p = await getUserProfile(uid);
      setSchoolDomain(p?.schoolDomain ?? null);
      setSchoolLoadFailed(false);
    } catch (e) {
      console.warn("load schoolDomain failed:", e);
      setSchoolDomain(null);
      setSchoolLoadFailed(true);
    } finally {
      setSchoolReady(true);
    }
  }, []);

  // オンボーディング完了直後などに呼び出して schoolDomain を最新化する。
  const refreshSchoolDomain = useCallback(async () => {
    const uid = auth.currentUser?.uid;
    if (uid) await loadSchoolDomain(uid);
  }, [loadSchoolDomain]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (u) => {
      setSignedOut(!u);
      if (u) {
        // 先に user を差し替える。ensureUserProfile(通信)を待つ間に古い uid のまま
        // 画面が Firestore を読むと、トークンは新 uid なので permission-denied になるため。
        setUser(u);
        setLoading(false);
        // 匿名ユーザー含め、初回進入時にusersドキュメントを保証する
        try {
          await ensureUserProfile(u.uid, u.email);
        } catch (e) {
          console.warn("ensureUserProfile failed:", e);
        }
        // 実校スコープ判定のため users.schoolDomain をロードする
        setSchoolReady(false);
        await loadSchoolDomain(u.uid);
        // 利用指標（docs/METRICS.md）。待たない・失敗しても何もしない
        void markActiveToday(u.uid);
        void noteUseDay(); // 評価ダイアログを出す条件（使った日数）
      }
    });
    return unsubscribe;
  }, [loadSchoolDomain]);

  // 開きっぱなしで日付をまたいだ人も「その日開いた」に数える（前面に戻ったとき 1 日 1 回）
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      const uid = auth.currentUser?.uid;
      if (state === "active" && uid) {
        void markActiveToday(uid);
        void noteUseDay();
      }
    });
    return () => sub.remove();
  }, []);

  // ログインなし → 匿名自動ログイン（Web の招待・規約ページだけは作らない）
  useEffect(() => {
    if (!signedOut) return;
    if (isGuestFreeWebPage(pathname)) {
      setLoading(false); // 待たせない（このページは user なしで表示できる）
      return;
    }
    if (signingInRef.current) return;
    signingInRef.current = true;
    signInAnonymously(auth)
      .catch((e) => console.warn("signInAnonymously failed:", e))
      .finally(() => { signingInRef.current = false; });
  }, [signedOut, pathname]);

  return (
    <AuthContext.Provider value={{ user, loading, schoolDomain, schoolReady, schoolLoadFailed, refreshSchoolDomain }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
