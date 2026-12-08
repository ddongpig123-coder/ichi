# 2027년도 강의 데이터 갱신 런북 (준희 혼자 · 캐나다에서도)

> 작성 2026-12-08. 정본 절차는 [DATA-MANUAL](DATA-MANUAL.md)(§11 明治 · §12 연간 체크리스트 · §13-1 早稲田 · §13-2 法政).
> 이 문서는 **「2027년 3~4월에 무엇을 어떤 순서로 돌리는가」** 만 한 장으로 모은 것이다. 규칙이 다르면 DATA-MANUAL 이 이긴다.
> 🔴 지금 Firestore 에 있는 강의는 전부 **2026년도** 다. 앱은 연도로 걸러서 보여 주므로(`year` 필드),
> 2027-04-01 부터 2027년도분이 없으면 **강의 검색이 0건**이 된다. 신입생이 들어오는 바로 그 주다.

## 0. 한눈에

| 학교 | 출처 | 누가 읽나 | 2027년도 공개 시기 | 도구 |
|---|---|---|---|---|
| 明治 10학부 + 공통 81~84(87) | Oh-o! Meiji 시라버스 | 스크립트(크롤 허용) | 3월(추정) | `crawl-syllabus.mjs` |
| 早稲田 商 | 학부 사이트 「学科目配当表」 PDF 2개 | 사람이 크롬으로 PDF 받기 | 3월(추정, 2026년도분은 9~10월에 갱신본이 또 나왔다) | `binran/parsers/parse-waseda-commerce-haitou.mjs` |
| 法政 14학부 + 공통 2 | Web シラバス 「全科目一覧」 + シラバスPDF | **Cowork(크롬)** 가 사람 속도로 → TSV | 3~4월(추정. 2026년도 PDF 는 `2026/5/1` 자) | `hosei-batch.mjs` |
| 東洋 | (1단계 조사 중 — 끝나면 이 표에 추가) | Cowork | 미확인 | 미작성 |

공개 시기는 전부 **추정**이다. 2월 말부터 주 1회 열어 보고, 연도 탭에 2027 이 생기면 시작한다.

## 1. 날짜 계획 (일본 시간)

| 언제 | 할 일 |
|---|---|
| 12/26 출국 전 | §2 준비물 확인 + §6 리허설(2026년도 데이터로 dry-run 만) |
| 2/22 부터 매주 | 세 학교 사이트에 2027년도가 올라왔는지 확인(§3-1 · §4-1 · §5-1 의 첫 줄) |
| 올라온 주 | 그 학교만 수집 → dry-run → 숫자가 작년과 비슷한지 비교(§7) |
| 🔴 3/25 ~ 4/1 | 적재 → 앱에서 2027 春 로 검색 확인. **4/1 전에 明治 는 반드시 끝낸다** |
| 4월 첫 주 | 수강 정정 기간에 바뀐 것 반영하려면 한 번 더 돌린다(같은 명령, 덮어쓰기) |

## 2. 준비물 (출국 전에 확인)

- 맥에 `~/ichi` 최신(master), `scripts/` 와 `scripts/binran/` **둘 다** `npm install` 끝.
- 서비스 계정 키 `~/ichi/scripts/keys/serviceAccount.json` (채팅·저장소에 올리지 않는다).
- 🔴 **맥을 캐나다에 가져간다 / 일본에 켜 두고 원격으로 쓴다 중 무엇인지 정하기.** 적재와 OTA 는 키·로그인이 있는 맥에서만 된다.
  - 早稲田 PDF·明治 시라버스는 해외 회선에서 막힐 수 있다(早稲田 는 일본에서도 `curl` 이 막혔다 → 크롬으로 받기). 막히면 일본에 있는 사람에게 PDF 만 받아 달라고 한다.
- 백업 1회: [BACKUP.md](BACKUP.md) (`node backup-firestore.mjs`). 강의는 백업 대상이 아니지만 적재 스크립트를 돌리기 전 습관으로.

## 3. 明治

1. 열어 보기: Oh-o! Meiji 시라버스 검색의 연도 선택에 2027 이 있는가.
2. 크롤(학부 10 + 공통 5 = 15개 코드 × 봄·가을). `scripts/` 에서:

```bash
cd ~/ichi/scripts
for c in 11 12 13 14 15 16 17 18 19 26 81 82 83 84 87; do
  for s in 10 20; do
    node crawl-syllabus.mjs --category $c --nendo 2027 --semester $s --details
  done
done
```

3. dry-run(키 없이 형식 검사) → 문제 없으면 같은 줄에서 `--dry-run` 만 빼고 적재:

```bash
for f in output/courses-*-2027-*.json; do node load-firestore.mjs --file $f --dry-run | tail -2; done
```

4. 검증: `node count-firestore.mjs` → 15구분 전부 ✓. 2026년도는 합계 21,078건이었다(크게 다르면 멈추고 원인부터).
5. 87(国際協力人材育成)은 2026년도 0건이었다. 2027 에 생기면 `departments.ts` `MEIJI` 에 칩 추가.

## 4. 早稲田 商学部

1. 열어 보기: `https://www.waseda.jp/fcom/soc/students/registration` 의 「2027年度学科目配当表」.
   🔴 눈에 띄는 「ROUTE 商学部の手引き」 는 배당표가 **아니다**. 2026년도는 34쪽(2024年度以降入学者用) · 26쪽(2023年度以前用) 이었다 — 쪽수로 구별.
2. 크롬으로 PDF 2개를 받는다(`curl` 은 HTML 이 온다). 입학년도 구분 이름이 1년씩 밀릴 수 있다(「2025年度以降」 등) — 파일 2개를 다 넣으면 된다.
3. `scripts/binran` 에서:

```bash
node parsers/parse-waseda-commerce-haitou.mjs --year 2027 --pdf <새 PDF 1> --pdf <새 PDF 2> --out ../output
cd .. && node load-firestore.mjs --file output/courses-waseda-161973-2027-10.json --dept 161973 --school waseda.jp --dry-run
node load-firestore.mjs --file output/courses-waseda-161973-2027-20.json --dept 161973 --school waseda.jp --dry-run
```

4. 2026년도 숫자: 春 697 + 秋 639 = 1,336(그중 「その他」 12). 파서 경고 0 · 충돌 0 이어야 한다. 표 모양이 바뀌어 경고가 쏟아지면 Claude 에게 PDF 를 주고 파서 수정을 맡긴다.

## 5. 法政

1. 열어 보기: `https://syllabus.hosei.ac.jp/web/show.php` 오른쪽 위 연도 탭에 **2027** 이 켜져 있는가(2026-12 에는 탭만 있고 비어 있을 수 있다). シラバスPDF 는 `info.hosei-kyoiku.jp/2027syllabus/`(주소는 추정 — 2026년도는 `/2026syllabus/`).
2. **수집은 Cowork(Claude in Chrome)** — 스크립트 금지(robots `Crawl-delay: 86400`). 학부마다 왼쪽 메뉴의 분류 표를 페이지당 6초 이상 쉬며 읽어 `~/Downloads/hosei/<slug>-2027.tsv` 로 저장. 프롬프트는 2026년도 것을 연도만 바꿔 쓴다(없으면 Claude 에게 「법정대 수집 프롬프트 다시 써 줘」).
   - 대상 slug: `hogaku bungaku keizai shakai keiei kokusai ningenkankyo gendaifukushi careerdesign edn riko seimei gis sports ilac koganei-la`
   - `cis`(情報科学部)는 **사이트에 曜日・時限 이 없다** — 넣지 않기로 했다(2026-12-07 결정). 2027 에 칸이 채워졌는지만 한 번 본다.
3. 🔴 `scripts/hosei-batch.mjs` 는 연도가 코드에 박혀 있다 — **`YEAR = 2026` 과 `PDF_BASE`(…/uploads/2026/07/), PDF 파일명 표**를 2027 것으로 고치는 PR 이 먼저 필요하다(Claude 에게 맡긴다. PDF 목록 페이지를 보여 주면 된다).
4. `node hosei-batch.mjs` (dry-run) → 표의 rows 가 사이트 「○件」 합과 같고 경고가 적은지 → `node hosei-batch.mjs --load`.
5. 2026년도 숫자: 13학부 + 공통 2 = 약 11,370건, 理工 844건(春 413 · 秋 431).

## 6. 출국 전 리허설 (30분, DB 에 안 쓴다)

```bash
cd ~/ichi && git pull && cd scripts && npm install && (cd binran && npm install)
node crawl-syllabus.mjs --category 12 --nendo 2026 --semester 10 --max-pages 1   # 明治: 1쪽만
node hosei-batch.mjs --only keiei                                              # 法政: dry-run
node count-firestore.mjs                                                        # 키로 읽기만
```

셋 다 오류 없이 끝나면 준비 끝. `hosei-batch` 가 「목차 0건」 이면 `binran` 의 `npm install` 이 빠진 것이다.

## 7. 적재 전에 꼭 볼 것

- **건수가 작년의 ±15% 안인가.** 크게 줄었으면 사이트가 아직 다 안 올린 것일 수 있다 → 일주일 뒤 다시.
- **dry-run 이 「오류 0, id 중복 0」 인가.**
- 🔴 **早稲田·法政 는 문서 이름(id)에 연도가 없다.** 2027년도분을 적재하면 같은 수업의 2026년도 문서를 **덮어쓴다**(明治 는 확인 필요).
  3월 말이면 2026 秋 학기가 끝난 뒤라 실해는 작다고 보지만(추정), **2월 이전에는 적재하지 말 것.** 2026년도 검색 결과를 남겨야 한다면 적재 전에 Claude 에게 id 규칙 변경을 맡긴다.
- 2027 에 없어진 수업의 2026 문서는 그대로 남는다. 앱이 연도로 거르므로 보이지 않는다(지울 필요 없음).

## 8. 적재 뒤

1. 앱(실기기)에서 2027 · 春 로 학교별 검색: 흔한 단어(英語 · 演習 · マーケ)로 결과가 뜨는지.
2. 새 학부를 넣었으면 `src/data/departments.ts` 칩 추가 PR → 머지 → `npm run ota -- "2027年度の講義データ"`.
   연도만 바뀐 것이면 **앱 수정·OTA 는 필요 없다**(데이터만 바뀜).
3. [MASTERS-INDEX](data/MASTERS-INDEX.md) · DATA-MANUAL 의 해당 절에 날짜·건수 한 줄, HANDOFF 갱신.

## 9. 졸업요건(便覧)은 따로

이 문서는 **강의 검색 데이터**만 다룬다. 졸업요건 수치의 2027년도 재확인은 [DATA-MANUAL §12](DATA-MANUAL.md) 체크리스트대로(변경이 없어도 「확인했다」 는 기록을 남긴다). 급한 순서는 강의 데이터 > 졸업요건.
