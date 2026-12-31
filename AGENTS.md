# Expo HAS CHANGED

Read the exact versioned docs at https://docs.expo.dev/versions/v57.0.0/ before writing any code.
(이 프로젝트는 **Expo SDK 57**입니다. v56 문서를 보면 안 됩니다.)

# ichi 프로젝트 규칙 (모든 세션 공통)

일본 대학 커뮤니티 앱. 전략·일정은 [docs/ROADMAP.md](docs/ROADMAP.md),
신고/차단·법적 대응은 [docs/MODERATION.md](docs/MODERATION.md) 참조. 재론 금지 결정사항은 ROADMAP §5.

## 언어
- 대화·커밋 메시지: 한국어 / **앱 UI 문자열: 일본어만** (i18n 도입 전까지)
- 코드 주석: 일본어 또는 한국어 (기존 파일의 스타일 유지)

## 아키텍처
- Expo Router 파일 기반 라우팅: `app/(tabs)/` = 탭 화면, `app/` 직하 = 스택 화면
- 데이터 접근은 반드시 `src/services/*.ts` 경유 (화면에서 Firestore 직접 호출 금지)
- Firestore 경로: 학교 스코프는 `schools/{schoolDomain}/...`, 전국 스코프는 `lounges/...`
- 타입은 `src/types/`에 정의하고 `firestore.rules`의 검증 조건과 1:1 일치시킬 것
- 신규 컬렉션 추가 시 **규칙(firestore.rules) 먼저, 코드 나중** — 규칙에 없는 컬렉션 접근은 전부 거부됨
- **크롤러/적재 스크립트 출력은 반드시 `src/types/course.ts`의 `Course` 타입을 따를 것** — 앱 강의 검색 UX가 이 형식을 기준으로 동작함. 임의 필드 구조 금지. 공식 크롤 데이터는 `addedBy: "official"`, `verified: true`, Firestore 경로 `schools/{schoolDomain}/departments/{deptId}/courses/{courseId}`
- 크롤러 등 로컬 스크립트는 `scripts/` 폴더에 둘 것 (앱 번들에 포함 안 됨)

## 불변 제약 (보안)
- `.env`는 절대 커밋 금지 (Firebase 키, Microsoft 클라이언트 ID)
- 비밀번호는 Firebase Auth에 직접 전달만. 앱 코드에서 저장·로깅 금지
- `verificationLevel`은 클라이언트에서 생성 시 0 고정, 수정 금지 (규칙 강제)
- 투고의 `authorUid`는 법적 대응용 — 익명화하거나 제거하지 말 것
- 삭제는 hard delete 대신 `deleted: true` 플래그 (Phase 1부터)
- **Firebase Admin SDK 서비스 계정 JSON 키는 절대 커밋 금지** (유출 시 DB 전체 권한 탈취). `.gitignore`에 `serviceAccount*.json`, `scripts/keys/` 등록됨. 키는 로컬에만 두고 경로를 env로 주입

## 작업 절차
- 커밋 전 `npx tsc --noEmit` 통과 필수
- 🔴 **새 네이티브 모듈(expo-image-picker·expo-notifications·위젯 등)은 맨 위에서 import 금지** — master 는 OTA 로 옛 스토어 앱(1.0.0)에도 가는데, 그 앱엔 부품이 없어 켜자마자 멈춘다.
  `requireOptionalNativeModule` 로 확인 → 없으면 입구를 숨기고, 있을 때만 함수 안에서 `require`. 본보기 `src/services/timetableOcrService.ts` ([OTA-2026-11 §0](docs/OTA-2026-11.md))
- UI 변경 시 미리보기(launch.json의 `expo-web`, 포트 8090)로 확인
- 기능 단위로 커밋
- 🔴 **브랜치 규칙 (2026-10-20 변경)**: `master` 최신화 → **작업 브랜치** → **PR** → 머지 → 브랜치 삭제
  - `master`에 직접 push 금지. 예전의 "태희=taehui / 준희=junhee 브랜치" 규칙은 **폐기**됨
  - `junhee` 브랜치는 삭제됨(`archive/junhee-2026-08-17` 태그에 보존). master보다 96커밋 뒤처진 채
    방치돼 양쪽에서 같은 기능을 중복 구현하는 사고가 났기 때문
  - 작업 시작 전 `git log --oneline HEAD..origin/master`로 master 선행분 확인
  - 새 기능 만들기 전 `git grep`으로 master에 같은 기능이 이미 있는지 확인(기능명·파일명·i18n 키)
  - PR 머지와 브랜치·stash 삭제는 **준희가 직접** 한다(Claude 권한으로 막혀 있음)
- 규칙 배포: `npx firebase-tools deploy --only firestore:rules` (프로젝트 ichi-6b8f7)

## 병렬 작업 축 (충돌 방지)
> 🔴 **2026-12-05: 태희 은퇴 → 모든 축·데이터·규칙·`src/types/` 변경을 준희가 맡는다.** 아래 「태희 축」「태희 창구」는 이력으로만 남긴다.
> 문서 곳곳의 「태희에게 요청」「태희 담당」은 이제 「준희(Claude)가 직접」으로 읽을 것.
- 태희 축: 인증/시간표/친구/i18n·온보딩 — `authService`, `timetableService`, `friendRequestService`, 관련 화면
- 준희 축: 게시판/쪽지/라운지/신고·차단/테마 — `boardService`, `loungeService`, `chatService`, 관련 화면
- `firestore.rules`·`src/types/` 변경과 규칙 배포는 태희 창구로 일원화
- **크롤러(scripts/) 작업 시**: 적재 데이터는 반드시 `src/types/course.ts`의 `Course` 타입을 따를 것.
  서비스 계정 키는 절대 커밋 금지 (.gitignore에 패턴 등록됨)

## 🧭 현재 상태 (2026-11-07) — **1.1 스프린트. 새 세션은 이 블록부터 읽을 것**

### 🔴 새 세션이 읽는 순서 (이 순서를 지키면 같은 걸 두 번 묻지 않는다)
1. **이 블록** → 2. **[docs/DECISIONS.md](docs/DECISIONS.md)** (결정 로그. 정해진 것/안 정해진 것이 한눈에)
→ 3. **[docs/ROADMAP-1.1.md](docs/ROADMAP-1.1.md) §5 세션표**에서 자기 세션(S번호) 찾기
→ 4. 그 세션의 **입력 문서**만 읽기

### 지금 상황
- 🎉 **1.2.0 공개 + 마무리(2026-12-31)** — iOS 12/23(빌드 14, 자동 출시) · Android 버전 코드 8(12/26 심사 제출, R8 끔). [RELEASE-PLAN §4-2](docs/RELEASE-PLAN-2026-12.md) 순서로 `STORE_LATEST` 1.2.0 → 1.1.1 마지막 OTA → `app.json` 1.2.0. 🔴 **이제 `npm run ota` 는 1.2.0 사용자에게만 간다** — 1.1.1 이하 앱은 더 이상 OTA 를 안 받는다. `eas.json` 의 beta·release 덮어쓰기는 뺐다(다음 버전 시험판 때 다시 넣는다 — `app.config.js` 머리말)
- 🔴 **2026-12-07 세션 인계** — 진행 중인 일(法政 cis·riko 보류분 · 東洋 1단계 · #186 OTA)과 일하는 방식은 **[docs/HANDOFF.md](docs/HANDOFF.md)** 에 있다. 새 세션은 이 블록 다음에 그것부터 읽을 것
- **2026-12-01 전체 점검** — 보안 구멍 7건(#165: 규칙·저장소 규칙·서버 함수·앱) · 버그 11건(#166) · 시간표 자동 편성 v2 + 시간표 점수(#167, S9). 준희 할 일·순서는 [MY-TASKS 맨 위 블록](docs/MY-TASKS.md), 보안 상세는 [SECURITY-1.1 §9](docs/SECURITY-1.1.md). 입구 이름이 「メーカー」 → **「自動で組む」** 로 바뀌었다(화면 파일은 그대로 `app/timetable-wizard.tsx`). 가입자 숫자는 `node scripts/user-stats.mjs`(합계만). **→ 12/02 규칙·함수·OTA 반영 끝 → 12/03 「自動で組む」 폰 확인 · #164 OTA · 🎉 1.1.1 양쪽 심사 제출**(iOS 수동 출시 · Android 버전 코드 6 자동 공개). → **🎉 12/04 iOS 승인·수동 출시 · 12/05 Android 공개 → `STORE_LATEST` 1.1.1(#172 iOS·#173 Android) → 1.1.0 마지막 OTA → `app.json` 1.1.1**([RELEASE-PLAN §4-2](docs/RELEASE-PLAN-2026-12.md))
- **2026-11-20 I-8(온라인·집중강의 = 「その他」 칸) 구현** — `ClassSession`·`Course` 의 `day/period` 가 **nullable** 이 됐다. 새 코드는 `placedSessions()`/`isPlaced()` 로 표에 놓이는 수업만 다룰 것. 규칙 변경 없음, OTA 트랙 — [DECISIONS 2026-11-20](docs/DECISIONS.md)
- 🎉🎉 **2026-11-20 iOS·Android 1.1.0 스토어 공개**(11/19 제출 → iOS 빌드 11 / Android 버전 코드 4). [RELEASE-PLAN §4-2](docs/RELEASE-PLAN-2026-12.md) 진행: ① `STORE_LATEST` 1.1.0 + 1.0.0 마지막 OTA → ② `app.json` 1.1.0(이후 OTA 는 1.1.0 사용자에게). ✅ ①·② 끝 — 1.0.0 마지막 OTA 11/20 23:50 JST · #147 머지 · **1.1.0 사용자 첫 OTA 11/21 14:25 JST**(EAS 매니페스트로 확인). 🔴 ~~이제 `npm run ota` 는 1.1.0 사용자에게만 간다~~ → ~~2026-12-05 1.1.1 공개 → `app.json` 1.1.1. 이제 `npm run ota` 는 1.1.1 사용자에게만 간다~~ → **2026-12-31 1.2.0 마무리 → `app.json` 1.2.0. 이제 `npm run ota` 는 1.2.0 사용자에게만 간다** — 1.0.0·1.1.0·1.1.1 앱은 더 이상 OTA 를 안 받는다(각각 마지막 OTA = 「新しいバージョンのお知らせ」)
- **🔴 데드라인(2026-11-17 앞당김): 스토어 업데이트 1번 = 「1.1.0」. 11/21 네이티브 동결 → 11/24 iOS 심사 제출 → 11/30 승인 목표**(안드로이드는 Play 1.0.0 정식 공개 직후). 못 지키면 12/12 제출·12/19 승인이 예비, 진짜 기한은 준희 12월 말 캐나다 출국 전. 계획표 [docs/RELEASE-PLAN-2026-12.md §3-0](docs/RELEASE-PLAN-2026-12.md) · 준희 날짜별 체크리스트 [docs/MY-TASKS.md](docs/MY-TASKS.md) (ROADMAP-1.1 §7 의 「12/15 OTA · 1월 말 1.2」는 대체됨). JS 만 바뀌는 것은 그 사이에도 OTA 로 계속 낸다
- **iOS**: 10/31 리젝(1.2 익명 UGC) → 11/02 빌드 5 재제출 → **🎉 11/06 승인·App Store 배포 완료**(`apps.apple.com/jp/app/id6825671804`) → **🚀 11/06 첫 OTA(1.0.1) 배포 완료**(S4 게시판 홈·초대 링크·댓글 수·스크랩 포함). 직후 운영은 [OTA-2026-11 §5](docs/OTA-2026-11.md) /
  **Android**: 11/11 프로덕션 액세스 승인 → 11/14 프로덕션 「3 (1.0.0)」 제출 → **🎉 11/17 정식 공개 확인**(스토어 페이지 비로그인 공개) → #132 `PLAY_STORE_PUBLIC = true`(웹 재배포로 반영)
- 규칙 배포 현황: **2026-12-02 배포**(#165 보안 7건 + #91 구 쪽지 경로 닫기. Firestore·Storage 둘 다 — 서버에 걸린 원문이 master `2d2927d` 와 같음을 Claude 가 확인. 같은 날 함수 7개·OTA 도) · **2026-11-06 배포**(11/02분 + 댓글 `lastCommentId` 加算 허용 + `users/{uid}/scraps`) · **11-09 배포**(#92 공개 프로필). **#50 은 11-10 에 「댓글 단계2」만 빼냈다**(→ #99) — 나머지(친구·초대 토큰·좋아요)는 **✅ 서버에 배포돼 있다**(11/21 Claude 가 임시 게스트 계정으로 「나와 나」 친구 관계 만들기 → 403 거부 = #50 규칙. 배포 날짜 기록은 없음) — [MY-TASKS 🔁](docs/MY-TASKS.md)
- ✅ **S2(학교 분기)·S3(게시판 권한) 완료** — 11/08 기한이었던 「최대 리스크」는 해소됐다. S2 = #40(`3ad003a`), S3 = #39(`e541ea2`),
  규칙은 11/02 배포분에 포함. **S7·S8·S9·S10 의 선행이 전부 풀렸다**(ROADMAP-1.1 §5)
- 🔴 **지금의 최대 리스크는 심사 자체다**(사진의 AI 전송·알림 권한에 대한 질문 → 심사 노트로 선제 설명). ~~위젯~~ 11/17 실기기 확인·판단 완료(넣는다, #133~#136) · ~~안드로이드 1.0.0 심사~~ 11/17 공개.
  S7~S10·「その他」 칸은 제출과 무관한 OTA 트랙(RELEASE-PLAN §2)이라 1.1.0 공개 뒤에 낸다. N6 R8 은 이번 빌드에서 뺐다
- **보안 강화(출시 직후)**: [SECURITY-1.1](docs/SECURITY-1.1.md) 이 태희 지시서. §2-1·2-3·2-4·2-5 는 11/07 완료(PR #85·#86).
  **§8(11/08, PR #92)** = 규칙 바깥 점검에서 나온 3건 — `usersPublic` **전 회원 명단 조회**가 열려 있던 것·
  공개 미러 **필드 무검증**(성적 유출 경로·추적 픽셀 photoURL)·**웹 보안 헤더 전무**. #50·#91 과 순서 의존 없음.
  🔴 반영은 **규칙 배포 + `npm run deploy:web` 둘 다** 필요(헤더는 웹 배포로만 나간다).
  **§8-3 초대 링크 재발급 UI 완료**(11/09, PR #97 — 규칙 변경 없음, 실효는 #50 배포 후).
  남은 건 **§1-3·1-4 콘솔 설정**(사람 손) · **§2-2 쓰기 폭주 10초 제한** · **§3-1 App Check(1.2)**

### 1.1 문서 지도
| 문서 | 내용 |
|---|---|
| [docs/DECISIONS.md](docs/DECISIONS.md) | **결정 로그 — 제일 먼저 읽을 것** |
| [docs/ROADMAP-1.1.md](docs/ROADMAP-1.1.md) | 전체 그림 · 세션표 S1~S13 · 역산 일정 |
| [docs/QA-FEEDBACK.md](docs/QA-FEEDBACK.md) | 실기기 피드백 트래커 (준희가 계속 추가) |
| [docs/BOARD-ACCESS.md](docs/BOARD-ACCESS.md) | 게시판·숲 구조와 권한 · 게시판 라인업 · 익명 체크박스 |
| [docs/CONTENT-OPS.md](docs/CONTENT-OPS.md) | AI 시딩 · 문체 규칙 · 소재 40개 · 강의평 전략 |
| [docs/MARKETING.md](docs/MARKETING.md) | 카드뉴스·SNS 외부 유입 |

### ✅ 「구조 문제 3개」는 다 풀렸다 (S2·S3, 2026-11-05까지)
1. ~~`src/data/departments.ts` 메이지 하드코딩~~ → `DEPARTMENTS_BY_SCHOOL`(학교별) + `hasDepartmentData` 로 데이터 없는 학교는 UI 자체를 숨김
2. ~~학교 게시판에 소속 검증 없음~~ → `firestore.rules` `belongsToSchool()`. **읽기는 개방, 쓰기만 학교 일치**(BOARD-ACCESS §3-3)
3. ~~채팅이 학교 스코프~~ → `chats/` 최상위로 이전. 구 경로 `schools/{sd}/chats` 는 **#91 로 닫았다**(12/01 조건 충족 — 마지막 쓰기 10/31·「옮긴 방 0」. 규칙 블록 삭제, 문서는 남김)
   → 🔴 구 경로에 chats 규칙을 되살리지 말 것(타교 유저에게 보낸 쪽지가 영영 안 간다). 12/02 배포로 실효(SECURITY-1.1 §1-2)

### 🔴 그래서 지금 (옛 태희 몫으로) 남은 것 (이 순서) — 12/05 부터 준희 담당
1. **#50 머지 → 규칙 배포(준희 `npm run deploy:rules`)** — 친구 수락 없는 관계 차단 + 초대 토큰 경로 + 좋아요 1인1회 + 하한 0 + tag 상한.
   빌드5(`6ba8c4b`) 내장 코드와 전부 호환 확인(11-10). **댓글 단계2 는 #99 로 분리** — 🔴 그건 **1.2 스토어 빌드 이후**
   (빌드5가 `lastCommentId` 를 안 보낸다. OTA 로는 못 푼다 — 새로 설치한 사람의 첫 실행은 내장 코드. OTA-2026-11 §0)
2. **카운터 재계산**(#84 `recount-counters.mjs`) 실행 → 어긋남 0 확인 → 그 뒤에 `likeCount >= 0` 하한을 규칙에 추가(SECURITY-1.1 §7)
3. **백업 1회 실행**(#86 `backup-firestore.mjs`) — 키가 있는 준희 PC에서. 절차 [docs/BACKUP.md](docs/BACKUP.md)
4. **I-8 타입**(집중강의·메디아 `day/period` nullable, S9) · **S10 上智·他校 데이터**

### 데이터 현황
明治 10학부 중 **8학부 완성**(理工·情コミ는 便覧 비공개) / 早稲田 商 · 法政 経営 · 上智 経済 각 1건.
**졸업요건은 아직 meiji.ac.jp 전용.** 강의 검색은 明治 + **早稲田 商学部(12/05 적재 1,336건 = 칸 있는 1,324 + 「その他」 12)** + **法政 13학부 + 공통 2(ILAC·小金井 교양)(12/05 적재 약 11,370건. 情報科学·理工은 曜日・時限 확인 중이라 보류)**. 비공개 便覧 입수 경로는 [COLLAB §10](docs/COLLAB-DATA-TAEHUI.md).

---

## 🚀 현재 상태 (2026-10-22) — 출시 스프린트. 이하는 이력

**목표: 2026-10-25에 iOS 심사 제출.** (원래 2027-01-15였으나 앞당김)
안드로이드는 Play 폐쇄 테스트 12명×14일 요건 때문에 **11월 중순** 제출.

- **스토어 표시명 = `大学の森`** (내부 코드명 `ichi`, 번들ID `jp.timetable.app`은 그대로)
  - App Store 이름: `大学の森 - 大学生の時間割・卒業単位`
  - 부제: `卒業単位を自動計算・友達と時間割共有`
- **1.0에서 외부 로그인(Microsoft/Google/X/LINE)은 웹·네이티브 모두 숨김** — 심사지침 2.1(미완성 기능)과
  4.8(제3자 로그인 시 동등한 프라이버시 로그인 병설) 때문. 구현은 남아 있음. 이메일 로그인만 노출
- EAS 설정 완료: `projectId`, OTA `updates.url`, 환경변수 7개, `appleTeamId`, `ascAppId`(6825671804)
- 졸업 마술사 메이지 10학부 완료. 理工·情コミ만 배당표 미연동(便覧이 학내 포털 비공개)
- 📘 **데이터 작업(便覧·졸업요건·배당표·시라버스 크롤·연간 갱신)은 [docs/DATA-MANUAL.md](docs/DATA-MANUAL.md) 절차대로만.**
  현황 [docs/data/MASTERS-INDEX.md](docs/data/MASTERS-INDEX.md) · 분담 [docs/COLLAB-DATA-TAEHUI.md](docs/COLLAB-DATA-TAEHUI.md) · 도구 `scripts/binran/`
- ~~네이티브 푸시 알림은 구현돼 있지 않음~~ → **11/14 구현(1.1.0 빌드에 들어감)** — [docs/PUSH-NOTIFICATIONS.md](docs/PUSH-NOTIFICATIONS.md)
- 학점 기록은 단말 로컬(AsyncStorage) 전용 — 설계상 의도(CREDIT-TRACKING §6-2, 서버에 평문 저장 금지).
  기기 변경 시 소실 경고는 이미 화면에 표시됨. JSON 백업 내보내기/가져오기 추가됨

**🛑 정지선 (Claude 단독 금지, 준희가 직접):** `npm run deploy:web` / `firebase deploy` /
`eas submit` / 심사 제출(Submit for Review) / 결제·약관 동의·2FA·소셜 콘솔 설정.
`eas build`는 Claude 허용이지만 **첫 iOS 빌드는 Apple 2FA 때문에 준희가 직접** 돌려야 한다.

---

## 현재 상태 요약 (2026-08-24 기준) — 이하는 이력

**진행도: 11월 Phase 2 전 주차 완료.** 다음 관문은 12월 스토어 준비(TestFlight/EAS·자산).
상세·완료 이력은 [docs/ROADMAP.md](docs/ROADMAP.md). 목업은 전부 제거됨(실데이터화 완료).

> **🆕 2026-08-24 세션 변경분 (다음 세션은 이것부터 반영)**
> - **선배 시간표 폐기 + 강의평 집중** 확정(ROADMAP §5). `app/senior-timetables.tsx`·홈 버튼·
>   `listDepartmentTimetables`/`SeniorTimetable`/`gradeFromAdmissionYear` 삭제. **시간표 공개범위=`private`/`friends` 2택**
>   (`department`/`public` 삭제). 친구 겹침 표시는 존치. 관련 죽은 i18n 키 정리됨.
> - **소셜 로그인(구글/X/라인) 코드 추가** — `authService.linkAnonymousWithSocial`/`signInWithSocial`(웹 전용 popup,
>   Microsoft와 동일). **각 프로바이더 Firebase 콘솔 설정 필요**(미설정 시 `auth/operation-not-allowed`) →
>   [docs/SOCIAL-LOGIN-SETUP.md](docs/SOCIAL-LOGIN-SETUP.md). 라인은 OIDC(`oidc.line`).
> - **학교 목록 10개교로 확장**(`src/data/schools.ts`, 한국인 유학생 많은 순 근사). 와세다·게이오는 `.ac.jp` 미사용이라
>   `authService.isUniversityEmail` 예외 도메인 등록.
> - **거래게시판 → 「教科書ゆずり」(교과서 물려받기)** 라벨 확정(boardId `trade` 유지).
> - **약관·방침 자리표시자 전부 확정**: 운영자=Lee Junhee / 관할=東京地方裁判所 / 문의=ddongpig123@gmail.com /
>   최종갱신일=2026年8月24日. `app/terms.tsx`·`app/privacy.tsx`·`docs/legal/*.md`. 스토어 제출용 웹페이지는 Artifact로 발행됨.
> - **verificationLevel 게이팅은 1.0에서 열어둠**(§5 정책, 성장기에 조임) — 코드 변경 없음.
> - **미착수(외부/결정 대기)**: 소셜로그인 콘솔 설정(사용자), 친구 초대 링크(유니버설링크+호스팅→12월 EAS),
>   아이콘 이모지 깨짐(실기기 스크린샷 필요).

> **📌 준희 복귀 인계 (2026-07-27) — 준희 세션은 이 블록부터 읽을 것**
> 준희 휴가 동안 태희 축만 진행(Phase 2 1·2주차 = 공개범위 UI·선배 시간표). 준희 축은 안 건드림.
> **복귀 후 태희와 조율할 것 (우선순위 순):**
> 1. **schoolDomain "global" 부채 — 태희 축(AuthContext) 완료(2026-07-27), 준희 잔여만 남음.**
>    `AuthContext`가 이제 실제 `users.schoolDomain`을 제공: **`schoolDomain: string | null`**(null=「기타」미선택)
>    **+ `schoolReady: boolean`**(프로필 로드 완료) **+ `refreshSchoolDomain()`**(온보딩 저장 후 호출, 이미 연결됨).
>    게시판 화면들은 전부 `if (!schoolDomain) return` 가드가 있어 **null이어도 안 깨짐**(tsc·런타임 확인). 메이지
>    유저는 `schools/meiji.ac.jp/...` 실교 스코프로 동작(기존 global 테스트 데이터는 폐기). **규칙 변경 없음**
>    (경로 와일드카드 그대로). **결정된 정책**: 기타(schoolDomain=null) 유저는 학교 게시판 대신 **유학생 라운지**로.
>    → **준희 잔여**: schoolReady까지 로딩 후, `null`이면 학교 게시판 자리에 "학교 선택" 유도 UI(라운지는 사용 가능)
>    표시. 지금은 가드로 빈 화면만 나옴(크래시 없음). **이걸로 학점관리(Phase 3)도 언락**(CREDIT-TRACKING §6-4).
> 2. **Phase 1b 잔여 (준희 축)** — MODERATION §6: posts/comments 하드삭제(`allow delete`) 규칙 제거,
>    금칙어 리스트 확충, 쪽지(messages) 삭제·금칙어 미적용.
> 3. 태희가 이번에 추가한 것(참고): `timetables.visibility` UI, 선배 시간표(`usersPublic` 학부 쿼리 방식,
>    규칙 배포 없음), `admissionYear` 필드(usersPublic 미러), 학점관리 가드레일(CREDIT-TRACKING §6).

> **📍 ROADMAP 미리보기 안내 (2026-07-26 추가) — pull 후 꼭 읽을 것**
> `docs/ROADMAP.md`가 **항상 source of truth**. 완료=가로줄+초록 체크 배지, 미완료=빈 체크박스로
> 보기 좋게 렌더한 뷰는 `node scripts/roadmap-view.mjs` 실행 → OS 임시폴더에 생성된 HTML을
> **Artifact로 발행**하면 옆 패널에 뜬다(체크박스 `[ ]`→`[x]` 바꾸면 자동으로 완료 스타일).
> ⚠️ **렌더된 미리보기(Artifact)는 발행한 사용자 계정에만 private이라 `git pull`로는 공유 안 됨.**
> 준희 쪽에서 미리보기가 필요하면 pull 후 위 스크립트를 직접 돌려 각자 발행할 것.
> 미리보기가 안 떠도 원본 `docs/ROADMAP.md`를 읽으면 내용은 완전히 동일하니 작업엔 지장 없음.
>
> (이번 세션 추가: 학점관리 아키텍처 가드레일 확정 — [docs/CREDIT-TRACKING.md](docs/CREDIT-TRACKING.md) §6.
> 독립 서브시스템·E2E 저장·입학년도 단일화·global 부채 선행. Phase 3 유지.)

- **실데이터 연동 완료(전부 Firestore)**: 게시판·쪽지·라운지·신고/차단·프로필·테마,
  시간표(`users/{uid}/timetables/{학기키}`)·친구(`friendships`/`friendRequests`)·
  친구 겹침·강의검색(`schools/{sd}/departments/{dept}/courses`, nameGrams 중간일치)·
  크라우드소싱(courses `verified:false` 기여 + `confirms` 서브컬렉션).
- `friendRequestService`는 **실구현 완료**(더 이상 stub 아님). 강의 데이터 20,022건 적재됨.
- 인증: 게스트(익명)→이메일/Microsoft 계정연결(uid 유지). Microsoft 네이티브는 12월 EAS로 이관.

### 다음 세션 시작점 — 12월 스토어 준비 (Phase 2 완료됨)
- [완료] Phase 2 전 주차: 공개범위 UI / (선배 시간표는 폐기) / 강의 한줄평 / 강의 상세.
- **다음: 12월 스토어 준비** — ① TestFlight 베타(EAS Build, 이때 Microsoft·소셜 네이티브 대응) →
  ② 베타 피드백 → ③ 스토어 자산(스크린샷 일/한·앱 설명·방침 공개 URL·심사용 데모 계정) → ④ 12/31 기능 동결.
- 병행 가능(결정 없이): 스토어 문안(앱 설명/키워드) 초안, 소셜로그인 콘솔 설정 가이드는 이미 작성됨.
- 이후: **Phase 2.5 시간표 작성 도우미(2~3월 신입생 시즌)** → **Phase 3 학점관리(5월~, CREDIT-TRACKING)**.

### 반드시 알아야 할 함정 (안 그러면 헤맴)
- **schoolDomain "global" 고정 부채**: `AuthContext.schoolDomain`이 `"global"` 하드코딩.
  게시판은 global 스코프인데 강의는 `meiji.ac.jp` 적재 → 강의검색·**선배 시간표**만 `users.schoolDomain`
  직접조회로 우회 중. 게시판까지 실교 스코프 통일은 미완(ROADMAP 기술부채). **준희 복귀 → 지금 조율 대상**
  (위 📌 인계 블록 1번). 학점관리 Phase 3 착수 선행조건이기도 함(CREDIT-TRACKING §6-4).
- **미래 학기 차단**: `isSemesterAvailable`이 현재보다 미래 학기를 막음. 7월(春학기)엔
  "2026 秋"가 선택 불가 → 秋에 저장한 데이터는 홈에서 안 보임. **검증은 현재 유효 학기(春)로**.
- **verified 승격 방식**: `courses.verified`는 클라가 못 바꿈(규칙). 크라우드소싱은
  `confirms` 개수로 클라가 파생 판정. 서버 자동승격 필요 시 Cloud Functions(Blaze) 필요.
- **웹 검증 시 Metro 재연결**: preview 재시작 후 코드 반영 안 되면 `location.reload()`.
  Alert는 웹에서 no-op이라 화면마다 `notify`/`window.alert` 폴백 씀.

### 협업 상태
- **준희 복귀함(2026-07-27).** 위 📌 준희 복귀 인계 블록 참조 — schoolDomain 부채 해소가 최우선 조율감.
  규칙·`src/types/` 변경·배포는 여전히 **태희 창구 일원화**(준희는 게시판 코드 정합).
- 사용자 직접 처리 대기(§6): 실계정 메일 인증 테스트, 폰 통합 테스트.
  ~~약관 자리표시자 3종~~ → **완료**(2026-08-24 확정, 현재 `[■...]` 0건).
  ~~선배 시간표 2계정 E2E~~ → **해당 없음**(선배 시간표는 2026-08-23 폐기 확정, 코드도 삭제됨).
