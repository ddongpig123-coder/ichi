import { useEffect, useMemo, useState } from "react";
import { View, Image, TouchableOpacity, Modal, Pressable, StyleSheet, useWindowDimensions, ActivityIndicator } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../../contexts/ThemeContext";
import type { Theme } from "../../theme/themes";
import { attachImageUrl, isAttachPathOf, MAX_ATTACH } from "../../services/imageAttachService";

// 投稿・メッセージに付いた写真（Storage のパス）を表示。タップで全画面。
// compact = メッセージの吹き出し用（小さめ・最大幅 220）
// ownerUid = 投稿者（送信者）の uid。その人のフォルダの写真だけを出す
//   — images はクライアントが書く値なので、他人の写真のパスを自分の投稿に入れて「転載」しても表示しない
export default function AttachedImages({ paths, ownerUid, compact = false }: { paths?: string[]; ownerUid: string | null | undefined; compact?: boolean }) {
  const { theme } = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { width } = useWindowDimensions();
  const [urls, setUrls] = useState<(string | null)[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const list = (Array.isArray(paths) ? paths : []).filter((p): p is string => isAttachPathOf(p, ownerUid)).slice(0, MAX_ATTACH);
  const key = list.join("|");

  useEffect(() => {
    let alive = true;
    setUrls(list.map(() => null));
    Promise.all(list.map((p) => attachImageUrl(p).catch(() => null))).then((u) => { if (alive) setUrls(u); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (list.length === 0) return null;
  const box = compact ? 104 : list.length === 1 ? Math.min(width - 32, 520) : Math.floor((Math.min(width - 32, 520) - 6) / 2);
  const h = compact ? 104 : list.length === 1 ? Math.round(box * 0.75) : box;

  return (
    <View style={[styles.grid, compact && { maxWidth: 220 }]}>
      {list.map((p, i) => (
        <TouchableOpacity key={p} activeOpacity={0.8} onPress={() => urls[i] && setOpen(urls[i])} style={{ width: box, height: h }}>
          {urls[i] ? (
            <Image source={{ uri: urls[i]! }} style={[styles.img, { width: box, height: h }]} resizeMode="cover" />
          ) : (
            <View style={[styles.img, styles.loading, { width: box, height: h }]}><ActivityIndicator color={theme.textSecondary} /></View>
          )}
        </TouchableOpacity>
      ))}
      <Modal visible={open !== null} transparent animationType="fade" onRequestClose={() => setOpen(null)}>
        <Pressable style={styles.full} onPress={() => setOpen(null)}>
          {open && <Image source={{ uri: open }} style={styles.fullImg} resizeMode="contain" />}
          <View style={styles.close}><Ionicons name="close" size={26} color="#fff" /></View>
        </Pressable>
      </Modal>
    </View>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    grid: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 },
    img: { borderRadius: 10, backgroundColor: theme.border },
    loading: { alignItems: "center", justifyContent: "center" },
    full: { flex: 1, backgroundColor: "#000000EE", alignItems: "center", justifyContent: "center" },
    fullImg: { width: "100%", height: "85%" },
    close: { position: "absolute", top: 54, right: 20 },
  });
}
