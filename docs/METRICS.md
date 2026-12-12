# 이용 지표 (DAU · 30일 잔존 · DAU/MAU · 유저 글 수)

> 2026-12-12 준희 승인(「측정 설정」). 앱 내 광고 도입 기준 4개(DAU 1,000 · 30일 잔존 20% · DAU/MAU 30% · 유저 글 하루 20개)를 재기 위한 것.

## 1. 방식 — 분석 SDK 를 넣지 않고 우리 Firebase 에 「연 날」만 남긴다
| | **채택: 자체 기록(Cloud Functions)** | 안 쓴 것: Firebase Analytics |
|---|---|---|
| 앱에 들어가는 것 | JS 코드뿐 → **OTA 로 지금 1.1.1 사용자에게 나간다** | 네이티브 SDK(`@react-native-firebase/analytics`) → 새 스토어 빌드·심사 필요(이 앱의 Firebase 는 JS SDK 라 그대로는 못 씀) |
| 남는 데이터 | 계정·날짜·기기 종류(ios/android/web)뿐 | 화면·기기 정보·앱 인스턴스 ID 등 넓게 |
| 스토어 개인정보 표기 | 「사용 데이터(제품 상호작용)·분석 목적」 1줄 추가 | 같은 항목 + 기기 ID 등 더 많이 |
| ATT(iOS 추적 허용 팝업) | 불필요 | 광고 ID 를 안 쓰면 불필요 |
| 숫자 보는 곳 | Firestore `metricsDaily` · `node scripts/metrics.mjs` | Firebase 콘솔 대시보드(그래프가 더 좋다) |

## 2. 흐름
1. 앱이 열리거나 앞으로 돌아올 때, **하루 1번** `markActive` 호출(`src/services/activityService.ts`)
2. 서버가 `userDays/{uid}__{날짜}` = `{ uid, day, platform, at }` 저장. 날짜는 서버 시계(일본 시간)
3. 매일 03:30 `dailyMetrics` 가 전날 숫자를 `metricsDaily/{날짜}` 에 저장(합계만, uid 없음)
4. `userDays`·`metricsDaily` 는 `firestore.rules` 에 없음 = 앱에서 읽기·쓰기 불가(Admin 전용). 규칙 배포 필요 없음
5. 계정 삭제 시 `cleanupOnUserDelete` 가 `userDays` 도 지움. 400일(13개월) 지난 기록은 `dailyMetrics` 가 지움

## 3. 지표 정의 (운영 계정 `operators` 는 전부 제외)
| 필드 | 뜻 |
|---|---|
| `dau` | 그날 앱을 연 계정 수 |
| `dauAvg7` | 최근 7일 DAU 평균 |
| `wau` / `mau` | 최근 7일 / 30일에 한 번이라도 연 계정 수 |
| `dauMauPct` | **`dauAvg7 ÷ mau`** (하루치 DAU 는 사람이 적을 때 출렁임이 커서 7일 평균을 쓴다) |
| `d30w` | **판단용 30일 잔존**: 30~36일 전(1주일치)에 만든 계정 중, 최근 7일에 한 번이라도 연 비율 |
| `d30` | 참고용(일반 정의): 정확히 30일 전에 만든 계정 중, 그날 연 비율. 사람이 적으면 0%·100% 로 튄다 |
| `userPosts` / `userComments` / `writers` | 그날 유저가 쓴 글(삭제 제외) / 댓글 / 쓴 사람 수. 자동 글(운영 계정)은 제외 |
| `newAccounts` | 그날 만들어진 계정(게스트 포함 = 사실상 신규 설치) |
| `platforms` | 그날 DAU 의 기기 종류 내역 |

## 4. 주의 — 숫자가 실제보다 적게 나오는 경우
- **OTA 를 못 받는 옛 앱(1.0.0·1.1.0)** 사용자는 기록되지 않는다(markActive 코드가 없다). 1.1.1 이상 + 웹만 잡힌다
- 시작일 이전 기록은 없다. `mau`·`d30w` 는 시작 후 30일(1월 중순)이 지나야 제 값이 된다
- 비교용 근사치: `node scripts/user-stats.mjs`(Auth 마지막 토큰 갱신 기준)

## 5. 켜는 순서 (준희)
1. PR 머지 → `npm run deploy:functions` (새 함수 `markActive`·`dailyMetrics`. Cloud Scheduler 사용 — Blaze 요금제 필요, 작업 3개까지 무료)
2. 그다음 `npm run ota` (순서가 반대여도 앱은 안 깨진다. 함수가 없으면 조용히 실패하고 다음 날 다시 시도)
3. **개인정보 처리방침 공개본 갱신**: `npm run deploy:web` + gh-pages 의 `privacy.html` 복사(docs/legal/README.md)
4. **스토어 개인정보 표기 갱신**(STORE-PRIVACY-LABELS §6) — 다음 스토어 제출 전까지
5. 다음 날 아침 Firestore `metricsDaily` 에 첫 문서가 생겼는지 확인

## 6. 비용
- `markActive`: 1인 하루 1회 호출 + 쓰기 1건. 월 200만 호출 무료 범위 안
- `dailyMetrics`: 하루 1회. 읽기 = userDays 30일치 + 글·댓글 전체(지금 약 1,500건). 하루 무료 읽기 5만 건 안
- 글·댓글이 2만 건을 넘으면 날짜로 좁혀 읽도록 바꿀 것(functions/index.js 주석)
