// 단위 테스트용 로더 등록 — `npm test` 가 `node --import` 로 읽는다.
// 하는 일은 hooks.mjs 에 있다(확장자 없는 import 를 .ts 로 찾기 · Firebase/React Native 를 가짜로 바꾸기).
import { register } from "node:module";
register("./hooks.mjs", import.meta.url);
