import React, { useEffect, useMemo, useState, useRef, useCallback } from "react";
import {
  View,
  Text,
  ScrollView,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Platform,
  Keyboard,
  Dimensions,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useAuth } from "../../../src/contexts/AuthContext";
import { useTheme } from "../../../src/contexts/ThemeContext";
import { useBlock } from "../../../src/contexts/BlockContext";
import { useHidden } from "../../../src/contexts/HiddenContext";
import {
  fetchLoungePost,
  fetchLoungeComments,
  createLoungeComment,
  toggleLoungeLike,
  checkLoungeLiked,
  softDeleteLoungePost,
  softDeleteLoungeComment,
  toggleLoungeCommentLike,
  fetchLikedLoungeCommentIds,
  setBestLoungeComment,
  clearBestLoungeComment,
} from "../../../src/services/loungeService";
import { findBannedWords } from "../../../src/utils/contentFilter";
import { useNotifications } from "../../../src/contexts/NotificationsContext";
import BannedWordWarning from "../../../src/components/common/BannedWordWarning";
import { getOrCreateChat } from "../../../src/services/chatService";
import { invalidateFeedCache } from "../../../src/services/forestFeedService";
import ModerationMenu from "../../../src/components/common/ModerationMenu";
import { useI18n } from "../../../src/contexts/I18nContext";
import { timeAgo } from "../../../src/i18n/translations";
import type { ReportTargetType } from "../../../src/types/moderation";
import type { Theme } from "../../../src/theme/themes";
import { friendlyErrorBody } from "../../../src/utils/writeError";
import { notify } from "../../../src/utils/dialog";
import { COMMENT_MAX } from "../../../src/data/limits";
import { addScrap, isScrapped, removeScrap } from "../../../src/services/scrapService";
import { scrapKey } from "../../../src/types/scrap";
import { recordCommentedPost } from "../../../src/services/commentedPostsStore";
import LoadError from "../../../src/components/common/LoadError";
import { LOUNGES, isQaLounge, loungeLabel, type LoungeId, type LoungePost, type LoungeComment } from "../../../src/types/lounge";
import { qaTagLabel } from "../../../src/types/board";
import { offerPushAfter } from "../../../src/components/push/offerPush";
import AttachedImages from "../../../src/components/attach/AttachedImages";

const BEST_COLOR = "#E0A500"; // ベストアンサー（金）。学校の投稿詳細と同じ


export default function LoungePostDetailScreen() {
  const { loungeId, postId } = useLocalSearchParams<{ loungeId: string; postId: string }>();
  const { user, schoolDomain } = useAuth();
  const { theme } = useTheme();
  const { t, language } = useI18n();
  const { isBlocked } = useBlock();
  const { isHidden } = useHidden();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const router = useRouter();
  const insets = useSafeAreaInsets();

  // ⚠️ 【暫定・12月にネイティブ化する時は丸ごと削除すること】
  //   これは JS だけでキーボードを避ける暫定実装。「OSはキーボード表示時に画面を
  //   リサイズ/パンしない」という前提に依存しており、この前提が成り立たない端末では
  //   二重に持ち上がる/持ち上がらない等で破綻する（＝全端末保証は不可）。
  //   全端末保証は react-native-keyboard-controller（ネイティブ, EAS dev build 必須）で行う。
  //   → ネイティブ化の際は削除するもの:
  //      ① この kbInset state と下の useEffect（Keyboard リスナー）
  //      ② ルート <View style={{ flex:1, paddingBottom: kbInset }}>（KeyboardProvider 配下の
  //         KeyboardStickyView 等に置換）
  //      ③ 入力バーの paddingBottom の kbInset 分岐（insets.bottom 固定に戻す）
  //      ④ 未使用になる Keyboard / Dimensions の import
  //   （自由掲示板 app/post/[boardId]/[postId].tsx にも同じ暫定実装あり — 一緒に消すこと）
  //
  // キーボードがせり上がった分（画面下端からの遮蔽量 = window高 - screenY）だけ手動で持ち上げる。
  // screenY が無い端末向けに height + insets.bottom のフォールバックも持つ。
  const [kbInset, setKbInset] = useState(0);
  useEffect(() => {
    const onShow = (e: any) => {
      const ec = e?.endCoordinates ?? {};
      const winH = Dimensions.get("window").height;
      let lift = 0;
      if (ec.screenY != null && ec.screenY > 0 && ec.screenY < winH) lift = winH - ec.screenY;
      else if (ec.height) lift = ec.height + insets.bottom; // screenY が無い端末向けフォールバック
      setKbInset(lift);
    };
    const s = Keyboard.addListener("keyboardDidShow", onShow);
    const f = Keyboard.addListener("keyboardDidChangeFrame", onShow);
    const h = Keyboard.addListener("keyboardDidHide", () => setKbInset(0));
    return () => { s.remove(); f.remove(); h.remove(); };
  }, [insets.bottom]);

  const { markPostSeen } = useNotifications();
  const [post, setPost] = useState<LoungePost | null>(null);
  const [comments, setComments] = useState<LoungeComment[]>([]);
  const [loading, setLoading] = useState(true);
  // 読み込み失敗（通信）。「投稿が見つかりません」と区別して再試行を出す
  const [loadError, setLoadError] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [commentText, setCommentText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [liked, setLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(0);
  const [liking, setLiking] = useState(false);
  // スクラップ（users/{uid}/scraps）。開いたときに 1 回だけ有無を読む
  const [scrapped, setScrapped] = useState(false);
  const [scrapBusy, setScrapBusy] = useState(false);
  // commentId を持つときはコメント対象（削除の分岐に使う）
  const [modTarget, setModTarget] = useState<
    | {
        targetType: ReportTargetType;
        targetPath: string;
        targetAuthorUid: string;
        commentId?: string;
      }
    | null
  >(null);
  const [bannedWords, setBannedWords] = useState<string[]>([]);
  const scrollRef = useRef<ScrollView>(null);
  // コメント/返信のいいね状態
  const [likedComments, setLikedComments] = useState<Set<string>>(new Set());
  const [likingComment, setLikingComment] = useState<string | null>(null);
  // 返信のスレッド文脈（rootId=スレッド root コメント id）と、取り外し可能なメンション（返信先の人）を分離。
  // メンションだけ消しても reply(スレッド文脈)は残る = メンションなしの返信として投稿（一般コメントにしない）。
  const [reply, setReply] = useState<{ rootId: string } | null>(null);
  const [mention, setMention] = useState<{ uid: string; label: string } | null>(null);
  const inputRef = useRef<TextInput>(null);
  // 返信ボタン押下のたびに +1。onPress 内で同期 focus するとレンダー確定前（メンションチップが
  // まだレイアウトに入っていない）で Android がキーボードを開かないことがあるため、
  // レンダー確定後の effect でフォーカスする（= 閉じたキーボードでも確実に開く）。
  const [replyFocusNonce, setReplyFocusNonce] = useState(0);
  useEffect(() => {
    if (replyFocusNonce === 0) return;
    inputRef.current?.focus();
    const id = setTimeout(() => inputRef.current?.focus(), 150);
    return () => clearTimeout(id);
  }, [replyFocusNonce]);

  // コメント一覧を取得し、自分がいいね済みの id 集合も合わせてロードする。
  const loadComments = useCallback(async () => {
    const c = await fetchLoungeComments(loungeId as LoungeId, postId);
    setComments(c);
    if (user && c.length) {
      fetchLikedLoungeCommentIds(loungeId as LoungeId, postId, c.map((x) => x.id), user.uid)
        .then(setLikedComments)
        .catch(() => {});
    }
    return c;
  }, [loungeId, postId, user]);

  useEffect(() => {
    if (!loungeId || !postId) return;
    Promise.all([
      fetchLoungePost(loungeId as LoungeId, postId),
      loadComments(),
      user ? checkLoungeLiked(loungeId as LoungeId, postId, user.uid) : Promise.resolve(false),
    ]).then(([p, _c, isLiked]) => {
      const mine = p as LoungePost | null;
      const loadedComments = _c as LoungeComment[];
      setPost(mine);
      if (mine && user) {
        isScrapped(user.uid, scrapKey("lounge", loungeId as string, postId)).then(setScrapped).catch(() => {});
      }
      setLiked(isLiked as boolean);
      setLikeCount(mine?.likeCount ?? 0);
      // 自分の投稿を開いたら「新着コメント」の赤丸を消す
      if (mine && user && mine.authorUid === user.uid) {
        markPostSeen("lounge", loungeId as string, postId, mine.commentCount ?? 0);
      }
      // ベストアンサーが削除済み/不在なら「解決済み」を解除する（学校の投稿詳細と同じ。
      // 投稿を更新できるのは作成者だけなので、作成者が開いた時に直す）
      if (mine && !mine.deleted && mine.bestCommentId && user && mine.authorUid === user.uid) {
        const best = loadedComments.find((c) => c.id === mine.bestCommentId);
        if (!best || best.deleted) {
          clearBestLoungeComment(loungeId as LoungeId, postId).catch(() => {});
          setPost((prev) => (prev ? { ...prev, bestCommentId: null, resolved: false } : prev));
        }
      }
    })
      .catch((e) => {
        console.warn("lounge post load failed:", e);
        setLoadError(true);
      })
      .finally(() => setLoading(false));
  }, [loungeId, postId, reloadNonce]);

  function retryLoad() {
    setLoadError(false);
    setLoading(true);
    setReloadNonce((n) => n + 1);
  }

  // コメントのいいね: 押した瞬間に見た目を切り替え、失敗したら元に戻す
  function applyCommentLike(commentId: string, isLiked: boolean, count: number) {
    setComments((prev) => prev.map((c) => (c.id === commentId ? { ...c, likeCount: count } : c)));
    setLikedComments((prev) => {
      const n = new Set(prev);
      if (isLiked) n.add(commentId); else n.delete(commentId);
      return n;
    });
  }

  async function handleCommentLike(commentId: string) {
    if (!user || likingComment) return;
    const prevLiked = likedComments.has(commentId);
    const prevCount = comments.find((c) => c.id === commentId)?.likeCount ?? 0;
    applyCommentLike(commentId, !prevLiked, Math.max(0, prevCount + (prevLiked ? -1 : 1)));
    setLikingComment(commentId);
    try {
      const res = await toggleLoungeCommentLike(loungeId as LoungeId, postId, commentId, user.uid);
      applyCommentLike(commentId, res.liked, res.likeCount);
    } catch (e: any) {
      applyCommentLike(commentId, prevLiked, prevCount);
      notify(t("common.error"), friendlyErrorBody(e, t));
    } finally {
      setLikingComment(null);
    }
  }

  // 森（全国）からのメッセージ。1.0 では学校スコープの部屋を作っていたため
  // 他校ユーザー宛てが相手に届かなかった。1.1 で全国スコープに移設して解消。
  async function handleSendMessage(targetUid: string) {
    if (!user || !post) {
      notify(t("post.dmLoading"));
      return;
    }
    if (user.uid === targetUid) return; // 自分宛ては導線自体を出していない
    // try/catch が無いと、失敗が未捕捉エラーになって赤い画面が出る
    // （学校掲示板側は S1/QA 9 で直っていたが、森側は漏れていた）
    try {
      const chatRoomId = await getOrCreateChat(user.uid, targetUid, post.title);
      router.push(`/(tabs)/messages/${chatRoomId}`);
    } catch (e: any) {
      notify(t("post.dmFailed"), friendlyErrorBody(e, t));
    }
  }

  // 押した瞬間に見た目を切り替え（待たせない）、失敗したら元に戻して知らせる。
  // 以前は失敗すると liking が true のまま残り、ボタンが二度と押せなくなっていた。
  async function handleLike() {
    if (!user || liking) return;
    const prevLiked = liked;
    const prevCount = likeCount;
    setLiked(!prevLiked);
    setLikeCount(Math.max(0, prevCount + (prevLiked ? -1 : 1)));
    setLiking(true);
    try {
      const result = await toggleLoungeLike(loungeId as LoungeId, postId, user.uid);
      setLiked(result.liked);
      setLikeCount(result.likeCount);
    } catch (e: any) {
      setLiked(prevLiked);
      setLikeCount(prevCount);
      notify(t("common.error"), friendlyErrorBody(e, t));
    } finally {
      setLiking(false);
    }
  }

  // ベストアンサー選択/解除（質問の作成者のみ）。選ぶと解決済みに。学校の投稿詳細と同じ
  const [bestBusy, setBestBusy] = useState(false);
  async function handleSelectBest(commentId: string) {
    if (!post || bestBusy) return;
    setBestBusy(true);
    const next = post.bestCommentId === commentId ? null : commentId;
    try {
      if (next) await setBestLoungeComment(loungeId as LoungeId, postId, next);
      else await clearBestLoungeComment(loungeId as LoungeId, postId);
      setPost({ ...post, bestCommentId: next, resolved: !!next });
    } catch (e: any) {
      notify(t("common.error"), friendlyErrorBody(e, t));
    } finally {
      setBestBusy(false);
    }
  }

  // 自分の投稿・コメントの削除（ソフトデリート）。学校掲示板と同じ扱い。
  async function handleDelete() {
    if (!modTarget) return;
    if (modTarget.commentId) {
      await softDeleteLoungeComment(loungeId as LoungeId, postId, modTarget.commentId);
      await loadComments();
    } else {
      await softDeleteLoungePost(loungeId as LoungeId, postId);
      invalidateFeedCache(); // ホームの「最近の投稿」から消えるように
      // 直リンクで開いた場合は戻り先がないので一覧へ差し替え
      if (router.canGoBack()) router.back();
      else router.replace(`/lounge/${loungeId}`);
    }
  }

  async function handleComment() {
    if (!commentText.trim()) return;
    if (!user) { notify(t("post.loginRequired")); return; }

    const hits = findBannedWords(commentText);
    if (hits.length) { setBannedWords(hits); return; }
    await submitComment();
  }

  // スクラップ（ブックマーク）の付け外し。板名・タイトルの写しを users/{uid}/scraps に置く
  async function toggleScrap() {
    if (!user || !post || scrapBusy) return;
    setScrapBusy(true);
    const key = scrapKey("lounge", loungeId as string, postId);
    try {
      if (scrapped) {
        await removeScrap(user.uid, key);
        setScrapped(false);
      } else {
        const meta = LOUNGES.find((l) => l.id === loungeId);
        await addScrap(user.uid, {
          kind: "lounge",
          boardId: loungeId as string,
          postId,
          schoolDomain: null,
          title: post.title,
          boardLabel: meta?.label ?? (loungeId as string),
          boardLabelKo: meta?.labelKo ?? meta?.label ?? (loungeId as string),
        });
        setScrapped(true);
      }
    } catch (e: any) {
      notify(t("post.scrapFailed"), friendlyErrorBody(e, t));
    } finally {
      setScrapBusy(false);
    }
  }

  async function submitComment() {
    if (!user) return;
    setBannedWords([]);
    setSubmitting(true);
    try {
      await createLoungeComment(
        loungeId as LoungeId, postId, user.uid, commentText.trim(),
        reply?.rootId ?? null, mention?.uid ?? null
      );
      // 「コメントした投稿」（端末ローカル）に記録
      {
        const meta = LOUNGES.find((l) => l.id === loungeId);
        recordCommentedPost({
          kind: "lounge",
          boardId: loungeId as string,
          postId,
          schoolDomain: null,
          title: post?.title ?? "",
          boardLabel: meta?.label ?? (loungeId as string),
          boardLabelKo: meta?.labelKo ?? meta?.label ?? (loungeId as string),
        });
      }
      await loadComments();
      // 初めてのコメントのあとに 1 回だけ「返信が来たら通知しましょうか？」（RELEASE-PLAN N2）
      offerPushAfter("comment", user.uid, language, t);
      setCommentText("");
      setReply(null);
      setMention(null);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
    } catch (e: any) {
      notify(t("post.commentFailed"), friendlyErrorBody(e, t));
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return <View style={styles.center}><ActivityIndicator size="large" color={theme.primary} /></View>;
  }

  if (loadError) {
    return <LoadError onRetry={retryLoad} />;
  }

  if (!post) {
    return <View style={styles.center}><Text style={{ color: theme.textSecondary }}>{t("post.notFound")}</Text></View>;
  }

  // 削除済みは本文を出さず墓標だけ（ドキュメントは6ヶ月保存）
  if (post.deleted) {
    return (
      <View style={styles.center}>
        <Text style={{ color: theme.textSecondary }}>{t("moderation.deletedPost")}</Text>
      </View>
    );
  }

  const lounge = LOUNGES.find((l) => l.id === loungeId);

  const anonNumbers = new Map<string, number>();
  for (const c of comments) {
    if (!anonNumbers.has(c.authorUid)) anonNumbers.set(c.authorUid, anonNumbers.size + 1);
  }

  // 1階層フラットのスレッド化: トップレベル + スレッドごとの返信配列（parentId=root id）。
  const topLevelComments = comments.filter((c) => !c.parentId);
  const repliesByParent = new Map<string, LoungeComment[]>();
  for (const c of comments) {
    if (c.parentId) {
      const arr = repliesByParent.get(c.parentId) ?? [];
      arr.push(c);
      repliesByParent.set(c.parentId, arr);
    }
  }
  // 「コメント N」は実際に見える数。非表示（通報済み）・ブロック中の相手の分は数えない
  // （以前は deleted だけ除いていて、N=3 なのに 2 件しか並ばないことがあった）
  const visibleCommentCount = comments.filter(
    (c) => !c.deleted && !isHidden(c.id) && !isBlocked(c.authorUid)
  ).length;

  // 質問掲示板（知恵袋化）の状態。ベストアンサーは作成者が回答(トップレベルコメント)から選ぶ
  const isQa = isQaLounge(loungeId);
  const isAuthor = !!user && user.uid === post.authorUid;
  const bestId = post.bestCommentId ?? null;
  // ベストアンサーを先頭に固定（残りは元の順序）
  const orderedTopLevel =
    isQa && bestId && topLevelComments.some((c) => c.id === bestId)
      ? [...topLevelComments.filter((c) => c.id === bestId), ...topLevelComments.filter((c) => c.id !== bestId)]
      : topLevelComments;

  // 返信開始: スレッド root にぶら下げ、返信先の人をメンション。
  // フォーカスはタップのジェスチャ内で同期呼び出し（= 入力欄を直接タップしたのと同じ。setTimeout で
  // 遅延させるとジェスチャ文脈を外れて Android がキーボードを出さないため）。
  const startReply = (c: LoungeComment) => {
    setReply({ rootId: c.parentId ?? c.id });
    setMention({ uid: c.authorUid, label: `${t("boards.anonymous")}${anonNumbers.get(c.authorUid)}` });
    setReplyFocusNonce((n) => n + 1); // レンダー確定後に effect でフォーカス（確実にキーボードを開く）
  };

  // コメント/返信カード。isReply=返信スタイル（インデント＋左アクセント）。メンションは @匿名N。
  const renderCommentCard = (c: LoungeComment, isReply: boolean) => {
    // 非表示にしたコメント（通報済み含む）はフィードから完全に消す
    if (isHidden(c.id)) return null;
    if (c.deleted) {
      return (
        <View key={c.id} style={[styles.commentCard, isReply && styles.replyCard]}>
          <Text style={styles.blockedText}>{t("moderation.deletedComment")}</Text>
        </View>
      );
    }
    if (isBlocked(c.authorUid)) {
      return (
        <View key={c.id} style={[styles.commentCard, isReply && styles.replyCard]}>
          <Text style={styles.blockedText}>{t("post.blockedComment")}</Text>
        </View>
      );
    }
    const likedByMe = likedComments.has(c.id);
    const isBest = isQa && bestId === c.id && !isReply;
    const canSelectBest = isQa && isAuthor && !isReply && c.authorUid !== post.authorUid;
    return (
      <View key={c.id} style={[styles.commentCard, isReply && styles.replyCard, isBest && styles.bestCard]}>
        {isBest ? (
          <View style={styles.bestBadge}>
            <Text style={styles.bestBadgeText}>★ {t("qa.bestAnswer")}</Text>
          </View>
        ) : null}
        <View style={styles.commentAuthorRow}>
          {isReply && <Text style={styles.replyArrow}>↳</Text>}
          <TouchableOpacity
            disabled={!user || user.uid === c.authorUid}
            onPress={() => handleSendMessage(c.authorUid)}
          >
            <Text style={styles.commentAuthor}>{t("boards.anonymous")}{anonNumbers.get(c.authorUid)}</Text>
          </TouchableOpacity>
          {c.authorUid === post.authorUid && (
            <View style={styles.authorTag}>
              <Text style={styles.authorTagText}>{t("post.authorTag")}</Text>
            </View>
          )}
          <View style={{ flex: 1 }} />
          <TouchableOpacity
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            onPress={() =>
              setModTarget({
                targetType: "comment",
                targetPath: `lounges/${loungeId}/posts/${postId}/comments/${c.id}`,
                targetAuthorUid: c.authorUid,
                commentId: c.id,
              })
            }
          >
            <Text style={styles.moreBtn}>⋯</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.commentBody}>
          {c.mentionUid ? (
            <Text style={styles.mention}>@{t("boards.anonymous")}{anonNumbers.get(c.mentionUid)} </Text>
          ) : null}
          {c.body}
        </Text>
        <View style={styles.commentFooter}>
          <Text style={styles.commentTime}>{timeAgo(language, c.createdAt)}</Text>
          <TouchableOpacity
            style={styles.cmtAction}
            disabled={!user || likingComment === c.id}
            onPress={() => handleCommentLike(c.id)}
          >
            {/* 質問板は「ナイス」(知恵袋), 他板は従来のハート（学校と同じ） */}
            <Text style={[styles.cmtActionText, likedByMe && styles.cmtLikeOn]}>
              <Ionicons
                name={isQa ? (likedByMe ? "thumbs-up" : "thumbs-up-outline") : likedByMe ? "heart" : "heart-outline"}
                size={13}
                color={likedByMe ? theme.accent : theme.textSecondary}
              />{" "}
              {isQa ? `${t("qa.nice")} ${c.likeCount}` : c.likeCount}
            </Text>
          </TouchableOpacity>
          {/* 返信はコメント・返信の両方に表示（req 2）。返信への返信も同じスレッドにフラット追加（req 5）。 */}
          <TouchableOpacity style={styles.cmtAction} onPress={() => startReply(c)}>
            <Text style={styles.cmtActionText}>{t("post.reply")}</Text>
          </TouchableOpacity>
          {/* ベストアンサー選択（質問の作成者のみ・他者の回答に対して） */}
          {canSelectBest ? (
            <TouchableOpacity style={styles.cmtAction} disabled={bestBusy} onPress={() => handleSelectBest(c.id)}>
              <Text style={[styles.cmtActionText, styles.bestSelectText]}>
                {bestId === c.id ? `★ ${t("qa.cancelBest")}` : `☆ ${t("qa.selectBest")}`}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    );
  };

  return (
    <View style={{ flex: 1, paddingBottom: kbInset }}>
      <ScrollView ref={scrollRef} style={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.postCard}>
          <View style={styles.boardTagRow}>
            <Text style={styles.boardTag}>{lounge ? loungeLabel(lounge, language) : ""}</Text>
            {isQa ? (
              <View style={[styles.qaBadge, post.resolved ? styles.qaBadgeResolved : styles.qaBadgeOpen]}>
                <Text style={[styles.qaBadgeText, post.resolved ? styles.qaBadgeTextResolved : styles.qaBadgeTextOpen]}>
                  {post.resolved ? t("qa.resolved") : t("qa.open")}
                </Text>
              </View>
            ) : null}
            {isQa && qaTagLabel(post.tag, language) ? (
              <View style={styles.tagChip}>
                <Text style={styles.tagChipText}># {qaTagLabel(post.tag, language)}</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.postTitle}>{post.title}</Text>
          <View style={styles.metaRow}>
            {/* 作成者=タップでメッセージ。学校掲示板と同じチップ（灰色文字だとボタンに見えない）。
                QA 9 では S3（チャット全国化）まで保留していたが、S3 完了で適用 */}
            {user && user.uid !== post.authorUid ? (
              <TouchableOpacity
                style={styles.authorChip}
                onPress={() => handleSendMessage(post.authorUid)}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                accessibilityRole="button"
                accessibilityLabel={t("post.sendMessage")}
              >
                <Ionicons name="chatbubble-ellipses-outline" size={13} color={theme.primary} />
                <Text style={styles.authorChipText}>{t("boards.anonymous")}</Text>
              </TouchableOpacity>
            ) : (
              <Text style={styles.meta}>{t("boards.anonymous")}</Text>
            )}
            <Text style={styles.meta}>·</Text>
            <Text style={styles.meta}>{timeAgo(language, post.createdAt)}</Text>
            <View style={{ flex: 1 }} />
            <TouchableOpacity
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              onPress={() =>
                setModTarget({
                  targetType: "post",
                  targetPath: `lounges/${loungeId}/posts/${postId}`,
                  targetAuthorUid: post.authorUid,
                })
              }
            >
              <Text style={styles.moreBtn}>⋯</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.divider} />
          <Text style={styles.postBody}>{post.body}</Text>
          <AttachedImages paths={post.images} ownerUid={post.authorUid} />
          <View style={styles.actionRow}>
            <TouchableOpacity
              style={[styles.likeBtn, liked && styles.likeBtnActive]}
              onPress={handleLike}
              disabled={liking}
            >
              <Text style={[styles.likeBtnText, liked && styles.likeBtnTextActive]}>
                <Ionicons name={liked ? "heart" : "heart-outline"} size={15} color={liked ? theme.accent : theme.textSecondary} />{" "}
                {likeCount}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.likeBtn, scrapped && styles.likeBtnActive]}
              onPress={toggleScrap}
              disabled={scrapBusy}
            >
              <Text style={[styles.likeBtnText, scrapped && styles.likeBtnTextActive]}>
                <Ionicons name={scrapped ? "bookmark" : "bookmark-outline"} size={15} color={scrapped ? theme.accent : theme.textSecondary} />{" "}
                {t("post.scrap")}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        <Text style={styles.commentHeader}>{isQa ? t("qa.answersHeader") : t("post.commentsHeader")} {visibleCommentCount}</Text>
        {/* 「コメント 0」の下が大きな空白だったので、最初の一言を促す */}
        {visibleCommentCount === 0 && <Text style={styles.commentEmpty}>{t("post.noCommentsHint")}</Text>}
        {orderedTopLevel.map((c) => {
          const replies = repliesByParent.get(c.id) ?? [];
          const aliveReplies = replies.filter((r) => !r.deleted);
          // コメント削除済み かつ 生存返信なし → スレッド丸ごと非表示（req 7,10）。
          // コメント削除済みでも生存返信があれば墓標を残す（req 8）。返信の墓標は維持（req 9）。
          if (c.deleted && aliveReplies.length === 0) return null;
          return (
            <React.Fragment key={c.id}>
              {renderCommentCard(c, false)}
              {replies.map((r) => renderCommentCard(r, true))}
            </React.Fragment>
          );
        })}
        <View style={{ height: 80 }} />
      </ScrollView>

      {/* paddingBottom は常に safe-area bottom で固定（休止時はナビバーに重ならず、
          キーボード表示中(kbInset>0)は画面全体を持ち上げるので小さめ、
          休止時はナビバー分だけ確保して重なりを防ぐ。 */}
      <View style={[styles.inputBar, { paddingBottom: kbInset > 0 ? 10 : Math.max(insets.bottom, 10) }]}>
        {/* 返信を押したら必ず返信モード（대댓글）。メンションあり=「@匿名N ✕」、
            メンションを外しても返信は継続し「↩ 返信」インジケータを表示（取り消し✕なし＝送信でのみ解除）。 */}
        {mention ? (
          <View style={styles.mentionChip}>
            <Text style={styles.mentionChipText}>@{mention.label}</Text>
            <TouchableOpacity onPress={() => setMention(null)} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
              <Text style={styles.mentionChipX}>✕</Text>
            </TouchableOpacity>
          </View>
        ) : reply ? (
          <View style={styles.replyChip}>
            <Text style={styles.replyChipText}>↩ {t("post.reply")}</Text>
          </View>
        ) : null}
        <TextInput
          ref={inputRef}
          style={styles.input}
          placeholder={reply ? t("post.replyPlaceholder") : t("post.commentPlaceholder")}
          placeholderTextColor={theme.textSecondary}
          value={commentText}
          onChangeText={setCommentText}
          maxLength={COMMENT_MAX}
          onKeyPress={({ nativeEvent }) => {
            // バックスペースはメンションのみ外す。返信モードは解除しない（送信で終了）。
            if (nativeEvent.key === "Backspace" && commentText.length === 0 && mention) setMention(null);
          }}
          multiline
        />
        <TouchableOpacity
          style={[styles.sendBtn, (!commentText.trim() || submitting) && styles.disabled]}
          onPress={handleComment}
          disabled={!commentText.trim() || submitting}
        >
          <Text style={styles.sendText}>{t("common.send")}</Text>
        </TouchableOpacity>
      </View>

      {modTarget && (
        <ModerationMenu
          visible
          onClose={() => setModTarget(null)}
          targetType={modTarget.targetType}
          targetPath={modTarget.targetPath}
          targetAuthorUid={modTarget.targetAuthorUid}
          onDelete={handleDelete}
          onHidden={() => {
            if (modTarget.targetType === "post") {
              if (router.canGoBack()) router.back();
              else router.replace(`/lounge/${loungeId}` as any);
            }
          }}
        />
      )}

      <BannedWordWarning
        visible={bannedWords.length > 0}
        words={bannedWords}
        onEdit={() => setBannedWords([])}
      />
    </View>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: theme.background },
    center: { flex: 1, justifyContent: "center", alignItems: "center" },
    postCard: { backgroundColor: theme.card, padding: 20, marginBottom: 8 },
    boardTagRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 },
    boardTag: { fontSize: 12, color: theme.primary, fontWeight: "600" },
    // 質問掲示板（学校の投稿詳細と同じ見た目）
    qaBadge: { borderRadius: 4, paddingHorizontal: 7, paddingVertical: 2 },
    qaBadgeOpen: { backgroundColor: theme.warning + "22" },
    qaBadgeResolved: { backgroundColor: theme.success + "22" },
    qaBadgeText: { fontSize: 11, fontWeight: "800" },
    qaBadgeTextOpen: { color: theme.warning },
    qaBadgeTextResolved: { color: theme.success },
    tagChip: { borderRadius: 4, paddingHorizontal: 7, paddingVertical: 2, backgroundColor: theme.primary + "14" },
    tagChipText: { fontSize: 11, fontWeight: "700", color: theme.primary },
    bestCard: { borderLeftWidth: 3, borderLeftColor: BEST_COLOR, backgroundColor: BEST_COLOR + "0E" },
    bestBadge: { alignSelf: "flex-start", backgroundColor: BEST_COLOR, borderRadius: 4, paddingHorizontal: 8, paddingVertical: 3, marginBottom: 8 },
    bestBadgeText: { fontSize: 11, fontWeight: "800", color: "#fff" },
    bestSelectText: { color: BEST_COLOR, fontWeight: "800" },
    postTitle: { fontSize: 20, fontWeight: "700", color: theme.textPrimary, marginBottom: 8 },
    metaRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 16 },
    meta: { fontSize: 12, color: theme.textSecondary },
    authorChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
      backgroundColor: theme.primary + "1A",
    },
    authorChipText: { fontSize: 12, fontWeight: "600", color: theme.primary },
    moreBtn: { fontSize: 20, color: theme.textSecondary, fontWeight: "700", paddingHorizontal: 4 },
    blockedText: { fontSize: 13, color: theme.textSecondary, fontStyle: "italic" },
    divider: { height: 1, backgroundColor: theme.border, marginBottom: 16 },
    postBody: { fontSize: 15, color: theme.textPrimary, lineHeight: 24 },
    actionRow: { flexDirection: "row", gap: 10, marginTop: 20 },
    likeBtn: {
      alignSelf: "flex-start",
      marginTop: 20,
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 16,
      paddingVertical: 8,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: theme.border,
      backgroundColor: theme.background,
    },
    likeBtnActive: { borderColor: theme.accent, backgroundColor: theme.accent + "1A" },
    likeBtnText: { fontSize: 14, color: theme.textSecondary, fontWeight: "600" },
    likeBtnTextActive: { color: theme.accent },
    commentHeader: { fontSize: 14, fontWeight: "700", color: theme.textSecondary, padding: 16, paddingBottom: 8 },
    commentEmpty: { fontSize: 13, color: theme.textSecondary, paddingHorizontal: 16, paddingBottom: 24 },
    commentCard: { backgroundColor: theme.card, padding: 16, marginBottom: 1 },
    // 返信（대댓글）: インデント＋左アクセント＋薄い背景で通常コメントと区別
    replyCard: {
      marginLeft: 24,
      backgroundColor: theme.background,
      borderLeftWidth: 2,
      borderLeftColor: theme.primary,
      paddingLeft: 14,
    },
    replyArrow: { fontSize: 12, color: theme.textSecondary, marginRight: 2 },
    commentAuthorRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 },
    commentAuthor: { fontSize: 13, fontWeight: "600", color: theme.primary },
    authorTag: {
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 4,
      backgroundColor: theme.primary,
    },
    authorTagText: { fontSize: 10, fontWeight: "700", color: "#fff" },
    commentBody: { fontSize: 14, color: theme.textPrimary, lineHeight: 22 },
    // メンション表示（@匿名N）: 通常本文と区別（プライマリ色・太字）
    mention: { color: theme.primary, fontWeight: "700" },
    commentFooter: { flexDirection: "row", alignItems: "center", gap: 16, marginTop: 8 },
    commentTime: { fontSize: 11, color: theme.textSecondary },
    cmtAction: { flexDirection: "row", alignItems: "center" },
    cmtActionText: { fontSize: 12, color: theme.textSecondary, fontWeight: "600" },
    cmtLikeOn: { color: theme.accent },
    // 入力欄内のメンショントークン（@匿名N ✕）
    mentionChip: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-end",
      gap: 4,
      backgroundColor: theme.primary + "1A",
      borderRadius: 16,
      paddingLeft: 12,
      paddingRight: 8,
      height: 40,
    },
    mentionChipText: { fontSize: 13, color: theme.primary, fontWeight: "700" },
    mentionChipX: { fontSize: 12, color: theme.primary, fontWeight: "700" },
    // メンションを外しても返信中を示すインジケータ（↩ 返信・取り消し✕なし）
    replyChip: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-end",
      backgroundColor: theme.border,
      borderRadius: 16,
      paddingHorizontal: 12,
      height: 40,
    },
    replyChipText: { fontSize: 13, color: theme.textSecondary, fontWeight: "700" },
    inputBar: {
      flexDirection: "row",
      padding: 10,
      paddingBottom: Platform.OS === "ios" ? 24 : 10,
      backgroundColor: theme.card,
      borderTopWidth: 1,
      borderColor: theme.border,
      alignItems: "flex-end",
      gap: 8,
    },
    input: {
      flex: 1,
      backgroundColor: theme.background,
      borderRadius: 20,
      paddingHorizontal: 16,
      paddingVertical: 10,
      fontSize: 14,
      color: theme.textPrimary,
      maxHeight: 100,
    },
    sendBtn: {
      backgroundColor: theme.primary,
      borderRadius: 20,
      paddingHorizontal: 16,
      paddingVertical: 10,
    },
    disabled: { opacity: 0.4 },
    sendText: { color: "#fff", fontWeight: "700", fontSize: 14 },
  });
}
