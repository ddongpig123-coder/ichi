// Android: 「android.hardware.screen.portrait」を必須機能にしない（Play Console の警告対応, 2026-11-19 記録）。
// app.json の orientation: "portrait" から Play がこの機能を「必須」と推定し、横向き専用の一部端末（Chromebook・TV 等）で
// インストール不可になると警告していた。アプリは縦向き固定のまま、機能だけ required=false と明示する。
const { withAndroidManifest } = require("expo/config-plugins");

const NAME = "android.hardware.screen.portrait";

module.exports = function withPortraitFeatureOptional(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    const features = (manifest["uses-feature"] || []).filter((f) => f.$?.["android:name"] !== NAME);
    features.push({ $: { "android:name": NAME, "android:required": "false" } });
    manifest["uses-feature"] = features;
    return cfg;
  });
};
