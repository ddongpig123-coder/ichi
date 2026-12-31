import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Keyboard,
  Platform,
} from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useAuth } from "../../../src/contexts/AuthContext";
import { useTheme } from "../../../src/contexts/ThemeContext";
import { useBlock } from "../../../src/contexts/BlockContext";
import { useNotifications } from "../../../src/contexts/NotificationsContext";
import { useI18n } from "../../../src/contexts/I18nContext";
import ModerationMenu from "../../../src/components/common/ModerationMenu";
import { MESSAGE_PAGE, sendMessage, subscribeToMessages } from "../../../src/services/chatService";
import { findBannedWords } from "../../../src/utils/contentFilter";
import BannedWordWarning from "../../../src/components/common/BannedWordWarning";
import { notify } from "../../../src/utils/dialog";
import { friendlyErrorBody } from "../../../src/utils/writeError";
import type { Theme } from "../../../src/theme/themes";
import type { ChatMessage } from "../../../src/types/chat";
import type { TranslationKey } from "../../../src/i18n/translations";
import { offerPushAfter } from "../../../src/components/push/offerPush";
import { setActivePushUrl } from "../../../src/services/pushService";
import { Ionicons } from "@expo/vector-icons";
import AttachedImages from "../../../src/components/attach/AttachedImages";
import { canAttachImages, pickAttachImages, uploadAttachImages, MAX_ATTACH } from "../../../src/services/imageAttachService";

function timeStr(ms: number): string {
  const d = new Date(ms);
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function isSameDay(a: number, b: number): boolean {
  const x = new Date(a);
  const y = new Date(b);
  return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate();
}

// 日付区切りの文言: 今日 / 昨日 / 11月2日（年が違えば 2025年11月2日）。韓国語は単位の間に空白を入れる。
function dateLabel(language: "ja" | "ko", ms: number, t: (key: TranslationKey) => string): string {
  const now = Date.now();
  if (isSameDay(ms, now)) return t("messages.today");
  if (isSameDay(ms, now - 86_400_000)) return t("messages.yesterday");
  const d = new Date(ms);
  const sep = language === "ko" ? " " : "";
  const md = `${d.getMonth() + 1}${t("time.monthSuffix")}${sep}${d.getDate()}${t("time.daySuffix")}`;
  return d.getFullYear() === new Date(now).getFullYear() ? md : `${d.getFullYear()}${t("time.yearSuffix")}${sep}${md}`;
}

export default function ChatRoomScreen() {
  const { chatId } = useLocalSearchParams<{ chatId: string }>();
  // チャットは全国スコープなので学校に依存しない（1.1）。
  const { user } = useAuth();
  const { theme } = useTheme();
  const { isBlocked } = useBlock();
  const { markChatAsRead } = useNotifications();
  const { t, language } = useI18n();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [modTarget, setModTarget] = useState<{ path: string; authorUid: string } | null>(null);
  const router = useRouter();
  const listRef = useRef<FlatList>(null);
  // この部屋を開いている間は、同じ部屋のプッシュ通知をアプリ内で出さない（RELEASE-PLAN N2）
  useFocusEffect(
    React.useCallback(() => {
      setActivePushUrl(`/(tabs)/messages/${chatId}`);
      return () => setActivePushUrl(null);
    }, [chatId])
  );
  // KeyboardAvoidingView は自分の位置を「親基準」でしか知らないので、画面上端からの距離
  // (=ヘッダー高。ステータスバー/ノッチ分の上 safe area を含む)を offset で渡す必要がある。
  // 以前は 90 固定で、ヘッダー高が違う機種で入力欄がキーボードに隠れていた。
  // 下側の safe area はタブバーが持つので、KAV の下端(=タブバー上端)との差分で自動的に合う。
  const headerHeight = useHeaderHeight();

  // キーボードが出たら最新メッセージまでスクロール（入力欄の直上が最新になるように）
  useEffect(() => {
    const sub = Keyboard.addListener("keyboardDidShow", () => {
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 50);
    });
    return () => sub.remove();
  }, []);

  // 購読するのは新しい順に msgLimit 件だけ（chatService.MESSAGE_PAGE）。「以前のメッセージを見る」で増やす
  const [msgLimit, setMsgLimit] = useState(MESSAGE_PAGE);
  const loadingOlder = useRef(false);
  useEffect(() => {
    if (!chatId) return;
    const unsub = subscribeToMessages(chatId, (msgs) => {
      setMessages(msgs);
      markChatAsRead(chatId); // 開いている間に届いた分も既読にする
      // 古い分を読み足したときは一番下へ飛ばさない（読んでいた位置から離れてしまう）
      if (loadingOlder.current) loadingOlder.current = false;
      else setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 50);
    }, msgLimit);
    return unsub;
  }, [chatId, msgLimit]);

  // 禁止語を含むメッセージは送れない（2026-11-02、App Store 指針 1.2 対応で掲示板と同じ扱いに統一）
  const [bannedWords, setBannedWords] = useState<string[]>([]);

  async function handleSend() {
    const trimmed = text.trim();
    if (!trimmed || !user) return;
    const hits = findBannedWords(trimmed);
    if (hits.length) { setBannedWords(hits); return; }
    setSending(true);
    setText("");
    try {
      await sendMessage(chatId, user.uid, trimmed);
      // 初めてのメッセージのあとに 1 回だけ「返事が来たら通知しましょうか？」（RELEASE-PLAN N2）
      offerPushAfter("message", user.uid, language, t);
    } catch (e) {
      // 失敗したら本文を入力欄に戻す（打ち直しさせない）。送信中に続きを打っていたらその前に戻す。
      setText((cur) => (cur.trim() ? `${trimmed}\n${cur}` : trimmed));
      notify(t("messages.sendFailed"), friendlyErrorBody(e, t));
    } finally {
      // 以前は失敗時に sending が true のまま残り、送信ボタンが二度と押せなかった
      setSending(false);
    }
  }

  // 写真を送る（選んだらすぐ送信。LINE と同じ）。登録アカウントだけ（storage.rules と同じ条件）
  async function handleSendPhoto() {
    if (!user || sending) return;
    if (user.isAnonymous) {
      notify(t("attach.guestTitle"), t("attach.guestBody"));
      router.push("/account");
      return;
    }
    let picked;
    try {
      const outcome = await pickAttachImages(MAX_ATTACH);
      picked = outcome.images;
      // 位置情報を消せない写真は送らない（縮小部品の無い 1.1.0 だけで起きる — imageAttachService）
      if (outcome.rejected > 0) {
        notify(t("attach.rejectedTitle"), t("attach.rejectedBody").replace("{n}", String(outcome.rejected)));
      }
    } catch {
      notify(t("attach.pickFailed"));
      return;
    }
    if (!picked.length) return;
    setSending(true);
    try {
      const paths = await uploadAttachImages(user.uid, picked);
      await sendMessage(chatId, user.uid, "", paths);
    } catch (e) {
      notify(t("attach.uploadFailed"), friendlyErrorBody(e, t));
    } finally {
      setSending(false);
    }
  }

  function renderMessage({ item, index }: { item: ChatMessage; index: number }) {
    const isMine = item.senderUid === user?.uid;
    // 日付が変わる位置に区切り（今日／昨日／11月2日）。以前は時刻だけで、何日前の会話か分からなかった。
    const prev = index > 0 ? messages[index - 1] : null;
    const dateSep =
      !prev || !isSameDay(prev.createdAt, item.createdAt) ? (
        <View style={styles.dateSep}>
          <Text style={styles.dateSepText}>{dateLabel(language, item.createdAt, t)}</Text>
        </View>
      ) : null;

    // ブロックした相手のメッセージは折りたたむ
    if (!isMine && isBlocked(item.senderUid)) {
      return (
        <>
          {dateSep}
          <View style={styles.msgRow}>
            <View style={[styles.bubble, styles.bubbleBlocked]}>
              <Text style={styles.blockedText}>{t("messages.blockedMessage")}</Text>
            </View>
          </View>
        </>
      );
    }

    return (
      <>
      {dateSep}
      <View style={[styles.msgRow, isMine && styles.msgRowMine]}>
        {!isMine && (
          // アバターをタップで通報・ブロックメニュー
          <TouchableOpacity
            style={styles.avatar}
            onPress={() =>
              setModTarget({
                path: `chats/${chatId}/messages/${item.id}`,
                authorUid: item.senderUid,
              })
            }
          >
            <Text style={styles.avatarText}>{t("messages.anonChar")}</Text>
          </TouchableOpacity>
        )}
        <View style={[styles.bubble, isMine && styles.bubbleMine]}>
          {item.images && item.images.length > 0 && <AttachedImages compact paths={item.images} ownerUid={item.senderUid} />}
          {!!item.text && <Text style={[styles.bubbleText, isMine && styles.bubbleTextMine]}>{item.text}</Text>}
          <Text style={[styles.timeText, isMine && styles.timeTextMine]}>{timeStr(item.createdAt)}</Text>
        </View>
      </View>
      </>
    );
  }

  return (
    // Android も "padding"。SDK 57 は edge-to-edge 固定で OS が画面をリサイズしないため、
    // 以前の behavior={undefined}（OS 任せ）だと入力欄がキーボードの下に残っていた。
    // OS がリサイズする端末でも、KAV が縮んだ枠で再計算して持ち上げ量 0 になるので二重にはならない。
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={headerHeight}>
      <FlatList
        ref={listRef}
        style={styles.list}
        data={messages}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        renderItem={renderMessage}
        ListHeaderComponent={
          messages.length >= msgLimit ? (
            <TouchableOpacity
              style={{ alignSelf: "center", paddingVertical: 10, paddingHorizontal: 16 }}
              onPress={() => { loadingOlder.current = true; setMsgLimit((n) => n + MESSAGE_PAGE); }}
            >
              <Text style={{ color: theme.primary, fontSize: 13 }}>{t("messages.loadOlder")}</Text>
            </TouchableOpacity>
          ) : null
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyText}>{t("messages.emptyRoom")}</Text>
          </View>
        }
      />
      <View style={styles.inputBar}>
        {canAttachImages && (
          <TouchableOpacity
            style={[styles.photoBtn, sending && styles.disabled]}
            onPress={handleSendPhoto}
            disabled={sending}
            accessibilityRole="button"
            accessibilityLabel={t("attach.add")}
          >
            <Ionicons name="image-outline" size={22} color={theme.textSecondary} />
          </TouchableOpacity>
        )}
        <TextInput
          style={styles.input}
          placeholder={t("messages.inputPlaceholder")}
          placeholderTextColor={theme.textSecondary}
          value={text}
          onChangeText={setText}
          multiline
          maxLength={500}
        />
        <TouchableOpacity
          style={[styles.sendBtn, (!text.trim() || sending) && styles.disabled]}
          onPress={handleSend}
          disabled={!text.trim() || sending}
        >
          <Text style={styles.sendIcon}>➤</Text>
        </TouchableOpacity>
      </View>

      {modTarget && (
        <ModerationMenu
          visible
          onClose={() => setModTarget(null)}
          targetType="message"
          targetPath={modTarget.path}
          targetAuthorUid={modTarget.authorUid}
        />
      )}
      <BannedWordWarning
        visible={bannedWords.length > 0}
        words={bannedWords}
        onEdit={() => setBannedWords([])}
      />
    </KeyboardAvoidingView>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    list: { flex: 1, backgroundColor: theme.background },
    listContent: { padding: 16, gap: 12 },
    empty: { flex: 1, alignItems: "center", paddingTop: 60 },
    emptyText: { color: theme.textSecondary, fontSize: 14 },
    msgRow: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
    msgRowMine: { flexDirection: "row-reverse" },
    avatar: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: theme.primary + "1A",
      justifyContent: "center",
      alignItems: "center",
    },
    avatarText: { fontSize: 13, color: theme.primary, fontWeight: "700" },
    bubble: {
      maxWidth: "72%",
      backgroundColor: theme.card,
      borderRadius: 16,
      borderBottomLeftRadius: 4,
      paddingHorizontal: 14,
      paddingVertical: 10,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.06,
      shadowRadius: 3,
      elevation: 1,
    },
    bubbleMine: {
      backgroundColor: theme.primary,
      borderBottomLeftRadius: 16,
      borderBottomRightRadius: 4,
    },
    bubbleBlocked: { backgroundColor: theme.background },
    blockedText: { fontSize: 13, color: theme.textSecondary, fontStyle: "italic" },
    bubbleText: { fontSize: 15, color: theme.textPrimary, lineHeight: 22 },
    bubbleTextMine: { color: "#fff" },
    timeText: { fontSize: 10, color: theme.textSecondary, marginTop: 4, textAlign: "right" },
    timeTextMine: { color: "rgba(255,255,255,0.6)" },
    dateSep: {
      alignSelf: "center",
      paddingHorizontal: 10,
      paddingVertical: 3,
      borderRadius: 999,
      backgroundColor: theme.border,
      marginBottom: 12,
    },
    dateSepText: { fontSize: 11, fontWeight: "600", color: theme.textSecondary },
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
      width: 42,
      height: 42,
      borderRadius: 21,
      backgroundColor: theme.primary,
      justifyContent: "center",
      alignItems: "center",
    },
    photoBtn: { width: 36, height: 42, justifyContent: "center", alignItems: "center" },
    disabled: { opacity: 0.4 },
    sendIcon: { color: "#fff", fontSize: 16 },
  });
}
