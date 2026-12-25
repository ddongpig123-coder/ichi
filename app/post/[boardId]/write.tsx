import React, { useMemo, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Keyboard,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "../../../src/contexts/AuthContext";
import { useTheme } from "../../../src/contexts/ThemeContext";
import { useI18n } from "../../../src/contexts/I18nContext";
import { createPost } from "../../../src/services/boardService";
import { friendlyErrorBody, isPermissionDenied, writeErrorBody } from "../../../src/utils/writeError";
import { notify } from "../../../src/utils/dialog";
import { useConfirmDiscard } from "../../../src/hooks/useConfirmDiscard";
import { POST_BODY_MAX, POST_TITLE_MAX } from "../../../src/data/limits";
import { findBannedWords } from "../../../src/utils/contentFilter";
import BannedWordWarning from "../../../src/components/common/BannedWordWarning";
import type { Theme } from "../../../src/theme/themes";
import { BOARDS, boardLabel, isQaBoard, QA_TAGS, type BoardId } from "../../../src/types/board";
import { offerPushAfter } from "../../../src/components/push/offerPush";
import { notifyPostsChanged } from "../../../src/utils/postEvents";
import AttachPicker from "../../../src/components/attach/AttachPicker";
import { uploadAttachImages, type PendingImage } from "../../../src/services/imageAttachService";

export default function WriteScreen() {
  const insets = useSafeAreaInsets();
  const { boardId } = useLocalSearchParams<{ boardId: string }>();
  const { user, schoolDomain } = useAuth();
  const { theme } = useTheme();
  const { t, language } = useI18n();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const router = useRouter();

  const board = BOARDS.find((b) => b.id === boardId);
  const isQa = isQaBoard(boardId as string);
  // アンケート協力・ゼミは本文に書式を最初から入れる（空欄埋め式）。書式のままなら未入力扱い。
  const template = board?.bodyTemplate ?? "";
  const [title, setTitle] = useState("");
  const [body, setBody] = useState(template);
  const [tag, setTag] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // 添付写真（送信時にアップロード → パスを投稿に）
  const [images, setImages] = useState<PendingImage[]>([]);
  const [uploading, setUploading] = useState(false);
  // 禁止語が見つかったら投稿を止めて警告を出す（2026-11-02 から制限。言い換えてもらう）
  const [bannedWords, setBannedWords] = useState<string[]>([]);
  const bodyTouched = body.trim().length > 0 && body.trim() !== template.trim();
  const canSubmit = title.trim().length > 0 && bodyTouched;
  const leave = useConfirmDiscard(title.trim().length > 0 || bodyTouched || images.length > 0);

  async function handleSubmit() {
    if (!title.trim()) { notify(t("post.titleRequired")); return; }
    if (!body.trim())  { notify(t("post.bodyRequired")); return; }
    if (!user || !schoolDomain) { notify(t("post.loginRequired")); return; }

    const hits = findBannedWords(title, body);
    if (hits.length) { setBannedWords(hits); return; }
    await submitPost();
  }

  async function submitPost() {
    if (!user || !schoolDomain) return;
    setBannedWords([]);
    setSubmitting(true);
    try {
      let paths: string[] = [];
      if (images.length) {
        setUploading(true);
        try {
          paths = await uploadAttachImages(user.uid, images);
        } catch (e) {
          notify(t("attach.uploadFailed"));
          return;
        } finally {
          setUploading(false);
        }
      }
      await createPost(schoolDomain, boardId as BoardId, user.uid, title.trim(), body.trim(), isQa ? tag : null, paths);
      // 開いている一覧とホームの「最近の投稿」をすぐ読み直させる（戻っただけでは出ないことがあった）
      notifyPostsChanged();
      // キーボードを閉じてから戻る（Android: 入力中の画面を外すと戻るボタンが効かなくなる不具合の予防）
      Keyboard.dismiss();
      leave(() => router.back());
      // 初めての投稿のあとに 1 回だけ「コメントが付いたら通知しましょうか？」（RELEASE-PLAN N2）
      // 画面が戻りきってから出す — 戻る動きとダイアログが重なると Android で画面が真っ白になる
      // おそれがあるため（2026-12-24 太熙の報告。原因は未確定、予防として）
      const uid = user.uid;
      setTimeout(() => { offerPushAfter("post", uid, language, t); }, 800);
    } catch (e: any) {
      // 所属違い（ルールが弾いた）ときは理由を案内に、それ以外は分かる言葉に差し替える
      notify(t("post.submitFailed"), isPermissionDenied(e) ? writeErrorBody(e, t) : friendlyErrorBody(e, t));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 + insets.bottom }}>
        <Text style={styles.boardName}>{board ? boardLabel(board, language) : ""}</Text>
        <Text style={styles.anon}>{t("post.anonNotice")}</Text>

        {isQa ? (
          <View style={styles.tagWrap}>
            {QA_TAGS.map((tg) => {
              const on = tag === tg.id;
              return (
                <TouchableOpacity
                  key={tg.id}
                  style={[styles.tagChip, on && styles.tagChipOn]}
                  onPress={() => setTag(on ? null : tg.id)}
                >
                  <Text style={[styles.tagChipText, on && styles.tagChipTextOn]}>
                    {language === "ko" ? tg.ko : tg.ja}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : null}

        <TextInput
          style={styles.titleInput}
          placeholder={t("post.titlePlaceholder")}
          placeholderTextColor={theme.textSecondary}
          value={title}
          onChangeText={setTitle}
          maxLength={POST_TITLE_MAX}
        />
        <TextInput
          style={styles.bodyInput}
          placeholder={t("post.bodyPlaceholder")}
          placeholderTextColor={theme.textSecondary}
          value={body}
          onChangeText={setBody}
          maxLength={POST_BODY_MAX}
          multiline
          textAlignVertical="top"
        />
        {/* 上限に近づいたときだけ残りを出す（普段は画面を静かに保つ） */}
        {body.length >= POST_BODY_MAX * 0.8 && (
          <Text style={[styles.counter, body.length >= POST_BODY_MAX && styles.counterFull]}>
            {body.length} / {POST_BODY_MAX}
          </Text>
        )}

        <AttachPicker images={images} onChange={setImages} />

        <TouchableOpacity
          style={[styles.submitBtn, (submitting || !canSubmit) && styles.disabled]}
          onPress={handleSubmit}
          disabled={submitting || !canSubmit}
        >
          <Text style={styles.submitText}>{uploading ? t("attach.uploading") : submitting ? t("post.submitting") : t("post.submit")}</Text>
        </TouchableOpacity>
      </ScrollView>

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
    container: { flex: 1, backgroundColor: theme.card, padding: 16 },
    boardName: { fontSize: 13, color: theme.primary, fontWeight: "600", marginBottom: 2 },
    anon: { fontSize: 12, color: theme.textSecondary, marginBottom: 16 },
    tagWrap: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginBottom: 20 },
    tagChip: {
      paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999,
      backgroundColor: theme.background, borderWidth: 1, borderColor: theme.border,
    },
    tagChipOn: { backgroundColor: theme.primary, borderColor: theme.primary },
    tagChipText: { fontSize: 12.5, fontWeight: "700", color: theme.textSecondary },
    tagChipTextOn: { color: "#fff" },
    titleInput: {
      borderBottomWidth: 1,
      borderColor: theme.border,
      fontSize: 18,
      fontWeight: "600",
      paddingVertical: 12,
      marginBottom: 16,
      color: theme.textPrimary,
    },
    bodyInput: {
      fontSize: 15,
      color: theme.textPrimary,
      minHeight: 200,
      lineHeight: 24,
    },
    submitBtn: {
      marginTop: 32,
      backgroundColor: theme.primary,
      borderRadius: 8,
      paddingVertical: 14,
      alignItems: "center",
    },
    disabled: { opacity: 0.4 },
    counter: { fontSize: 12, color: theme.textSecondary, textAlign: "right", marginTop: 6 },
    counterFull: { color: theme.accent, fontWeight: "700" },
    submitText: { color: "#fff", fontSize: 16, fontWeight: "700" },
  });
}
