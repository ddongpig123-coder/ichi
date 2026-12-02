# ストア掲載文 / 스토어 리스팅 문안 (v1.0.0)

> 内部ブランド・コード・規約は `ichi` のまま。**ストア表示名のみ** `大学の森 - 大学生の時間割・卒業単位`。
> 名前は「卒業単位」を前に出す — 時間割アプリは Penmark・すごい時間割が先行しており、
> 卒業単位の自動計算は汎用アプリにほぼ無い空き地だから。
> App Store Connect / Google Play Console の各フィールドにそのまま貼れる形。文字数はストア上限に調整済み。
> 정본=일본어(1차 시장), 한국어 병기. **과장 금지·실기능 기준.** 제출 전 스크린샷과 최종 대조.

---

## 0. 基本情報 / 기본 정보

| 項目 | 値 |
|---|---|
| App name (표시명) | **大学の森 - 大学生の時間割・卒業単位** |
| Bundle ID / Package | `jp.timetable.app` |
| Primary category | Education（教育） |
| Secondary category | Social Networking（ソーシャル） |
| Primary language | 日本語 (ja) |
| Additional language | 한국어 (ko) |
| Age rating | **13+ (Apple, 2025年新設問)** / Teen〜Mature (Google) ※回答表は STORE-CHECKLIST §5 |
| Price | 無料 (Free) |
| Support URL | `https://ddongpig123-coder.github.io/ichi/support.html` |
| Marketing URL | `https://ddongpig123-coder.github.io/ichi/` or 省略可 |
| Privacy Policy URL | `https://ddongpig123-coder.github.io/ichi/privacy.html` |
| Terms URL (EULA) | `https://ddongpig123-coder.github.io/ichi/terms.html` |

---

## 1. iOS — App Store Connect

### App Name（30字以内）
```
大学の森 - 大学生の時間割・卒業単位
```

### Subtitle（30字以内）
```
卒業単位を自動計算・友達と時間割共有
```

### Promotional Text（170字以内・審査なしで随時変更可）
```
新学期は 大学の森 で。時間割を作って友達と重ねる、2万件超の講義データで履修選び、学部別の卒業要件チェック（参考）、学校の匿名掲示板と全国の留学生ラウンジ。登録なしのゲストですぐ始められます。
```

### Description（4000字以内）
```
大学の森 は、日本の大学生・留学生のための「卒業単位＋時間割」アプリです。
卒業に必要な単位の計算から時間割づくり、履修相談まで、大学生活をまるごとサポートします。

■ 時間割 × 友達
・講義を検索してワンタップで時間割に追加
・友達と時間割を共有し、「一緒に受けている講義」を自動でハイライト
・公開範囲は「非公開／友達のみ」から選べて安心

■ 講義さがし・レビュー
・2万件を超える講義データから検索（講義名・教授名、中間一致対応）
・星評価とタグ（単位の取りやすさ・出席確認・留学生フレンドリー等）で講義レビューを確認
・シラバス情報と評価をまとめて講義詳細でチェック

■ つながる・相談する
・学校ごとの匿名掲示板（自由／質問／サークル／教科書ゆずり など）
・質問板はベストアンサーとカテゴリ付き。知りたいことがすぐ見つかる
・全国の留学生ラウンジ（ビザ／アルバイト／住まい／売買／就活）
・気になる相手とメッセージ

■ 卒業要件チェック（参考）
・区分別に不足している単位を診断し、これから履修できる科目の目安も表示
・明治大学 全10学部に対応（学部・学科・入学年度を選んで診断）。一部学部は科目配当まで対応
※参考用です。単位・卒業の可否は必ず大学の公式情報でご確認ください。

■ 安心して使える設計
・登録なしのゲストですぐに利用開始。あとからメール等でデータを引き継げます
・大学メール認証で「認証バッジ」を付与
・通報・ブロック機能を標準搭載。運営は通報を原則24時間以内に確認します

※本アプリは各大学の公式アプリではありません。単位・卒業可否など重要な情報は必ず大学の公式情報でご確認ください。
```

### Keywords（100字・カンマ区切り・スペース入れない）— 2026-10-24 改訂
> ⚠️ 大学名（明治 等）はキーワードにも入れない。他者の商標であり 5.2.1 のリジェクト事由になりうる。
> 10校分は 100 字に収まらないので、校名戦略は 1.1 以降に別途検討。
> 名前・サブタイトルに既にある語（時間割／卒業単位／友達）は索引済みなので外し、表記ゆれ（時間割り・卒単）と
> 日本ストアを使う韓国人学生向けの韓国語（시간표・졸업・학점）を入れた。
> キーワードは**バージョン単位**。承認後に変えるには新バージョンの審査が必要（随時変更できるのは Promotional Text のみ）。
```
単位計算,大学,講義,シラバス,履修,卒業要件,掲示板,質問,サークル,留学生,教科書,授業,単位,口コミ,評価,新入生,履修登録,時間割り,卒単,空きコマ,学部,시간표,졸업,학점
```
（91 字）

### Keywords — 🆕 1.1.1 案（2026-12-01）
> 1.1.1 を ASC で新バージョンとして作るときに差し替える（キーワードは新バージョン提出時しか変えられない）。
> **実測**（スプレッドシート「大学の森 스토어 리포트」・11/25〜29）: 「卒業単位」1〜2位 / 「時間割 大学」69〜139位 / 「時間割」200位外。
> 「時間割」単体は大手アプリが強いので、**学生が実際に打つ組み合わせ語**と新機能（ウィジェット・写真・交換留学）で拾う方針。
> 検索ボリュームはこちらでは測れない（Apple Search Ads の「人気度」で見られる）。差し替え後 2〜3 週、スプレッドシートの順位で効果を見る。
```
単位計算,楽単,GPA,履修,履修登録,卒業要件,シラバス,講義,授業,口コミ,評価,掲示板,質問,サークル,留学生,交換留学,教科書,新入生,ウィジェット,時間割表,空きコマ,시간표,졸업,학점
```
（98 字）
- 抜いた語: `大学`・`単位`（名前「大学の森 - 大学生の時間割・卒業単位」に既にある）、`学部`（単独で検索されにくい）、`時間割り`・`卒単`（表記ゆれ。字数を新しい語に回す）
- 足した語: `楽単`（講義の口コミ・星の平均で探す学生が多い語）、`GPA`（プロフィールの学業情報）、`交換留学`（11/30 海外大学）、`ウィジェット`（「時間割 ウィジェット」で探す人向け — 1.1.0 から入っている）、`時間割表`
- 大学名は引き続き入れない（5.2.1 商標）
- English (U.S.) 側も差し替え: `timetable,schedule,university,credits,graduation,syllabus,course,student,japan,widget,GPA,대학,강의`（95 chars。`class`・`수업` を外して `widget`・`GPA`）

### What's New（v1.0.0）
```
大学の森 初回リリースです。時間割・友達との重ね表示・講義さがし・学部別の卒業要件チェック（参考）・匿名掲示板・留学生ラウンジを搭載。ご意見をお待ちしています。
```

---

## 2. Android — Google Play Console

### アプリ名（30字以内）
```
大学の森 - 大学生の時間割・卒業単位
```

### 簡単な説明 / Short description（80字以内）
```
卒業に必要な単位を自動で計算。友達と時間割を共有し、講義の評判や学内掲示板もひとつに。
```

### 詳細な説明 / Full description（4000字以内）
※ iOS Description と同一（上記をそのまま使用）。

---

## 3. 한국어 (ko) — 보조 언어용

### 앱 이름
```
대학의 숲 - 대학생 시간표·졸업학점
```

### 부제
```
졸업학점 자동 계산·친구와 시간표 공유
```

### 소개
```
대학의 숲은 일본 대학생·유학생을 위한 「졸업학점 + 시간표」 앱입니다.
졸업에 필요한 학점 계산부터 시간표 만들기, 수강 상담까지 대학 생활을 통째로 지원합니다.

■ 시간표 × 친구
· 강의를 검색해 원탭으로 시간표에 추가
· 친구와 시간표 공유, "함께 듣는 강의"를 자동 하이라이트
· 공개 범위는 「비공개 / 친구만」에서 선택

■ 강의 검색·리뷰
· 2만 건 이상의 강의 데이터에서 검색(강의명·교수명, 중간 일치 지원)
· 별점과 태그(학점 난이도·출석 확인·유학생 친화 등)로 강의 리뷰 확인
· 시라버스 정보와 평점을 강의 상세에서 한눈에

■ 커뮤니티
· 학교별 익명 게시판(자유/질문/동아리/교과서 물려받기 등)
· 질문판은 베스트 답변·카테고리 지원으로 궁금한 걸 바로 찾기
· 전국 유학생 라운지(비자/아르바이트/주거/거래/취업)
· 관심 있는 상대와 쪽지

■ 졸업요건 체크(참고)
· 영역별 부족 단위를 진단하고, 앞으로 담을 수 있는 과목 목안도 표시
· 메이지대학 전 10학부 지원(학부·학과·입학년도 선택). 일부 학부는 과목 배당까지 대응
※ 참고용입니다. 단위·졸업 가부는 반드시 대학 공식 정보에서 확인하세요.

■ 안심 설계
· 등록 없이 게스트로 바로 시작. 이후 이메일 등으로 데이터 인계 가능
· 대학 메일 인증으로 "인증 배지" 부여
· 신고·차단 기능. 운영은 신고를 원칙 24시간 이내 확인

※ 본 앱은 각 대학 공식 앱이 아닙니다. 단위·졸업 가부 등 중요한 정보는 반드시 대학 공식 정보에서 확인하세요.
```

### 키워드（100자·쉼표 구분·띄어쓰기 없음）
> 한국 스토어(KOR)에서만 색인됨(일본 스토어는 일본어 + English (U.S.)만 색인). 이름·부제에 있는 시간표·졸업학점·친구는 제외.
```
학점계산,졸업요건,대학,강의,수업,강의평,게시판,질문,동아리,유학생,일본,일본유학,교과서,신입생,수강신청,강의계획서,공강,대학생활,일본대학,시라버스,학점,졸업
```
（88자）

---

## 3b. English (U.S.) — 일본 스토어 추가 색인용 (2026-10-24 추가)

> Apple 표: Japan 스토어는 **Japanese + English (U.S.)** 두 로컬라이즈의 메타데이터를 색인한다.
> 즉 en-US 로컬라이즈를 추가하면 **일본 스토어에서 키워드 100자를 더** 쓸 수 있다. 스크린샷은 안 올리면 일본어 것이 자동 사용됨.
> 앱 UI에 영어는 없지만 스토어 로컬라이즈와 UI 언어 일치는 요구되지 않는다.

### Name（30）
```
大学の森 - University Timetable
```
### Subtitle（30）
```
Credits, timetable & friends
```
### Keywords（100）
```
timetable,schedule,university,credits,graduation,syllabus,class,course,student,japan,대학,강의,수업,유학생
```
（97 chars）
### Description
```
大学の森 (Daigaku no Mori) is a "graduation credits + timetable" app for university students and international students in Japan.

■ Timetable × Friends
- Search courses and add them to your timetable in one tap
- Share your timetable with friends; courses you take together are highlighted automatically
- Visibility is your choice: private, or friends only

■ Find courses & reviews
- Search over 20,000 courses by course name or instructor (partial match supported)
- Check star ratings and tags (easy credits, attendance checks, international-student friendly, etc.)
- Syllabus info and ratings in one course detail screen

■ Community
- Anonymous boards per university (free talk, questions, clubs, textbook hand-me-downs, etc.)
- Question board with best answers and categories
- Nationwide lounge for international students (visa, part-time jobs, housing, trading, careers)
- Direct messages

■ Graduation requirement checker (reference)
- Diagnoses missing credits by category and lists candidate courses you can still take
- Covers all 10 faculties of Meiji University (select faculty, department and admission year)
※ For reference only. Always confirm credits and graduation eligibility with your university's official information.

■ Safe by design
- Start right away as a guest, no sign-up needed; link an email later to keep your data
- "Verified" badge via university email verification
- Report and block features; reports are reviewed within 24 hours as a rule

※ This app is not an official app of any university and is not affiliated with or endorsed by any university.
```
### What's New (1.0.0)
```
First release.
```

---

## 4. 심사 대비 메모 (審査ノート)

App Store Connect の「App Review Information > Notes」に記入する内容（英語推奨）:

```
This is a community app for university students in Japan (timetable, course
reviews, boards, DMs, study-abroad lounge).

DEMO ACCOUNT
  Email:    ichidemo1@example.com
  Password: (심사노트 입력창에 직접 기입 — 이 파일에는 적지 않는다)

- Most of the app can be browsed as an anonymous guest without signing up.
  The demo account is only needed for features that require an account
  (friends, DMs, writing reviews, graduation checker).
- User-generated content is moderated: every post/comment/message can be
  reported and users can be blocked. Reports are reviewed within ~24h and
  actioned (in-app 通報/ブロック). Hard delete is disabled; removed content
  is flagged server-side.
- Auth in this version: anonymous guest and email/password ONLY.
  No third-party / social sign-in is offered in 1.0.
- Account deletion is available in the app: Profile > Account > Delete account
  (re-authentication with the password, then the account and profile data are
  deleted). Posts/comments stay stored in anonymized form for legal
  record-keeping, as stated in the privacy policy.
- The graduation-requirement checker is a reference tool only, clearly
  labeled "参考" with a disclaimer to verify with the university. It covers
  all 10 faculties of Meiji University (zone-level shortfall diagnosis;
  some faculties include per-course guidance). Credit records are stored
  only on the device, never on our servers.
- This app is NOT affiliated with, endorsed by, or operated by any university.
  University and faculty names appear only so that students can select their
  own curriculum. We do not claim any partnership with these institutions.
- Course data comes from the university's public syllabus pages. The app
  does not log in to, or scrape, any university system on the user's behalf.
- The "お試し" badge on the graduation checker means the underlying data
  currently covers a subset of faculties. The app is completely free and
  there is no paid tier or locked content.
- Free app. No in-app purchases, no ads, no tracking (ATT not required).
- UI language is Japanese, with Korean available in settings.
```

> ⚠️ **"Auth" 줄 주의**: 1.0은 외부 로그인(Microsoft/Google/X/LINE)을 **숨겼습니다**(심사지침 4.8 —
> 제3자 로그인을 노출하면 Sign in with Apple 병설이 필수). 심사노트에 외부 로그인이 있다고 쓰면
> 없는 기능으로 리젝 사유를 자초합니다. 2.0에서 되살릴 때 이 줄도 같이 고칠 것.

### 데모 계정 (시드 스크립트로 생성)
> ✅ **2026-10-24 생성 완료** (`ichidemo1~4`, 준희 로컬에서 시드 4/4 성공). 아래는 재생성 절차.

```
Email:    ichidemo1@example.com
Password: (.env 의 TEST_ACCOUNT_PASSWORD 값)
비고: 게스트로도 대부분 열람 가능. 데모 계정은 로그인 필요 기능(친구·쪽지·리뷰 작성) 확인용.
```
생성 방법 — `.env` 에 `TEST_ACCOUNT_PASSWORD=...` 한 줄 추가 후:
```sh
node scripts/seed-test-accounts.mjs      # ichidemo1~4 + 봄·가을 시간표
node scripts/verify-test-accounts.mjs    # 읽기 확인
```
`ichidemo1`(商学部)과 `ichidemo2`는 **月1·火2를 공유**하도록 짜여 있어, 앱에서 서로 친구 추가하면
시간표 겹침 스크린샷을 바로 찍을 수 있다(친구 관계는 스크립트가 만들지 않음 — 앱에서 1회 수동).

> ⚠️ 데모 계정 비번은 이 파일에 **커밋하지 말 것**(`.env` 와 심사 노트 입력창에만).
> `@example.com` 은 메일 수신이 안 되는 예약 도메인이지만, 이 앱은 메일 인증 없이 로그인되므로 심사에 문제없다.

---

## 5. 자산·확인 메모

- **스크린샷**(사용자 촬영): ①시간표+친구 겹침 ②강의검색·리뷰 ③질문게시판(受付中/ベストアンサー) ④졸업요건 마술사(학부 선택·부족영역) ⑤라운지/쪽지. 일/한 2세트 권장.
- **연령 등급**: Apple은 2025년 설문 개편으로 17+ 폐지(4+/9+/13+/16+/18+). 소셜 미디어=예 → **13+**. 회답표는 STORE-CHECKLIST §5.
- **개인정보 라벨·제출 절차**: [STORE-CHECKLIST.md](STORE-CHECKLIST.md) 참조.
- **미검증**: 소셜 로그인(콘솔 설정 후), 스크린샷과 실제 화면 문구 일치.
