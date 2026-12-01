import { useMemo, useState } from "react";
import { View, Text, TouchableOpacity, Modal, Pressable, StyleSheet } from "react-native";
import { useTheme } from "../../contexts/ThemeContext";
import { useI18n } from "../../contexts/I18nContext";
import type { TranslationKey } from "../../i18n/translations";
import type { Theme } from "../../theme/themes";
import type { ScoreItemKey, TimetableScore } from "../../utils/timetableScore";

// ============================================================
// 時間割スコアのバッジ（I-1 / docs/TIMETABLE-MAKER-V2.md §7）。
// 「スコア 72」— タップすると減点の内訳を出す（点数の根拠が見えないと納得できない）。
// ホームの時間割と、時間割メーカーの結果カードで同じものを使う。称号は付けない。
// ============================================================

const ITEM_LABEL: Record<ScoreItemKey, TranslationKey> = {
  firstPeriod: "score.firstPeriod",
  saturday: "score.saturday",
  days: "score.days",
  gaps: "score.gaps",
  evening: "score.evening",
  longRun: "score.longRun",
  singleClassDay: "score.singleClassDay",
};

export default function ScoreBadge({ score, compact = false }: { score: TimetableScore; compact?: boolean }) {
  const { theme } = useTheme();
  const { t } = useI18n();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const [open, setOpen] = useState(false);

  return (
    <>
      <TouchableOpacity
        style={[styles.pill, compact && styles.pillCompact]}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${t("score.label")} ${score.score}`}
        activeOpacity={0.7}
        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
      >
        <Text style={styles.pillLabel}>{t("score.label")}</Text>
        <Text style={styles.pillValue}>{score.score}</Text>
      </TouchableOpacity>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.overlay} onPress={() => setOpen(false)}>
          <Pressable style={styles.box} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.title}>{t("score.title")}</Text>
            <Text style={styles.big}>{score.score}<Text style={styles.bigUnit}>{t("score.points")}</Text></Text>
            <Text style={styles.hint}>{t("score.hint")}</Text>

            <View style={styles.rows}>
              <View style={styles.row}>
                <Text style={styles.rowLabel}>{t("score.base")}</Text>
                <Text style={styles.rowPoints}>100</Text>
              </View>
              {score.items.length === 0 ? (
                <Text style={styles.none}>{t("score.noPenalty")}</Text>
              ) : (
                score.items.map((it) => (
                  <View key={it.key} style={styles.row}>
                    <Text style={styles.rowLabel}>{t(ITEM_LABEL[it.key]).replace("{n}", String(it.count))}</Text>
                    <Text style={[styles.rowPoints, styles.minus]}>{it.points}</Text>
                  </View>
                ))
              )}
            </View>

            <TouchableOpacity style={styles.close} onPress={() => setOpen(false)} accessibilityRole="button">
              <Text style={styles.closeText}>{t("common.close")}</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

function makeStyles(theme: Theme) {
  return StyleSheet.create({
    pill: {
      flexDirection: "row",
      alignItems: "baseline",
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 999,
      backgroundColor: theme.primary + "14",
      borderWidth: 1,
      borderColor: theme.primary + "40",
    },
    pillCompact: { paddingHorizontal: 8, paddingVertical: 3 },
    pillLabel: { fontSize: 10, fontWeight: "700", color: theme.primary },
    pillValue: { fontSize: 13, fontWeight: "800", color: theme.primary },

    overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "center", alignItems: "center" },
    box: { width: "84%", maxWidth: 340, backgroundColor: theme.card, borderRadius: 14, padding: 20 },
    title: { fontSize: 14, fontWeight: "700", color: theme.textSecondary, textAlign: "center" },
    big: { fontSize: 44, fontWeight: "800", color: theme.primary, textAlign: "center", marginTop: 2 },
    bigUnit: { fontSize: 16, fontWeight: "700" },
    hint: { fontSize: 12, color: theme.textSecondary, textAlign: "center", lineHeight: 18, marginTop: 2 },
    rows: { marginTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.border },
    row: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingVertical: 8,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.border,
    },
    rowLabel: { fontSize: 13, color: theme.textPrimary, flexShrink: 1, paddingRight: 8 },
    rowPoints: { fontSize: 13, fontWeight: "700", color: theme.textPrimary },
    minus: { color: theme.danger },
    none: { fontSize: 13, color: theme.success, textAlign: "center", paddingVertical: 12 },
    close: { marginTop: 14, height: 42, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: theme.background },
    closeText: { fontSize: 14, fontWeight: "600", color: theme.textPrimary },
  });
}
