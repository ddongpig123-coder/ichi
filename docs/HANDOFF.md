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

## 3-0. 1.2.0 스토어 제출 상태 (2026-12-23, 준희 12/24 출국)

- **iOS**: 12/23 16:44 JST 심사 제출 → 「심사 대기 중」. 버전 1.2.0 · 빌드 14 · 새 기능 문구 ja/ko/en · **자동 출시**(승인되면 바로 공개).
  앱 개인정보에 「사용 데이터 › 제품 상호 작용」(분석 · 신원 연결 · 추적 아님) 추가·게시 끝. 스크린샷 순서(STORE-1.2.0 §A-3-2)는 안 바꿨다.
- **Android**: 12/23 16:41 JST 내부 테스트에 「7 (1.2.0)」 게시(출시 노트 ja/ko/en). **프로덕션 제출은 아직** —
  남은 것: 사전 출시 보고서 확인 → 데이터 보안에 「앱 활동 › 앱 상호작용」 추가([STORE-PRIVACY-LABELS §6](STORE-PRIVACY-LABELS.md)) → `mapping.txt` 업로드([ANDROID-R8](ANDROID-R8.md)) → 내부 테스트에서 프로덕션으로 승급.
- 🔴 **12/24 태희 폰(시험 APK, R8 켬)**: 글 게시 → 화면 전체 흰색(다시 켜면 글은 있음). 아이폰 1.2.0 은 정상(12/24 준희). 태희의 1.1.1 재확인은 답이 없어
  12/26 준희 결정으로 **R8 을 끄고 다시 빌드**하기로 함 → **「7 (1.2.0)」 은 프로덕션에 올리지 않는다.** #195(R8 끄기 + 게시 직후 목록 새로고침 + 게시 뒤 알림 창을 화면 전환 뒤로 미룸).
  머지 뒤: master 에서 `eas build --profile release --platform android`(버전 코드 8) → 내부 테스트 → 프로덕션. R8 을 껐으니 `mapping.txt` 업로드는 필요 없다. 원인은 미확정 — [ANDROID-R8](ANDROID-R8.md) 머리말.
- **12/26 07:25 JST Android 프로덕션 심사 제출**: #195 머지 → 버전 코드 8 빌드(`cbf530b`, R8 끔) → 내부 테스트 「8 (1.2.0)」 게시 → 프로덕션 승급 **출시율 100%**(준희 선택) + 데이터 보안 「앱 상호작용」 을 함께 검토 전송. 관리형 게시가 꺼져 있어 승인되면 바로 공개된다.
  🔴 버전 8 은 **안드로이드 실기기에서 켜 본 적이 없다**(사전 출시 보고서도 안 나왔다). 공개 뒤 Play Console 「비정상 종료 및 ANR」 과 리뷰를 볼 것. iOS 1.2.0 은 12/23 승인·공개.
- 공개되면 [RELEASE-PLAN §4-2](RELEASE-PLAN-2026-12.md) 순서(플랫폼별 `STORE_LATEST` → 1.1.1 마지막 OTA → `app.json` 1.2.0 · `eas.json` 덮어쓰기 제거).
- 준희가 맡겨서 이번에는 Claude 가 맥 크롬으로 직접 눌렀다(12/23 스레드). 다음 제출 때도 준희에게 먼저 확인할 것.

## 3-00. 1만 명 대비 감사 (2026-12-31)

- 규칙·함수·서비스 전체를 「가입 1만 명」 기준으로 훑었다. 고친 것은 **앱 코드(JS)와 서버 함수뿐, 규칙은 안 건드렸다**(#189 가 아직 열려 있어 겹치지 않게).
- 반영 순서(준희): PR 머지 → `npm run deploy:functions` → `npm run ota -- "읽기 횟수 줄이기 · 안정성"`. 규칙 배포는 필요 없다.
- 일일 집계(`dailyMetrics`)는 색인이 생기기 전까지 예전처럼 전체를 읽는다. 함수 로그에 `dailyMetrics: index missing` 이 보이면 그 안의 URL 을 한 번 열어 색인을 만든다(`posts`·`comments` 두 번).
- 준희가 정할 것(보고서 맨 위): 예산 알림 · App Check · 전체 검색 훑기 범위 · 시간표 사진 하루 상한(4월) · #189 처리.
- 새로 생긴 것: `npm test`(서비스 단위 테스트, `scripts/unit-test/`) · [README](../README.md) · [ARCHITECTURE](ARCHITECTURE.md).

## 3. 지금 기다리는 것 (이 순서)

1. **#186 OTA** — 준희: `cd ~/ichi && git pull && npm run ota -- "법정대 13개 학부 강의 검색 추가"` → 올렸다고 하면 위 curl 로 확인.
2. **法政 情報科学部(cis)·理工学部(riko) 보류분** — 수집은 끝났고(TSV 는 준희 맥 `~/Downloads/hosei/`) 적재만 안 했다.
   - cis: 579행 중 **575행의 曜日・時限 이 빈칸**(수집 누락 의심). riko: 782행 중 359행이 「集中・その他」(사실인지 미확인).
   - 준희에게 부탁해 둔 것: ① 브라우저로 情報科学部 「全科目一覧」 표에 요일이 보이는지 ② 아래 명령의 출력
     ```bash
     cd ~/Downloads/hosei && node -e 'const fs=require("fs");const show=(f,filt,n)=>{const L=fs.readFileSync(f,"utf8").split(/\r?\n/);const h=L.find(l=>/授業コード/.test(l)).split("\t");const iS=h.findIndex(x=>/曜日/.test(x));console.log("== "+f+" 머리글: "+h.join(" | "));L.filter(l=>/\t[A-Z0-9]{5}\t/.test(l)&&filt(l.split("\t")[iS]||"")).slice(0,n).forEach(l=>console.log(l.split("\t").slice(2).map(v=>v.slice(0,25)).join(" | ")))};show("cis-2026.tsv",()=>true,5);show("riko-2026.tsv",s=>/集中/.test(s),8)'
     ```
   - 보이면 → Cowork 로 cis 만 다시 수집 → `node hosei-batch.mjs --only cis,riko` → `--load` → `src/data/departments.ts` `HOSEI` 에 `cis`·`riko` 추가 PR → OTA.
   - 끝나면 `rm -rf ~/Downloads/hosei/pdf` (그 전엔 지우지 말 것 — 다시 받는다).
3. **東洋大学 (가입자 4명, 다음 학교)** — 1단계 진행 중.
   - 공개 시라버스 `https://g-sys.toyo.ac.jp/syllabus/` 는 **Imperva 봇 차단** 뒤 → 스크립트 접속 불가(12/07 재확인, robots.txt 도 차단 페이지). 환경 허용 호스트에 `www.toyo.ac.jp`·`g-sys.toyo.ac.jp` 추가됨.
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
