import { useMemo } from "react";
import { View, Text, TouchableOpacity, Image, StyleSheet, ScrollView } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useTheme } from "../../contexts/ThemeContext";
import { useI18n } from "../../contexts/I18nContext";
import { useAuth } from "../../contexts/AuthContext";
import type { Theme } from "../../theme/themes";
import { canAttachImages, pickAttachImages, MAX_ATTACH, type PendingImage } from "../../services/imageAttachService";
import { notify } from "../../utils/dialog";

// 投稿を書く画面の「写真」ボタン + 選んだ写真のサムネイル（× で外す）。
// 写真を付けられるのは登録アカウントだけ（匿名ゲストの画像投稿は悪用されやすい — storage.rules と同じ条件）
export default function AttachPicker({ images, onChange }: { images: PendingImage[]; onChange: (next: PendingImage[]) => void }) {
  const { theme } = useTheme();
  const { t } = useI18n();
  const { user } = useAuth();
  const router = useRouter();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  if (!canAttachImages) return null;

  const guest = !user || user.isAnonymous;
  const remaining = MAX_ATTACH - images.length;

  async function add() {
    if (guest) {
      notify(t("attach.guestTitle"), t("attach.guestBody"));
      router.push("/account");
      return;
    }
    try {
      const { images: picked, rejected } = await pickAttachImages(remaining);
      if (picked.length) onChange([...images, ...picked].slice(0, MAX_ATTACH));
      if (rejected > 0) notify(t("attach.rejectedTitle"), t("attach.rejectedBody").replace("{n}", String(rejected)));
    } catch {
      notify(t("attach.pickFailed"));
    }
  }

  return (
    <View style={styles.wrap}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} keyboardShouldPersistTaps="handled">
        {remaining > 0 && (
          <TouchableOpacity style={styles.addBox} onPress={add} accessibilityRole="button" accessibilityLabel={t("attach.add")}>
            <Ionicons name="image-outline" size={22} color={theme.textSecondary} />
            <Text style={styles.addText}>{`${images.length}/${MAX_ATTACH}`}</Text>
          </TouchableOpacity>
        )}
        {images.map((img, i) => (
          <View key={`${img.uri}-${i}`} style={styles.thumbWrap}>
            <Image source={{ uri: img.uri }} style={styles.thumb} />
            <TouchableOpacity
              style={styles.remove}
              onPress={() => onChange(images.filter((_, j) => j !== i))}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel={t("attach.remove")}
            >
              <Ionicons name="close" size={12} color="#fff" />
            </TouchableOpacity>
          </View>
        ))}
      </ScrollView>
      {guest && <Text style={styles.note}>{t("attach.guestNote")}</Text>}
    </View>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    wrap: { marginTop: 10 },
    row: { gap: 8, paddingVertical: 4 },
    addBox: {
      width: 68, height: 68, borderRadius: 10, borderWidth: 1, borderStyle: "dashed", borderColor: theme.border,
      alignItems: "center", justifyContent: "center", gap: 2, backgroundColor: theme.card,
    },
    addText: { fontSize: 10.5, color: theme.textSecondary },
    thumbWrap: { width: 68, height: 68 },
    thumb: { width: 68, height: 68, borderRadius: 10, backgroundColor: theme.border },
    remove: {
      position: "absolute", top: -5, right: -5, width: 20, height: 20, borderRadius: 10,
      backgroundColor: "#000000AA", alignItems: "center", justifyContent: "center",
    },
    note: { fontSize: 11, color: theme.textSecondary, marginTop: 4 },
  });
}
