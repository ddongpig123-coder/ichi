// react-native · firebase/functions 등 — 서비스 파일이 import 만 하고 테스트에서는 쓰지 않는 것들의 빈 껍데기.
export const Platform = { OS: "test", select: (o) => o.default ?? o.ios };
export const AppState = { addEventListener: () => ({ remove() {} }) };
export const calls = [];
export function getFunctions() { return {}; }
export function httpsCallable(_f, name) { return async (data) => { calls.push({ name, data }); return { data: { ok: true } }; }; }
export function initializeApp() { return {}; }
export function getApps() { return []; }
export function initializeAuth() { return {}; }
export function getStorage() { return {}; }
export function ref() { return {}; }
export const browserLocalPersistence = {};
export const browserPopupRedirectResolver = {};
