# 大学の森 (코드명 ichi)

일본 대학생용 **시간표 · 졸업 학점 · 익명 게시판 · 쪽지** 앱. iOS · Android · 웹 한 벌의 코드(Expo SDK 57 + Firebase).

- 스토어 이름 `大学の森` / 번들 ID `jp.timetable.app` / Firebase 프로젝트 `ichi-6b8f7` (도쿄)
- 웹: https://ichi-6b8f7.web.app
- 운영자 1명(준희). 이 저장소는 **공개** — 키 · `.env` · 개인정보 · 받은 PDF 를 올리지 않는다.

## 처음 읽는 순서

| 순서 | 문서 | 내용 |
|---|---|---|
| 1 | [AGENTS.md](AGENTS.md) | 프로젝트 규칙 · 보안 제약 · 현재 상태 (Claude 세션은 여기부터) |
| 2 | [docs/HANDOFF.md](docs/HANDOFF.md) | 지금 진행 중인 일 · 기다리는 것 |
| 3 | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | 폴더 구조 · 데이터가 흐르는 길 · 어디에 돈이 드는가 |
| 4 | [docs/DECISIONS.md](docs/DECISIONS.md) | 이미 정한 것(다시 묻지 않는다) |

주제별: 보안 [SECURITY-1.1](docs/SECURITY-1.1.md) · 신고/차단 [MODERATION](docs/MODERATION.md) · 게시판 권한 [BOARD-ACCESS](docs/BOARD-ACCESS.md) ·
푸시 [PUSH-NOTIFICATIONS](docs/PUSH-NOTIFICATIONS.md) · 시간표 사진 읽기 [TIMETABLE-OCR](docs/TIMETABLE-OCR.md) · 지표 [METRICS](docs/METRICS.md) ·
강의 데이터 [DATA-MANUAL](docs/DATA-MANUAL.md) · 백업 [BACKUP](docs/BACKUP.md) · OTA [OTA-2026-11](docs/OTA-2026-11.md)

## 실행

```bash
npm install
# .env 는 저장소에 없다(커밋 금지). EXPO_PUBLIC_FIREBASE_* 6개 값은 준희 맥의 ~/ichi/.env 에 있다
npm run web            # 브라우저 미리보기 (포트 8090 은 .claude/launch.json 의 expo-web)
```

폰에서 보려면 `npm start` 후 Expo 개발 빌드로 QR 을 읽는다. 네이티브 부품(위젯 · 알림 · 사진 선택)은 Expo Go 가 아니라 개발 빌드가 필요하다.

## 검사 (커밋 전)

| 무엇 | 명령 | 언제 |
|---|---|---|
| 타입 검사 | `npx tsc --noEmit` | **항상** |
| 서비스 단위 테스트 | `npm test` | `src/services/` 를 고쳤을 때 |
| 서버 함수 테스트 | `cd functions && npm test` | `functions/` 를 고쳤을 때 |
| 보안 규칙 테스트 | `cd scripts/rules-test && npm test` | `firestore.rules` · `storage.rules` 를 고쳤을 때 (Java 21 필요) |

### 서비스 단위 테스트 (`scripts/unit-test/`)

`src/services/*.ts` 를 **Firebase 없이** Node 에서 그대로 돌린다. 새 패키지를 설치하지 않는다(Node 22 내장 기능만 사용).

- `fakes/firestore.mjs` 가 메모리 안의 가짜 DB 다. **읽기 횟수를 Firestore 요금과 같은 방식으로 센다.**
  그래서 「댓글 100개인 글을 열면 몇 번 읽는가」 같은 것을 숫자로 못박아 둘 수 있다(💰 표시 테스트).
- 🛡 표시 테스트는 「남이 넣은 이상한 값으로 화면이 멈추지 않는가」를 본다.
- 테스트 추가: 이 폴더에 `무엇.test.mjs` 를 만들면 `npm test` 가 알아서 돌린다.
- 보안 규칙은 여기서 보지 않는다(규칙은 에뮬레이터로 보는 `scripts/rules-test`).

## 배포 — 전부 준희가 맥에서 직접

| 무엇 | 명령 | 반영 대상 |
|---|---|---|
| 앱 화면·로직(JS) | `npm run ota -- "메시지"` | 지금 스토어 버전을 쓰는 사람 (다음 실행부터) |
| 보안 규칙 | `npm run deploy:rules` | 즉시, 모든 버전 |
| 서버 함수 | `npm run deploy:functions` | 즉시 |
| 웹 | `npm run deploy:web` | 즉시 |
| 스토어 새 버전 | `eas build` → `eas submit` | 심사 뒤 |

🔴 규칙을 조일 때는 **옛 스토어 버전에 내장된 코드가 새 규칙과 맞는지** 먼저 확인한다(새로 설치한 사람의 첫 실행은 내장 코드로 돈다 — [OTA-2026-11 §0](docs/OTA-2026-11.md)).

## 브랜치

`master` 최신화 → 작업 브랜치 → PR → 머지. `master` 에 직접 push 하지 않는다. 머지는 준희가 한다.
