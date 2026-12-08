# 세션 인계 (2026-12-07) — 새 세션은 AGENTS.md 다음에 이것부터

> 앞 세션이 길어져(컨텍스트 압축 반복) 새로 시작한다. 여기 적힌 것만 알면 끊김 없이 이어 갈 수 있다.
> 끝난 항목은 지우고, 새로 생긴 「기다리는 것」을 더하며 갱신할 것.

## 1. 일하는 방식 (준희와 합의된 것)

- **한국어로 답한다.** 준희는 프로그래밍 초보(맥 + zsh) — 쉬운 말로, 단계마다 **복사해서 붙일 bash 블록 하나**.
- Claude 가 할 수 있는 건 전부 하고, **준희만 할 수 있는 것만** 남긴다.
- PR 머지는 준희가 **「#N 머지해줘」** 라고 할 때만(`gh api -X PUT repos/ddongpig123-coder/ichi/pulls/N/merge -f merge_method=squash -f sha=<head sha>`).
  PR 만들기는 `gh api repos/ddongpig123-coder/ichi/pulls --input <json>`. 머지 뒤 작업 브랜치는 `origin/master` 로 되돌린다.
- **확인한 사실과 추측을 구분해서 말한다**(근거 없이 단정했다가 지적받은 적 있음).
- 🛑 Claude 가 **실행하지 않는 것**(준희가 맥에서 직접): `npm run deploy:web`·`deploy:rules`·`deploy:functions`, `npm run ota`, `eas submit`,
  심사 제출, 결제·2FA·콘솔 설정, **실제 Firestore 적재**(`load-firestore.mjs` dry-run 아님 · `hosei-batch.mjs --load`).
  서비스 계정 키는 준희 맥(`scripts/keys/`)에만 있다 — 채팅에 붙이지 않는다.
- 저장소는 공개 — 개인정보·키·받은 PDF·`scripts/output/` 을 커밋하지 않는다.
- **robots.txt·봇 차단을 존중한다.** 법정대·도요대 시라버스는 스크립트로 긁지 않고, **Cowork(Claude in Chrome)가 브라우저로 사람 속도(페이지당 6초 이상)로 읽어 TSV 로 저장**한다.
  이 클라우드 세션은 준희의 크롬을 못 본다 → 브라우저 일은 Cowork 프롬프트를 써 준다.
- OTA 확인(준희가 올린 뒤 Claude 가): `curl -s https://u.expo.dev/d57937dd-576b-4174-a2c0-96e918a7bca9 -H "expo-runtime-version: 1.1.1" -H "expo-channel-name: production" -H "expo-platform: ios" -H "accept: multipart/mixed" -H "expo-protocol-version: 1"` 의 `createdAt`. OTA 는 메시지 필수: `npm run ota -- "메시지"`.

## 2. 최근에 끝난 것 (12/05 ~ 12/07)

| 무엇 | PR | 반영 |
|---|---|---|
| 早稲田 商学部 「その他」 12건 포함 1,336건 | #176·#177 | 적재 ✅ |
| 法政 経営学部 914건 (Web シラバス 표 + PDF 목차) | #178~#180 | 적재 ✅ · OTA ✅(12/05 22:18 JST) |
| 法政 전 학부 일괄 도구 `scripts/hosei-batch.mjs` + 학기·칸 규칙 보강 | #181·#183·#184·#185 | — |
| 法政 **13학부 + 공통 2**(ILAC·小金井 교양) 약 11,370건 | #186(학부 칩) | 적재 ✅ · **OTA 는 아직 확인 못 함**(§3-1) |
| 웹 초대·약관 페이지에서 게스트 계정을 만들지 않게 | #182 | 웹 배포 ✅(12/05, 번들에서 확인) |

절차·규칙의 정본은 [DATA-MANUAL §13-2](DATA-MANUAL.md), 현황은 [MASTERS-INDEX](data/MASTERS-INDEX.md).

## 3. 지금 기다리는 것 (이 순서)

1. **#186 OTA** — 준희: `cd ~/ichi && git pull && npm run ota -- "법정대 13개 학부 강의 검색 추가"` → 올렸다고 하면 위 curl 로 확인.
2. **法政 理工学部(riko) 적재 → 이 PR 머지 → OTA** — 12/07 확인 끝: 「集中・その他」 359행은 卒業研究·ゼミ·実習 류라 사실로 본다. dry-run 春 413 · 秋 431 · 경고 0.
   - 준희: `cd ~/ichi/scripts && node hosei-batch.mjs --only riko --load` → 「적재 완료 / 적재 완료」 가 나오면 알려 주기.
   - 🔴 `departments.ts` 에 `riko` 를 넣는 PR 은 **적재가 끝난 뒤에** 머지한다(먼저 머지하면 0건인 학부 칩이 보인다). 머지 뒤 `npm run ota -- "법정대 이공학부 강의 검색 추가"`.
   - **情報科学部(cis)** 는 사이트(Web シラバス) 자체에 曜日・時限 이 없다(목록·상세 둘 다 빈칸, 12/07 브라우저 확인). 다시 수집해도 소용없다. **준희 결정(12/07): 지금은 넣지 않는다** — 학부 시간표(요일·교시)를 구하면 그때 넣는다. 정본은 [DATA-MANUAL §13-2](DATA-MANUAL.md).
   - riko 적재가 끝나면 `rm -rf ~/Downloads/hosei/pdf` 해도 된다(cis 를 넣게 되면 다시 받는다).
3. **東洋大学 (가입자 4명, 다음 학교)** — 1단계 진행 중.
   - 공개 시라버스 `https://g-sys.toyo.ac.jp/syllabus/` 는 **Imperva 봇 차단** 뒤 → 스크립트 접속 불가(12/07 재확인, robots.txt 도 차단 페이지). 환경 허용 호스트에 `www.toyo.ac.jp`·`g-sys.toyo.ac.jp` 추가됨.
   - 🔴 **12/08: 시라버스 화면이 아예 안 열린다** — Claude 가 조종한 맥 크롬·앱 내장 브라우저, 준희가 직접 연 크롬 전부 실패(같은 호스트의 `/portal/` 로그인과 `www.toyo.ac.jp` 는 정상). 사이트 쪽 문제로 보고 **며칠 뒤 다시 열어 본다.** 열리면 아래 1단계부터.
   - 준희에게 **Cowork 1단계 프롬프트**(구조 조사 + 학부 1곳 표본 `toyo-sample-2026.tsv`)를 줬다. 돌아올 것: ① 검색 조건·학부 목록·학부별 건수·목록 열 이름·잘림 여부·이용약관 ② 표본 TSV(구글 드라이브에 올리면 드라이브 커넥터로 읽는다).
   - 그다음: `scripts/convert-toyo-syllabus.mjs`(법정대 변환기와 같은 규칙, 출력 = `Course`) → 2단계 전체 수집 프롬프트 → dry-run → 준희 적재 → `DEPARTMENTS_BY_SCHOOL["toyo.ac.jp"]` → OTA → DATA-MANUAL §13-3 기록.
4. **숫자 3가지(준희가 주면 계산)** — Firebase 요금(콘솔 usage 화면) · iOS+Android 다운로드 합계 · 지금까지 쓴 AI 비용 → 가입자 1명당 비용 계산.
5. **게스트 계정 증가 속도** — 12/12 쯤 `node scripts/user-stats.mjs` 다시 → #182 뒤 게스트 증가가 줄었는지(12/05 기준 계정 414 = 게스트 390, 학교 선택 139).
6. **明治 理工 便覧** — 준희가 PDF 를 받으면 보내 준다.
7. **12/26 출국 전** — 2027년도 데이터 갱신 런북 + 맥에서 리허설. 🔴 지금 적재한 건 전부 **2026년도 시라버스** — 2027-04 신입생 시즌엔 2027년도분(3월쯤 공개, 추정)으로 다시 수집·적재해야 한다(早稲田·法政·東洋 전부).

## 4. 준희와 나눈 숫자 (전부 추정 — 사실처럼 말하지 말 것)

- 목표(Claude 제안): 2027-04 가입 3,000 / MAU 1,000 → 2027 말 2만 / 7천 → 2028 10만+.
- 광고는 MAU 1만쯤부터 의미(배너 약 ¥100/1,000회 가정 → 월 2만 엔 안팎). 가입 1명당 마케팅비 상한 ¥100(4월 시즌 ¥300).
- Penmark: 2026-04-21 レバレジーズ 가 인수, 금액 비공개(누적 300만+ 다운로드·약 10억 엔 조달 — 자사 발표 수치).
- 계정 414 ≠ 사람 414: 웹 초대 페이지가 게스트 계정을 만들던 문제(#182 로 막음). 실제 사람은 다운로드 약 50 ~ 학교 선택 139 사이로 본다.
