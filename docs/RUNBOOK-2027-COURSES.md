# 2027년도 강의 데이터 갱신 런북

> 작성 2026-12-31 (HANDOFF §3-7 의 「2027년도 데이터 갱신 런북」). **절차의 정본은 [DATA-MANUAL §11~§13](DATA-MANUAL.md)** 이고,
> 이 문서는 「2027년 3~4월에 무엇을 어떤 순서로 누르는가」만 한 장에 모은 것이다. 새 접근을 만들지 말 것.
> 대상은 **강의 데이터**(시간표에 넣는 수업 목록)뿐이다. 졸업요건(便覧)은 DATA-MANUAL §12 의 1~6번.
> 🔑 「확인」 = 스크립트·문서를 읽어서 확인한 것, 「추정」 = 아직 아무도 돌려 보지 않은 것. **맥에서 리허설은 하지 못했다.**

## 0. 한눈에

| 학교 | 지금 들어 있는 것 | 2027 수집 방법 | 사람 손이 필요한 곳 |
|---|---|---|---|
| 明治 (10학부 + 공통 4) | 2026년도 | `crawl-syllabus.mjs --nendo 2027` (자동) | 적재(키) |
| 早稲田 商 | 2026년도 | 配当表 PDF 2개 → 파서 | PDF 를 **크롬으로** 받기 · 적재 |
| 法政 (13학부 + 공통 2) | 2026년도 | Cowork 가 표를 TSV 로 → `hosei-batch.mjs` | Cowork 수집 · 스크립트의 연도 고치기 · 적재 |
| 東洋 | 없음 | 1단계 진행 중 ([HANDOFF §3-3](HANDOFF.md)) | 이 런북 대상 아님 |

적재(= Firestore 에 쓰기)는 서비스 계정 키가 있는 **준희 맥에서 준희만** 한다. Claude 는 dry-run 까지.

## 1. 갱신 전까지 앱은 어떻게 보이나

- 2027-01-01 부터 연도 선택에 2027 이 뜬다. 4/1 부터는 기본 연도가 2027 이다(`semesterTimetables.ts`).
- **#198 이 머지·OTA 돼 있으면**: 그 학부·학기의 2027 공식 데이터가 없는 동안 2026 강의를 대신 보여 주고,
  헤더 아래에 「2026年度の授業を表示しています」 안내가 뜬다. 2027 데이터를 적재하면 **그 학부·학기부터 자동으로** 2027 로 넘어간다
  (코드 변경·OTA 불필요. 열어 둔 앱은 최대 10분 뒤).
- **#198 이 없으면**: 2027 을 고르면 강의 검색·「自動で組む」가 0건이다. 이 경우 갱신이 4/1 전에 끝나야 한다.

## 2. 언제 시작하나

시라버스 공개일은 학교마다 다르고 **확인된 날짜가 없다**(DATA-MANUAL 은 「3~4월」, 추정). 3월 둘째 주부터 주 1회 아래로 확인한다.

```bash
cd ~/ichi/scripts
node crawl-syllabus.mjs --category 12 --nendo 2027 --semester 10 --max-pages 1   # 明治: 0건이면 아직
```
- 早稲田: `https://www.waseda.jp/fcom/soc/students/registration` 에 「2027年度学科目配当表」가 올라왔는지(브라우저).
- 法政: `https://syllabus.hosei.ac.jp/web/show.php` 의 연도가 2027 로 바뀌었는지(브라우저. **스크립트로 접속하지 말 것** — robots `Crawl-delay: 86400`).

## 3. 시작 전 준비 (맥, 한 번)

```bash
cd ~/ichi && git checkout master && git pull
cd scripts && npm install
node backup-firestore.mjs --estimate && node backup-firestore.mjs   # 적재 전 백업 1회 (docs/BACKUP.md)
ls keys/serviceAccount.json                                          # 키가 있는지. 없으면 scripts/README 의 「키 발급」
```
작업 브랜치: `data/courses-2027`. 크롤 결과(`scripts/output/*.json`)는 git 에 안 올라간다(.gitignore).

## 4. 明治 — 15개 코드 × 春·秋

코드: 학부 `11 12 13 14 15 16 17 18 19 26` + 공통 `81 82 83 84` + `87`(2026년도는 0건. **매년 재확인**).

```bash
cd ~/ichi/scripts
for c in 11 12 13 14 15 16 17 18 19 26 81 82 83 84 87; do for s in 10 20; do
  node crawl-syllabus.mjs --category $c --nendo 2027 --semester $s --details
done; done
```
- 오래 걸린다(상학부 한 학기 ≈ 35분, 확인. 전체는 그 수십 배 — 추정). 요청 간격 1.5초는 스크립트에 들어 있다. **나눠서 돌려도 된다**(파일 단위로 끝난다).
- 🔑 이번 갱신부터 요일·교시 없는 수업(集中·オンデマンド 등)이 `day/period: null`(「その他」 칸)로 들어간다. 2026년도 적재분에는 없던 것이라 **건수가 2026 보다 늘어나는 게 정상**이다.

```bash
# ① 검증 (키 불필요) — 파일마다 「Course 타입 검증 통과(오류 0, id 중복 0)」 가 나와야 한다
for f in output/courses-[0-9]*-2027-*.json; do node load-firestore.mjs --file "$f" --dry-run; done
# ② 적재 (준희, 키 필요) — dept 는 파일명에서 자동으로 읽는다
for f in output/courses-[0-9]*-2027-*.json; do node load-firestore.mjs --file "$f"; done
# ③ 건수 대조 (읽기 전용) — 2027 행이 전부 ✓ 인지
node count-firestore.mjs
```
- `count-firestore.mjs` 는 `output/` 의 파일을 연도별로 묶어 그 연도(`year == …`)의 문서 수와 견준다(확인). **2027 행만 본다.**
  - 2027 행이 `✗ 미적재 N` → 같은 파일을 `--chunk 50` 으로 다시 적재한다(덮어쓰기라 안전).
  - 2027 행이 `? 초과 N` → 사용자가 앱에서 등록한 2027 강의(`verified: false`)가 섞인 것일 수 있다. 정상.
  - `output/` 에 2026 파일이 남아 있으면 2026 행은 `✗` 로 나온다 — 덮어써서 2027 이 됐기 때문이다. 정상.

## 5. 早稲田 商学部

1. registration 페이지에서 「2027年度学科目配当表」 PDF 2개(2024年度以降入学者用 / 2023年度以前入学者用 — 2027 에도 이 구분인지는 **가서 확인**)를
   **크롬으로 직접 열어 저장**한다. 맥 `curl` 은 HTML 을 받는다(12/05 에 당함). 「ROUTE 商学部の手引き」는 배당표가 아니다.
2. 쪽수를 본다(2026 은 34쪽·26쪽). 표 모양이 크게 달라졌으면 멈추고 DATA-MANUAL §9-16~18.
```bash
cd ~/ichi/scripts/binran
node parsers/parse-waseda-commerce-haitou.mjs --year 2027 --pdf <2024以降.pdf> --pdf <2023以前.pdf> --out ../output
cd .. && node load-firestore.mjs --file output/courses-waseda-161973-2027-10.json --dept 161973 --school waseda.jp --dry-run
node load-firestore.mjs --file output/courses-waseda-161973-2027-20.json --dept 161973 --school waseda.jp --dry-run
```
3. `output/waseda-161973-2027-report.json` 의 경고·충돌이 0 인지, 건수가 2026(春 697 · 秋 639)과 크게 다르지 않은지 본다. 크게 다르면 렌더로 대조.
4. 준희가 `--dry-run` 을 빼고 두 파일을 적재 → DATA-MANUAL §13-1-a 「결과·검증」 표에 2027 행 추가.

## 6. 法政

1. **스크립트 먼저 고친다(PR)**: `scripts/hosei-batch.mjs` 의 `YEAR = 2026` · `PDF_BASE`(`…/uploads/2026/07/`) · `HOSEI_FACULTIES` 의 PDF 파일명이
   전부 2026 고정이다(확인). 2027 シラバスPDF 목록(`info.hosei-kyoiku.jp/2027syllabus/` — 주소는 추정)에서 실제 경로·파일명을 보고 맞춘다.
2. Cowork(Claude in Chrome)로 학부별 「全科目一覧」을 `~/Downloads/hosei/<slug>-2027*.tsv` 로 저장한다(페이지마다 6초 이상 쉬기).
   프롬프트·열 이름·함정은 DATA-MANUAL §13-2 그대로. 행 수가 사이트의 「○件」과 같은지 학부마다 확인.
3. `node hosei-batch.mjs`(dry-run) → 표 요약에서 경고를 본다 → 준희가 `node hosei-batch.mjs --load`.
4. 보류 중인 情報科学部(cis)·理工学部(riko)는 2026 분이 해결됐는지에 따라 같이 넣는다([HANDOFF §3-2](HANDOFF.md)).

## 7. 적재한 뒤 앱에서 확인 (학교마다)

- [ ] 연도 2027 春 → 그 학부 선택 → 흔한 단어(英語 · 演習)로 검색 → 결과가 나온다
- [ ] (#198 이 있으면) 「2026年度の授業を表示しています」 안내가 **사라졌다**(앱을 다시 켜거나 10분 뒤)
- [ ] 요일·교시 칸을 눌러 「빈 칸 강의 찾기」가 된다 · 「その他」 수업이 「その他」 칸으로 들어간다
- [ ] 2027 秋 도 같은 확인
- [ ] MASTERS-INDEX · DATA-MANUAL 의 건수 갱신 → PR(본문에 학부별 건수 표)

## 8. 알아 둘 것 — 데이터가 이렇게 생겼다 (전부 확인)

- **문서 ID 에 연도가 없다.** 明治 `{科目ナンバー 또는 과목명}-{学期}-{요일교시}` · 早稲田 `{과목명}-{クラス}-{学期}-{요일교시}` · 法政 `{授業コード}-{学期}`.
  → 2027 을 적재하면 같은 ID 의 2026 문서를 **덮어쓴다**(`year` 가 2027 로 바뀐다). 요일·교시가 바뀐 수업은 새 ID 로 들어가고, 옛 문서는 `year: 2026` 으로 남는다(지우지 않는다).
- 그래서 적재 뒤에 **연도를 2026 으로 돌려 보면** 덮어쓴 수업은 안 보인다. 지난 학기 시간표는 복사본이라 영향이 없다.
- **강의평은 강의 문서 아래에 붙어 있다**(`courses/{id}/reviews`). 덮어써도 지워지지 않는다. 다만 요일·교시가 바뀐 수업은 ID 가 달라져
  **2026 에 쓴 강의평이 2027 수업에서 안 보인다.** → 🔴 준희가 정할 것: 적재 전에 강의평이 지금 몇 건인지 세고, 「과목 단위로 이어 보이게」 바꿀지(타입·규칙·옮기기 작업이 필요) 그대로 둘지.
- **시간표에 넣은 수업은 복사본이다.** 2026 데이터로 미리 짠 2027 시간표는 새 시라버스에서 요일·교시가 바뀌어도 자동으로 안 바뀐다.
- 학부 칩(`src/data/departments.ts`)은 연도와 무관하다. 새 학부·새 공통 코드가 생겼을 때만 고친다.

## 9. 못 한 것

- 맥에서 리허설(HANDOFF §3-7 의 뒷부분). 키 없이 할 수 있는 리허설: 맥에 남아 있는 2026 파일로 §4 의 ① 을 돌려 본다
  (`node load-firestore.mjs --file output/courses-12-2026-10.json --dry-run`).
- 각 학교의 2027 공개일·PDF 주소 확인(아직 공개 전).
