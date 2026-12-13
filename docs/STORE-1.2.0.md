# 1.2.0 제출 — 순서와 붙여 넣을 문구 (2026-12-13 준비)

> 목표: **12/22 까지 양쪽 심사 제출**(출국 12/24 전, 연말 심사 지연 대비).
> 성장 계획(12/13 승인) 「출국 전 업데이트 1번」 — 별점 요청 + Android R8 + (OTA 로 먼저 나가는) 초대 개선.

---

## 0. 1.2.0 에 들어가는 것

| 항목 | 새 빌드 필요? | 근거 |
|---|:--:|---|
| 스토어 별점 요청 (OS 기본 창, 조건부) | ✅ `expo-store-review` | `src/services/reviewPrompt.ts` |
| Android R8 (코드 최적화) | ✅ | #190 · [ANDROID-R8](ANDROID-R8.md) |
| 초대 문구 · 빈 친구 탭 초대 버튼 · 추가 후 시간표 바로 열기 | ❌ OTA 로 먼저 나감 | #192 |
| 앱을 연 날 기록 (이용 지표) | ❌ 12/12 OTA 로 나감 | #191 · [METRICS](METRICS.md) |

### 별점 요청이 뜨는 조건 (심사·가이드라인 대응)
- 시간표를 저장한 직후, 또는 초대 링크로 친구가 된 직후
- 그리고 앱을 쓴 날이 3일 이상 (일본 시간 날짜 기준, 기기 안에만 저장)
- 그리고 지난번 요청에서 120일 이상 (OS 자체 제한도 있음: iOS 1년 3회)
- **OS 기본 창만 쓴다.** 별점을 미리 묻거나, 별이 높은 사람만 스토어로 보내는 식(가이드라인 위반)은 하지 않는다.
- 옛 빌드(1.1.1 이하)에서는 부품이 없으므로 아무것도 안 한다 → OTA 로 같이 나가도 안전.
- 서버로 보내는 데이터 없음 → **개인정보 표기 변경 없음**(이 기능 때문에는).

---

## 1. 순서 (준희)

1. #192(초대 개선) 머지 → `npm run ota -- "1.1.1: 친구 초대 문구·초대 버튼"` (스토어 사용자에게 바로 감)
2. 이 PR 머지 → 맥에서 `git pull && npm install`
3. **시험 빌드**: `eas build --profile beta --platform android` (APK 아님, 내부 테스트 트랙) 또는 `--profile preview`(APK) → [ANDROID-R8](ANDROID-R8.md) 실기기 체크리스트
   - iOS 는 `eas build --profile beta --platform ios` → TestFlight
   - 별점 창 확인: 개발·TestFlight 빌드에서는 iOS 가 창을 띄우되 실제 제출은 안 됨(정상). 조건(3일)을 바로 확인하려면 [§4](#4-시험할-때) 참고
4. 문제 없으면 **심사용 빌드**: `eas build --profile release --platform all`
5. iOS `eas submit` + 아래 §A 입력 / Android AAB 수동 업로드 + §B 출시 노트 + Play 에 `mapping.txt` 업로드(ANDROID-R8)
6. 🔴 **개인정보 표기**: [STORE-PRIVACY-LABELS §6](STORE-PRIVACY-LABELS.md) — 12/12 「앱을 연 날」 기록 때문에 이번 제출 전에 양쪽 콘솔 설문 수정 필요 (Apple: Usage Data › Product Interaction / Google: App activity › App interactions, 둘 다 분석 목적)
7. 공개되면 [RELEASE-PLAN §4-2](RELEASE-PLAN-2026-12.md) 순서: 플랫폼별 `STORE_LATEST` → 1.1.1 마지막 OTA → `app.json` 1.2.0 · `eas.json` 덮어쓰기 제거

> 이 PR 에서 `eas.json` beta·release 에 `APP_VERSION_OVERRIDE=1.2.0`, `ota.mjs` BETA_VERSION 1.2.0 으로 올렸다. `app.json` 은 **1.1.1 그대로**(그래야 그 사이 OTA 가 1.1.1 사용자에게 간다).

---

## A. App Store Connect — 버전 1.2.0

### A-1. 이 버전의 새로운 기능

**日本語**
```
・友達の招待をもっとかんたんに：友達がいないときは「招待リンクを送る」ボタンから
・招待リンクで友達になると、その人の時間割（同じ授業・空きコマ）がすぐ開きます
・動作の安定性を改善
```

**한국어**
```
・친구 초대를 더 쉽게: 친구가 없을 때 「초대 링크 보내기」 버튼
・초대 링크로 친구가 되면 그 친구의 시간표(같은 수업·공강)가 바로 열려요
・안정성 개선
```

**English (U.S.)**
```
- Easier invites: a "Send invite link" button when you have no friends yet
- After joining from an invite link, your friend's timetable (shared classes, free periods) opens right away
- Stability improvements
```

### A-2. 키워드 — **바꾸지 않는다**
1.1.1 키워드(검색 노출 1,439 · 다운로드 19, 11/5~12/11 ASC)를 그대로 둔다. 어떤 단어로 들어왔는지(검색어별 수치)는 ASC 에서 보이지 않아 바꿀 근거가 없고, 키워드는 버전 심사 때만 바꿀 수 있어 잘못 바꾸면 2월까지 못 되돌린다.
- 대학 이름(明治 등)은 키워드에 넣지 않는다 — 다른 회사·기관 이름을 키워드에 쓰면 심사 거절 사유가 될 수 있다(App Review 2.3.7).

### A-3. 프로모션 텍스트 (심사 없이 언제든 바꿀 수 있음) — 2월 합격 발표·신입생 시즌용 안
지금 문구는 [STORE-LISTING](STORE-LISTING.md) 그대로 두고, **2/12 무렵** 아래로 바꾸는 것을 권한다.
```
新入生のみなさん、履修登録の前に。時間割を作って友達と見せ合えば、同じ授業と空きコマがすぐわかる。学部別の卒業要件チェック（参考）、2万件超の講義データ、留学生ラウンジも。登録なしのゲストですぐ始められます。
```
(약 110자 / 170자 이내)

### A-4. 앱 심사 정보 → 메모
추가할 것 없음 (별점 요청은 Apple 기본 `SKStoreReviewController` 만 사용).

### A-5. 버전 출시
**「이 버전을 수동으로 출시」** — 1.1.1 때와 같은 이유(RELEASE-PLAN §4-2 순서를 출시 당일 이어서 하기 위해). 단, 출국(12/24) 뒤에 승인되면 출시 버튼은 캐나다에서 눌러야 하므로, **12/22 제출이 늦어지면 「자동 출시」로 바꾸는 것을 권한다.**

---

## B. Google Play — 출시 노트
```
<ja-JP>
・友達の招待をもっとかんたんに：友達がいないときは「招待リンクを送る」ボタンから
・招待リンクで友達になると、その人の時間割（同じ授業・空きコマ）がすぐ開きます
・動作の安定性を改善
</ja-JP>
<ko-KR>
・친구 초대를 더 쉽게: 친구가 없을 때 「초대 링크 보내기」 버튼
・초대 링크로 친구가 되면 그 친구의 시간표(같은 수업·공강)가 바로 열려요
・안정성 개선
</ko-KR>
<en-US>
- Easier invites: a "Send invite link" button when you have no friends yet
- After joining from an invite link, your friend's timetable (shared classes, free periods) opens right away
- Stability improvements
</en-US>
```
데이터 보안: §1-6 (앱을 연 날 기록) 반영.

---

## 4. 시험할 때
- 별점 창은 조건(쓴 날 3일)이 있어 새로 깐 기기에선 바로 안 뜬다. 바로 보려면 개발용 빌드에서 AsyncStorage `ichi:reviewUseDays` 를 `{"count":3,"last":"2000-01-01"}` 로 두고 시간표 저장.
- iOS: TestFlight 에서는 창이 떠도 제출이 안 되는 게 정상. Android: 내부 테스트 트랙에서 설치한 앱이어야 창이 뜬다(APK 직접 설치는 안 뜰 수 있음 — 정상).
