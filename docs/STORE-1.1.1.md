# 1.1.1 제출 — 복사해서 붙여 넣는 문구 모음 (2026-12-02)

순서·이유는 [RELEASE-PLAN §4-3](RELEASE-PLAN-2026-12.md). 여기는 **붙여 넣을 글만** 모았다.

---

## A. App Store Connect — 버전 1.1.1

### A-1. 이 버전의 새로운 기능 (언어마다 따로)

**日本語**
```
・掲示板・メッセージに写真を添付できるように
・時間割を「自動で組む」をリニューアル（必修科目の提案・時間割スコア）
・授業の情報にキャンパスを表示
・商学部以外の学部も、時間割の科目から卒業要件の「取得済」を記録
・対応大学を69校＋海外大学（交換留学生）に拡大
・講義検索：曜日・時限から探す／同じ授業の友達／星の平均／先生の名前でも検索
・時間割は長押しで×をタップしてまとめて削除
・友達の時間割を大きく表示
・はじめての方へ：友達の招待をかんたんに
```

**한국어**
```
・게시판·쪽지에 사진 첨부
・시간표 「자동 편성」 새 단장 (필수 과목 제안 · 시간표 점수)
・수업 정보에 캠퍼스 표시
・상학부 외 학부도 시간표 과목으로 졸업요건 「取得済」 기록
・지원 대학 69곳 + 해외 대학(교환학생)으로 확대
・강의 검색: 요일·교시로 찾기 / 같은 수업 듣는 친구 / 별점 평균 / 교수 이름으로 검색
・시간표 길게 눌러 × 로 삭제
・친구 시간표 크게 보기
・처음 쓰는 분: 친구 초대를 더 쉽게
```

**English (U.S.)**
```
- Attach photos to posts and messages
- Redesigned "Build my timetable" (required-course suggestions, timetable score)
- Campus shown in class info
- Graduation credits from your timetable for every faculty
- 69 universities + overseas exchange students
- Course search by day & period, friends in the same class, average ratings, instructor names
- Long-press to delete classes
- Larger friend timetables
- Easier friend invites for new users
```

### A-2. 키워드 (일본어·영어만 교체. 한국어는 그대로)

**日本語** (98자)
```
単位計算,楽単,GPA,履修,履修登録,卒業要件,シラバス,講義,授業,口コミ,評価,掲示板,質問,サークル,留学生,交換留学,教科書,新入生,ウィジェット,時間割表,空きコマ,시간표,졸업,학점
```

**English (U.S.)** (95자)
```
timetable,schedule,university,credits,graduation,syllabus,course,student,japan,widget,GPA,대학,강의
```

### A-3. 앱 심사 정보 → 메모 (기존 글 **맨 끝에 한 줄 추가**)
```
Users with a registered account can attach photos to posts and messages. Photos are covered by the same report and block tools as text (a report keeps a copy of the photo paths), and guest accounts cannot upload photos.
```

### A-4. 버전 출시
**「이 버전을 수동으로 출시」** 추천 — 승인 뒤 출시하는 날에 Claude 와 같이 「새 버전 안내 → 마지막 OTA → app.json 1.1.1」을 바로 이어서 하기 위해(RELEASE-PLAN §4-2).

---

## B. Google Play — 프로덕션 새 버전 출시 노트 (그대로 한 칸에 붙여 넣기)
```
<ja-JP>
・掲示板・メッセージに写真を添付できるように
・時間割を「自動で組む」をリニューアル（必修科目の提案・時間割スコア）
・授業の情報にキャンパスを表示
・商学部以外の学部も、時間割の科目から卒業要件の「取得済」を記録
・対応大学を69校＋海外大学（交換留学生）に拡大
・講義検索：曜日・時限から探す／同じ授業の友達／星の平均／先生の名前でも検索
・時間割は長押しで×をタップしてまとめて削除
・友達の時間割を大きく表示
・はじめての方へ：友達の招待をかんたんに
</ja-JP>
<ko-KR>
・게시판·쪽지에 사진 첨부
・시간표 「자동 편성」 새 단장 (필수 과목 제안 · 시간표 점수)
・수업 정보에 캠퍼스 표시
・상학부 외 학부도 시간표 과목으로 졸업요건 「取得済」 기록
・지원 대학 69곳 + 해외 대학(교환학생)으로 확대
・강의 검색: 요일·교시로 찾기 / 같은 수업 듣는 친구 / 별점 평균 / 교수 이름으로 검색
・시간표 길게 눌러 × 로 삭제
・친구 시간표 크게 보기
・처음 쓰는 분: 친구 초대를 더 쉽게
</ko-KR>
<en-US>
- Attach photos to posts and messages
- Redesigned "Build my timetable" (required-course suggestions, timetable score)
- Campus shown in class info
- Graduation credits from your timetable for every faculty
- 69 universities + overseas exchange students
- Course search by day & period, friends in the same class, average ratings, instructor names
- Long-press to delete classes
- Larger friend timetables
- Easier friend invites for new users
</en-US>
```
데이터 보안: 바꿀 것 없음(「사진」은 1.1.0 때 이미 신고 — 12/01 확인).
