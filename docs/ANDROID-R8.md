# Android R8(코드 최적화·난독화) — N6

> 2026-12-12 · Play Console 「DEX 코드 최적화 기준 미달」 경고(난독화 1%) 대응. **해결 기한 2027-02.**
> 이 설정은 **새 스토어 빌드에만** 들어간다(OTA 로는 못 나간다). 다음 안드로이드 빌드(1.2.0)에 싣는다.

> 🔴 **2026-12-26: R8 을 다시 껐다(`enableMinifyInReleaseBuilds: false`, #195).** R8 을 켠 1.2.0 시험 APK(`68ef352`)에서
> 「글 게시 → 화면 전체가 하얗게 됨, 다시 켜면 글은 있음」(12/24 태희 폰). 1.1.1 과의 네이티브 차이가 R8 과 `expo-store-review` 뿐이라
> R8 을 의심하지만 **확정은 아니다**(재현 기기가 없었다 · 아이폰 1.2.0 은 정상). 다시 켜려면 안드로이드 실기기에서 §3 체크리스트를 먼저 통과시킬 것.
> Play 경고 기한은 2027-02 — 그 전에 실기기로 다시 시도한다.

## 1. 무엇을 바꿨나
| 파일 | 변경 | 이유 |
|---|---|---|
| `package.json` | `expo-build-properties ~57.0.24` 추가 | Expo SDK 57 에서 R8 을 켜는 공식 방법(docs.expo.dev/versions/v57.0.0/sdk/build-properties) |
| `app.json` plugins | `android.enableMinifyInReleaseBuilds: true` | release 빌드에 R8 을 켠다. Play 경고가 보는 것은 이 코드(DEX) 최적화 |
| `eas.json` production(→ beta·release 도 상속) | `android.buildArtifactPaths` 에 `mapping.txt` | EAS 빌드 페이지에서 매핑 파일을 내려받아 Play 에 올리기 위해 |

**일부러 안 켠 것**
- `enableShrinkResourcesInReleaseBuilds`(안 쓰는 리소스 삭제): React Native 는 앱 안 그림을 이름으로 찾아 쓰기 때문에
  잘못 지워질 위험이 있다. Play 경고와 관계없고, 줄어드는 용량도 작다 → 끈 채로 둔다.
- `extraProguardRules`(keep 규칙 추가): **이 앱의 Firebase 는 JavaScript SDK(`firebase` 패키지)** 라 자바 쪽 Firebase 코드가 없다
  → Firebase 용 keep 규칙이 필요 없다. React Native·Expo 모듈·reanimated·푸시(FCM)는 각 라이브러리가 자기 규칙을 같이 싣고 온다.
  실기기 확인에서 깨지는 곳이 나오면 그때 그 클래스만 keep 으로 추가한다(넓게 keep 하면 최적화율이 다시 떨어진다).

## 2. 머지 후 할 일 (준희)
1. `npm install` — 🔴 **이걸 안 하면 `npm run ota` 가 설정 읽기에서 멈춘다**(app.json 에 새 플러그인 이름이 들어갔기 때문)
2. 실기기용 시험 APK: `eas build -p android --profile preview` (release 빌드라 R8 이 켜진 상태로 확인된다)
3. 아래 §3 체크리스트를 폰에서 확인
4. 문제 없으면 1.2.0 스토어 빌드에 그대로 포함

## 3. 실기기 체크리스트 (R8 켠 APK)
R8 이 깨뜨리는 것은 「앱이 켜지자마자 꺼짐」 또는 「특정 기능만 눌렀을 때 꺼짐」이다. 아래를 한 번씩 누르면 된다.

- [ ] 앱 첫 실행 → 스플래시 → 홈까지 뜬다 / 앱 완전히 끄고 다시 켜기
- [ ] 로그인: 이메일 로그인 · 로그아웃 · 게스트로 시작
- [ ] 시간표: 표 표시 · 수업 추가/삭제 · 「その他」 칸 · 「自動で組む」 끝까지
- [ ] **시간표 스크린샷 인식**: 갤러리에서 사진 고르기 → 결과 화면(이미지 선택·축소 = 네이티브 모듈)
- [ ] 게시판: 목록 · 글 쓰기 · 사진 첨부 · 댓글 · 좋아요 · 스크랩 · 신고
- [ ] 쪽지: 보내기 · 받기
- [ ] **푸시**: 알림 켜기 → 다른 계정으로 내 글에 댓글 → 알림 도착 → 알림 눌러서 그 글이 열림
- [ ] 친구: 초대 링크(`https://ichi-6b8f7.web.app/add-friend…`)를 다른 앱에서 눌러 앱이 바로 열림
- [ ] 강의 검색 · 강의 상세 · 강의평
- [ ] 다크 모드 전환 · 뒤로 가기 제스처
- [ ] 앱 업데이트(OTA) 받기: 시험 APK 는 `preview` 채널이라 생략 가능

하나라도 꺼지면: 그 순간의 로그(`adb logcat`)의 `ClassNotFoundException`/`NoSuchMethodError` 줄에 나온 클래스 이름을
알려 주면 keep 규칙을 추가한다.

## 4. 매핑 파일 Play 에 올리기 (스토어 빌드마다)
R8 을 켜면 크래시 보고의 자바 쪽 이름이 `a.b.c` 처럼 바뀐다. 매핑 파일을 올려 두면 Play 가 원래 이름으로 보여 준다.
1. expo.dev → 프로젝트 → 그 빌드 → **Build artifacts** 에서 `mapping.txt` 다운로드
2. Play Console → 앱 번들 탐색기 → 그 버전 → **다운로드** 탭 → 「ReTrace 매핑 파일(난독화 해제 파일)」 업로드
3. 안 올려도 앱 동작에는 영향 없다(크래시 보고만 읽기 어려워진다)
