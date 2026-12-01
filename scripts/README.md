# ichi 데이터 스크립트 (scripts/)

앱 번들과 분리된 **로컬 실행 전용** 스크립트 모음. 크롤러·적재 도구가 여기 들어간다.

> ⚠️ **출력은 반드시 `src/types/course.ts`의 `Course` 타입을 따를 것.** 앱 강의 검색 UX가 이 형식을 기준으로 동작한다. 임의 필드 구조 금지.
>
> 📘 매년 돌리는 순서·검증·알려진 빈 곳은 [docs/DATA-MANUAL.md §11](../docs/DATA-MANUAL.md) 참조. 便覧(졸업요건) 추출 도구는 [binran/](binran/README.md).

## 설치

```bash
cd scripts
npm install
```

Node 18+ 필요 (내장 `fetch` 사용).

## 1. 시라버스 크롤러 (crawl-syllabus.mjs)

明治大学 Oh-o! Meiji 공개 시라버스(`/syllabus/search/execute`, 로그인 불필요)를 긁어
`Course[]` JSON으로 저장한다.

```bash
# 소량 테스트 (1페이지 = 50과목)
node crawl-syllabus.mjs --category 12 --nendo 2026 --semester 10 --max-pages 1

# 전체 수집 + 단위수까지 (상학부 1학기 ≈ 35분)
node crawl-syllabus.mjs --category 12 --nendo 2026 --semester 10 --details
```

| 인자 | 설명 | 예 |
|---|---|---|
| `--category` | 학부 코드 (아래 표) | `12` |
| `--nendo` | 개강 연도 | `2026` |
| `--semester` | `10`=春 / `20`=秋 / `00`=전체 | `10` |
| `--max-pages` | 최대 페이지 수(테스트용, 생략 시 전체) | `1` |
| `--details` | 상세페이지 방문해 `credits`(単位数) 채움. 과목당 1요청 추가 | |

`sourceUrl`(시라버스 상세 URL)은 `--details` 없이도 리스트에서 자동 추출된다.

### 의도적으로 수집하지 않는 과목 (2026-07 결정)

`Course` 타입이 `day`/`period`를 필수로 요구하므로 아래는 스킵된다. 로그에 스킵 사유가 출력됨.

| 대상 | 예 | 비고 |
|---|---|---|
| 요일·교시가 없는 과목 | 집중강의, `フィールドスタディ`, `スポーツ実習`, 대학원 `〔Ｍ〕` 과목 | 시간표 그리드에 배치 불가 |
| **일요일(日) 과목** | `総合学際演習（４年）` [日 7] | `Day` 타입이 月〜土 6일뿐. 학부당 0~1건 수준 |

`通年`(연간) 과목은 스킵하지 않고 **春·秋 양쪽에 등록**한다 (B안).
강의 검색에서 위 과목들도 노출하려면 `src/types/timetable.ts`의 `DAYS`·`Course` 타입 확장이 필요 — 태희 창구.

출력: `scripts/output/courses-{category}-{nendo}-{semester}.json` (git 추적 안 함)

### 학부 코드 (category)

| 코드 | 학부 |
|---|---|
| 11 | 法学部 |
| 12 | 商学部 |
| 13 | 政治経済学部 |
| 14 | 文学部 |
| 15 | 理工学部 |
| 16 | 農学部 |
| 17 | 経営学部 |
| 18 | 情報コミュニケーション学部 |
| 19 | 国際日本学部 |
| 26 | 総合数理学部 |
| **81** | **共通外国語科目** (学部間共通 — 전 학부 공통 외국어) |
| **82** | **資格課程科目** (교직 등) |
| **83** | **情報関係科目** (ICT 등) |
| **84** | **留学生・国際連携科目** |
| **87** | **国際協力人材育成プログラム** — 2026년도 개설 **0건**(크롤 확인). 앱 칩 없음, 매년 재확인 |

81~87은 **학부가 아닌 学部間共通 구분**이다(2026-10-25 검색폼 `category` 선택지에서 확인, 85·86은 대학원 공통이라 제외).
2026년도 수집 결과: 81 共通外国語 春211/秋215 · 82 資格課程 春322/秋354 · 83 情報関係 春125/秋126 · 84 留学生·国際連携 春75/秋74 · 87 0건.
스킵(요일·교시 없음)은 81에 특히 많다(春 83건 — `English Intensive Course` 등 집중강의).
크롤·적재 모두 학부 코드와 똑같이 `--category 81` / `--dept 81`로 다루고, 앱에서는 `src/data/departments.ts`의 칩으로 노출한다.
(대학원 41~59·71~77, 중고 61·62, その他 D1은 수집 대상 아님)

### 서버 예의

- 요청 간 **1.5초 딜레이**, 실패 시 **최대 3회 지수 백오프** 재시도 (스크립트 내장)
- 페이지당 50과목. 상학부 1개 학기 ≈ 28페이지 (1,376건)
- "검색결과 1000건 초과" 안내문이 뜨지만 **실측상 전 페이지 접근 가능** (2026-07 검증, 분할 불필요)
- 전체 수집(전 학부 × 2학기)은 저속으로 나눠 실행할 것
- User-Agent에 연락처 명시됨

## 2. Firestore 적재 (load-firestore.mjs)

크롤 JSON을 Firebase Admin SDK로 `schools/{schoolDomain}/departments/{deptId}/courses/{courseId}`에 적재.

```bash
# 키 없이 검증만 (Course 타입·id 중복 체크 + 시뮬레이션)
node load-firestore.mjs --file output/courses-12-2026-10.json --dry-run

# 실제 적재 (서비스 계정 키 필요, firebase-admin 별도 설치)
npm install firebase-admin
node load-firestore.mjs --file output/courses-12-2026-10.json --dept 12 --school meiji.ac.jp
```

- `--school` 기본값은 **`meiji.ac.jp`** — 2026-07 태희와 합의로 확정된 schoolDomain
- `--dept` 기본값은 파일명의 category 코드 (예: 12)

> ⚠️ **firebase-admin v14 주의** (2026-07-22 확인): 구 네임스페이스 API
> `admin.credential.cert(...)`는 ESM에서 `undefined`다. 반드시 modular API
> (`firebase-admin/app`의 `initializeApp`/`cert`, `firebase-admin/firestore`의 `getFirestore`)를 쓸 것.

### 전 파일 일괄 적재

```powershell
Get-ChildItem output\courses-*.json | ForEach-Object {
  $dept = ($_.Name -split '-')[1]
  node load-firestore.mjs --file "output/$($_.Name)" --dept $dept
}
```

같은 파일을 다시 적재해도 문서 ID가 같으므로 덮어쓰기(멱등)라 안전하다.

### ⚠️ JSON 레코드 수 ≠ Firestore 문서 수 (정상)

전 학부 JSON 합계는 **20,022 레코드**지만 Firestore 문서는 **19,672개**다. 350건 차이는 버그가 아니다.

`通年` 과목은 春 검색·秋 검색 양쪽 결과에 나오므로 `courses-{dept}-2026-10.json`과
`-20.json` **두 파일 모두에** 春·秋 2건씩 들어간다. 같은 학부 컬렉션에 적재하면
id(`{courseNumber}-{semester}-{day}{period}`)가 같아 덮어쓰기되어 중복이 자연히 제거된다.

학부별 실제 문서 수를 확인하려면 각 학부의 春·秋 파일 id 합집합 크기를 세면 된다.
(예: 政経 JSON 2,597 → 고유 id 2,445 → Firestore 2,445 ✓)

### 적재 시 크롤 JSON과 달라지는 것 (2026-07-21 결정)

크롤 JSON 자체는 그대로 두고, **적재 순간에만** 아래를 적용한다 (재크롤 불필요).

| 항목 | 처리 |
|---|---|
| `confirmCount` | **제거**. 승격 판정은 `courses/{id}/confirms/{uid}` 서브컬렉션의 문서 수로 파생 |
| `nameGrams` | **추가**. 강의명의 2-gram 배열 — 부분일치 검색용 |

> ⚠️ `makeBigrams`는 앱의 `src/utils/ngram.ts`와 **완전히 동일**해야 한다.
> scripts/는 별도 패키지라 import가 불가능해 복제되어 있다. 한쪽만 고치면
> 적재된 gram과 앱이 만드는 검색 gram이 어긋나 **검색이 조용히 0건**이 된다.
> 사양: NFKC → 소문자 → 공백 제거 → 인접 2글자 슬라이딩 → 중복 제거.

검색 흐름: 앱이 `array-contains`로 대표 gram 1개를 매칭 → 클라이언트에서 전문 포함 재필터.

**주의**: 정규화가 공백을 제거하므로 재필터도 반드시 **정규화된 문자열끼리** 비교해야 한다
(`normalize(name).includes(normalize(query))`). 원문끼리 비교하면
`English Communication` 같은 공백 포함 강의명에서 어긋난다.

정규화 후 1글자인 강의명은 2-gram이 0개라 **영영 검색되지 않는다**. dry-run이 건수를 경고한다.

> ⚠️ **서비스 계정 JSON 키는 절대 커밋 금지** (유출 시 DB 전체 권한 탈취).
> `.gitignore`에 `serviceAccount*.json`, `scripts/keys/` 등록됨. 키는 로컬 `scripts/keys/`에만 둘 것.
> 키 발급: Firebase 콘솔 → 프로젝트 설정 → 서비스 계정 → 새 비공개 키 생성

## 다음 할 일

- [x] 상세페이지 크롤로 `credits`·`sourceUrl` 채우기 (`--details`)
- [x] 1000건 제한 검증 → 제한 없음 확인
- [x] `load-firestore.mjs` (dry-run 검증 완료)
- [x] 秋학기·전 학부 수집 — 10학부 × 春·秋 20파일 20,022건 (2026-07-20)
- [x] 실제 Firestore 적재 — 19,672 문서, `count-firestore.mjs`로 전 학부 일치 확인 (2026-10-25)
- [x] 学部間共通(81·82·83·84·87) 수집·적재 (2026-10-25, 건수는 커밋 메시지·DATA-MANUAL §11 참조)
- [ ] 다른 유명 대학 확장 (구조 다름 — 대학별 파서 분리). 절차는 `docs/DATA-MANUAL.md` §13
- [ ] 매년 3~4월: 새 nendo로 재크롤 → dry-run → 적재 → `count-firestore.mjs` (DATA-MANUAL §12)

## 운영 스크립트 (강의 데이터와 무관)

Firestore 운영용. 둘 다 **Admin SDK** 라서 `firestore.rules` 를 타지 않는다.
키는 `scripts/keys/serviceAccount.json` (⚠️ 커밋 금지. `.gitignore` 등록됨).
자세한 설명·주의사항은 각 파일 상단 주석에 있다.

| 파일 | 하는 일 |
|---|---|
| `backfill-post-index.mjs` | 색인 없는 옛 글·봇 글에 검색 색인(`postIndex`)을 만든다. 반복 실행용 |
| `user-stats.mjs` | 가입자·활동 통계(읽기 전용). 가입(게스트/등록)·최근 1·7·30일 신규와 활동·학교 선택·시간표·친구·글 쓴 사람 수를 **합계만** 낸다 — 이메일·uid·닉네임은 출력하지 않고, 3명 미만인 학교는 묶는다. `--json` 으로 숫자만 |
| `recount-counters.mjs` | 투고·댓글의 좋아요 수·댓글 수를 실제 문서 수로 다시 센다. **기본은 점검 전용**, 고치려면 `--write` ([SECURITY-1.1 §7](../docs/SECURITY-1.1.md) 의 카운터 하한 0 선행 작업) |

```bash
node recount-counters.mjs                 # 점검만
node recount-counters.mjs --write         # 어긋난 것만 고침 → 끝나고 한 번 더 점검
```

## 백업·복구 (강의 데이터와 무관)

| 스크립트 | 하는 일 |
|---|---|
| `backup-firestore.mjs` | Firestore 덤프·복구. **Spark 는 자동 백업도 PITR 도 없다.** 절차·주기·사고 대응은 [docs/BACKUP.md](../docs/BACKUP.md) |

```bash
node backup-firestore.mjs --estimate   # 읽기 몇 건 드는지 (거의 공짜)
```

```bash
node backup-firestore.mjs              # 덤프 → 저장소 밖 ../ichi-backup/<시각>/
```

⚠️ 덤프에는 이메일·쪽지 본문·초대 토큰이 평문으로 들어 있다. 저장소 안에 두거나 공유하지 말 것.

## 심사용 데모 계정 정리 (demo-review-reset.mjs)

스토어 심사 제출 전에 데모 계정(`ichidemo1~4@example.com`)을 「처음 상태」로 맞춘다 — [docs/STORE-1.1.0.md §3·§6](../docs/STORE-1.1.0.md).
`ocrUsage`(시간표 읽기 기록)는 규칙에 match 가 없어 Admin SDK 로만 보인다. 데모 계정 외에는 건드리지 않는다(이메일 가드).

```bash
node demo-review-reset.mjs                            # 상태만: 학기별 과목 수 · 시간표 읽기 기록
node demo-review-reset.mjs --clear-timetable 2026-秋  # 그 학기 시간표 비우기 → 홈에 읽기 버튼이 보인다
node demo-review-reset.mjs --reset-ocr                # 읽기 기록 삭제 → 심사원이 다시 1회 쓸 수 있다(리젝 → 재제출 전)
```
