// 앱의 서비스 코드(src/services/*.ts)를 **빌드 없이·Firebase 없이** Node 에서 그대로 불러오기 위한 로더.
//  ① Firebase · React Native · Expo 패키지 → fakes/ 의 가짜로 바꾼다(메모리 안에서만 동작, 네트워크 없음)
//  ② `../config/firebase` → 가짜 설정
//  ③ 확장자 없는 상대 경로 import → .ts / .tsx / index.ts 순서로 찾는다(Node 는 확장자를 요구하기 때문)
// TypeScript 는 Node 22 의 타입 지우기(strip types)로 읽는다. 새 패키지를 설치하지 않는다.
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const fake = (name) => pathToFileURL(path.join(here, "fakes", name)).href;

const FAKES = {
  "firebase/firestore": fake("firestore.mjs"),
  "firebase/functions": fake("misc.mjs"),
  "firebase/auth": fake("misc.mjs"),
  "firebase/storage": fake("misc.mjs"),
  "firebase/app": fake("misc.mjs"),
  "react-native": fake("misc.mjs"),
  "@react-native-async-storage/async-storage": fake("async-storage.mjs"),
};

export async function resolve(specifier, context, nextResolve) {
  if (FAKES[specifier]) return { url: FAKES[specifier], shortCircuit: true };
  if (/(^|\/)config\/firebase$/.test(specifier)) return { url: fake("config.mjs"), shortCircuit: true };
  if (specifier.startsWith(".") && context.parentURL?.startsWith("file:") && !path.extname(specifier)) {
    const base = path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier);
    for (const cand of [`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")]) {
      if (existsSync(cand)) return { url: pathToFileURL(cand).href, shortCircuit: true };
    }
  }
  return nextResolve(specifier, context);
}

// 저장소 package.json 에 "type" 이 없어 .ts 를 CommonJS 로 먼저 읽어 보려다 경고가 난다 → ES 모듈이라고 알려 준다.
export async function load(url, context, nextLoad) {
  if (url.endsWith(".ts")) return nextLoad(url, { ...context, format: "module-typescript" });
  return nextLoad(url, context);
}
