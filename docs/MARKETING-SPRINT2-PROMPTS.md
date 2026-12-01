# 2차 Higgsfield 스프린트 — Cowork 프롬프트 모음

계획은 [MARKETING-VIDEO-PLAN.md](MARKETING-VIDEO-PLAN.md) §8 「2차 스프린트 계획」. 이 파일은 **Cowork에 그대로 붙여 넣는 글**만 모은다.
공통 블록(STYLE·CAST)은 묶음마다 똑같이 써야 얼굴·분위기가 이어진다 — 2차 묶음부터도 여기서 복사할 것.

- 준비물 폴더: `ichi/higgsfield/input/` — `drama_ep1_ref.mp4`(1화 장면) · `bear.png`(마스코트) · `me.jpg`(준희 얼굴, 정면·밝은 곳) · `dance.mp4`(직접 찍은 춤, 있으면)
- 결과 폴더: `ichi/higgsfield/sprint2/` (`higgsfield/` 는 .gitignore — 커밋 안 됨)

## 1차 묶음 (12개 ≈ 13시간) — 캐스트 시트 + 「彼氏の3限」 3~5화 + 춤 시험 2

```text
Higgsfield 커넥터로 영상 12개를 순서대로 만들어 줘. 중간에 나한테 묻지 말고 끝까지 진행해.

■ 규칙
- 모델: Seedance 2.5 / 세로 9:16 / 720p / 오디오 켬 / 길이는 각 항목에 적힌 대로
- 🔴 무제한(unlimited) 생성만 사용. 크레딧이 1이라도 차감되는 생성은 하지 말고, 그 항목은 건너뛴 뒤 마지막 보고에 적어 줘
- 한 번에 하나씩. 하나가 끝나면 바로 다음 것을 넣어서 대기열을 비우지 마
- 실패(nsfw / ip_detected / error)하면 같은 프롬프트로 딱 한 번만 다시. 또 실패하면 건너뛰기
- 끝난 영상은 ichi/higgsfield/sprint2/ 에 s2_01.mp4 ~ s2_12.mp4 이름으로 저장
- ichi/higgsfield/sprint2/log.md 에 항목마다 한 줄씩 기록: 번호 / job id / 결과 영상 URL / 상태 / 크레딧 차감(0이어야 함)
- 입력 파일은 ichi/higgsfield/input/ 에 있어: drama_ep1_ref.mp4, bear.png, me.jpg, dance.mp4 (없는 파일이 있으면 그 파일을 쓰는 항목만 건너뛰기)

■ 참조(reference) 규칙
- 1번: drama_ep1_ref.mp4 를 참조 영상으로 올려서 사용
- 2~10번: 1번의 결과 영상을 참조로 사용. 참조를 2개 넣을 수 있으면 drama_ep1_ref.mp4 도 같이. 1번이 두 번 다 실패하면 drama_ep1_ref.mp4 만 참조로 쓰고 계속 진행
- 2~10번 프롬프트는 맨 앞에 아래 [STYLE]과 [CAST]를 그대로 붙이고, 그 뒤에 각 항목의 SHOT을 붙여서 만들어

[STYLE]
Vertical 9:16 Japanese university campus drama, realistic live-action, cinematic shallow depth of field, natural light, handheld close-ups. Same faces, hair, outfits and overall look as the reference video. 4 shots of about 5 seconds each, hard cuts between shots. Characters speak the Japanese lines exactly as written, natural young Tokyo speech, clear lip sync, one speaker at a time. Quiet tense background music at low volume. No on-screen text, no subtitles, no captions, no speech bubbles, no logos, no watermarks. Phone screens are never readable (show the back of the phone or only its glow). All characters are adult university students aged 20 or older in casual everyday clothes, never school uniforms.

[CAST]
MIO: woman, 20, long straight dark hair, cream knit sweater. The heroine.
SHUN: man, 21, tall, styled black hair, black jacket. Mio's boyfriend.
RINA: woman, 20, short bob hair, red cardigan. Mio's friend.
KAITO: man, 21, soft brown hair, grey coat, quiet and gentle.
YUI: woman, 20, long light-brown wavy hair, pink cardigan, bright and cheerful.
Keep every character's face, hair and outfit identical in every shot.

────────────────────────
1) 캐스트 시트 (20초) — 참조: drama_ep1_ref.mp4
[STYLE] + [CAST] +
SHOT 1: Campus courtyard, daytime. MIO, SHUN and RINA from the reference video stand side by side facing the camera, medium shot, slow push-in.
SHOT 2: By the library wall. KAITO alone, looks up from his phone to the camera, small shy nod. Slow quarter orbit showing his face from front and three-quarter view. He says: 「カイトです。」
SHOT 3: Campus path. YUI walks toward the camera, waves with a bright smile. She says: 「ユイです！」
SHOT 4: All five stand in a row in the courtyard, medium-wide shot, left to right: KAITO, RINA, MIO, SHUN, YUI. The camera pans slowly across their faces.

2) 3화-1 (20초)
SHOT 1: Evening, campus corridor by the windows. Close-up of RINA on a phone call, angry whisper: 「もう1人って、誰？」
SHOT 2: Outside under a tree, SHUN with his phone to his ear. He says nothing, looks away, and hangs up. Only ambient sound.
SHOT 3: Next day, bright hallway. MIO and RINA come face to face and both stop. Tense silence, other students pass by out of focus.
SHOT 4: Close-up of RINA, eyes down, then looking at MIO: 「…私も、騙されてた。」 Cut to MIO's eyes widening.

3) 3화-2 (20초)
SHOT 1: University cafeteria. MIO and RINA sit across from each other, food untouched. RINA says: 「一回、ちゃんと話そう。」
SHOT 2: At the cafeteria entrance behind them, SHUN walks in with YUI holding his arm, both laughing.
SHOT 3: YUI stops at their table, cheerful, and asks MIO and RINA: 「先輩の彼女って、私ですよね？」
SHOT 4: MIO and RINA stand up at the same moment. Close-up of SHUN frozen, eyes darting.

4) 3화-3 (20초)
SHOT 1: Campus courtyard. SHUN is cornered, hands half raised: 「時間割バラバラだから、バレないと思って…」
SHOT 2: MIO raises her phone (we see only the back of the phone), calm and cold: 「全部、重ねてみた。」
SHOT 3: MIO, RINA and YUI turn and walk away together. SHUN reaches out after them: 「…待って！」
SHOT 4: Dusk. MIO sits alone on a bench. KAITO sits down next to her and says quietly: 「なんで俺が知ってたか、聞かないの？」

5) 4화-1 (20초)
SHOT 1: The same bench at dusk. MIO turns to KAITO: 「…なんで、知ってたの？」
SHOT 2: KAITO silently holds his phone out to her. The screen is not visible, only its glow on MIO's face.
SHOT 3: Close-up of MIO, shocked: 「あの匿名の書き込み…カイトだったの？」
SHOT 4: KAITO looks down: 「ずっと、言えなかった。」

6) 4화-2 (20초)
SHOT 1: Flashback, slightly faded warm color. A lecture hall. KAITO sits a few rows back, watching MIO laugh with SHUN near the front.
SHOT 2: Night. KAITO alone in a dim room, face lit by his phone, typing, hesitates, then presses send. No dialogue.
SHOT 3: Back on the bench at dusk, normal color. MIO gives a small sad smile: 「…ありがとう。」
SHOT 4: Far away behind a pillar, RINA watches the two of them coldly with her arms crossed, then turns away.

7) 4화-3 (20초)
SHOT 1: Next morning, outdoor campus stairs. RINA catches MIO by the sleeve: 「カイトのこと、信じない方がいいよ。」
SHOT 2: MIO frowns: 「どういう意味？」
SHOT 3: Close-up of RINA: 「ユイをシュンに紹介したの、カイトだよ。」
SHOT 4: Across the courtyard KAITO smiles and waves at MIO. MIO stands frozen and does not wave back.

8) 5화-1 (20초)
SHOT 1: A windy rooftop terrace of a campus building. MIO confronts KAITO: 「ユイを紹介したって、本当？」
SHOT 2: KAITO, after a pause: 「…本当。」
SHOT 3: KAITO takes one step closer: 「シュンがどんな奴か、ミオに見せたかった。」
SHOT 4: MIO steps back, cold: 「それ、私のため？自分のためでしょ。」 She walks away.

9) 5화-2 (20초)
SHOT 1: An indoor stairwell. YUI sits alone on the steps, eyes wet: 「私、本気だったのに。」
SHOT 2: KAITO comes down the stairs. YUI stands up and glares at him: 「利用したくせに。」
SHOT 3: YUI walks past him. KAITO is left alone, leans on the wall and covers his face with one hand.
SHOT 4: At the bottom of the stairs, SHUN leans on the railing, watching, and smirks.

10) 5화-3 (20초)
SHOT 1: Campus gate in the evening. SHUN blocks MIO's way: 「俺だけが悪者？」
SHOT 2: MIO, not looking at him: 「どいて。」
SHOT 3: SHUN leans in, low voice: 「リナとカイト、元恋人だって知ってた？」
SHOT 4: MIO freezes. Behind her, RINA and KAITO stand apart from each other, both looking at her. All four are in frame. Hold on MIO's face.

────────────────────────
11) 춤 시험 A — 내 얼굴 (15초, 컷 없는 1숏) — 참조: me.jpg (+ dance.mp4 가 있으면 동작 참조로 같이)
※ [STYLE]/[CAST]는 붙이지 마. me.jpg 가 없으면 건너뛰기
Vertical 9:16, realistic live-action, one continuous shot, static tripod camera at chest height. The young man from the reference photo (keep his face, hair and build exactly) wears an oversized grey hoodie, wide black pants and white sneakers. He performs an energetic, clean K-pop style dance facing the camera in a sunny Japanese university courtyard. Full body from head to toe always in frame. Sharp arm moves, quick footwork, one spin, and a final pose pointing at the camera with a smile. A few students pass by in the blurred background. Upbeat instrumental dance beat, no vocals. No on-screen text, no subtitles, no logos.
(dance.mp4 가 있으면 끝에 추가: Follow the choreography and tempo of the reference dance video.)

12) 춤 시험 B — 마스코트 곰 (15초, 컷 없는 1숏) — 참조: bear.png
※ [STYLE]/[CAST]는 붙이지 마
Vertical 9:16, one continuous shot, static camera. The bear mascot from the reference image as a soft 3D animated character (same colors, same face design, same proportions) does a cute, simple dance on a green campus lawn with trees: bouncing side to side, waving both arms, one spin, and a final pose with both arms up. Two or three adult university students in the background clap along, slightly out of focus. Bright cheerful daylight. Upbeat instrumental beat, no vocals. No on-screen text, no subtitles, no logos.

■ 다 끝나면
번호 / 상태(성공·재시도 후 성공·건너뜀) / 크레딧 차감 / 결과 URL 을 표로 보고해 줘.
```

## 조립 메모 (Claude Code 쪽)

- 3화 = 2·3·4번, 4화 = 5·6·7번, 5화 = 8·9·10번. 화마다 제목 카드 + 「次回」 예고 + 끝 화면(기존 `a_d_*`)을 붙인다
- 앱은 소품으로만: 3화-3 「全部、重ねてみた。」 뒤에 시간표 겹쳐 보기 화면, 4화-1 뒤에 익명 게시판 화면을 1~2초 끼운다
- 5화 예고 문구 후보: 「元恋人。——じゃあ、誰が嘘をついてる？」
