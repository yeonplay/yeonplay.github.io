# 연청율 Playlists — 인계 문서

스트리머 **연청율**의 유튜브 뮤직 플레이리스트를 모아 틀어 주는 사이트와 OBS 방송 오버레이.
빌드 과정 없는 정적 사이트(HTML + 바닐라 JS)이고, 데이터는 Supabase에 있음.

- 사이트: https://yeonplay.github.io/ (GitHub Pages, 저장소 `yeonplay/yeonplay.github.io`, `main` 브랜치가 곧 배포)
- 관리 페이지: https://yeonplay.github.io/admin.html
- OBS 오버레이: https://yeonplay.github.io/overlay.html
- Supabase 프로젝트: `meyggbsizbgzhjqipqwc` (무료 요금제)

---

## 일하는 방식 (사용자 선호)

- **답은 한국어로.** 코드 주석도 한국어.
- 화면을 바꾸는 작업은 **시안(스크린샷)을 먼저 보여 주고**, 승인받은 뒤 적용.
- 사용자가 "얘기만 해 봐 / 설명해 봐 / 실행 전에 말해 줘"라고 하면 **설명만 하고 코드는 건드리지 않음.**
- 모르는 건 모른다고 말하기. 정보를 찾을 때는 공식 사이트 위주로.
- **절대 하지 말 것:** Supabase DB 비밀번호, `service_role`/secret 키, Google OAuth client secret을 코드나 채팅에 넣기. 로그인·비밀번호 입력은 사용자가 직접.
- 사용자 PC 환경: Windows PC(방송용, OBS) + 맥북. Windows 쪽은 "동작 줄이기(prefers-reduced-motion)"가 켜져 있음 → 애니메이션을 완전히 끄지 말고 약하게만.

---

## 파일 구조

| 파일 | 역할 |
|---|---|
| `index.html` | 시청자 화면. 첫 화면(플리 카드 목록·연도 구분·전체 곡 검색) + 재생 화면(유튜브 플레이어, 곡 목록, 셔플, 볼륨, 방송 연동) |
| `admin.html` | 관리 페이지. 로그인, 플리 추가·편집·삭제·순서, 커버·배경색, OBS 오버레이 설정 패널 |
| `check.js` | 관리 페이지의 **플리 점검**(재생 문제·이름 확인·재생 실패 기록) + 편집 화면의 **이름 점검** 버튼 |
| `builder.js` | 관리 페이지의 "곡 목록 텍스트로 만들기": 텍스트 → 유튜브 검색 → 구글 로그인 → 유튜브 재생목록 생성 → 사이트 플리 등록 |
| `overlay.html` | OBS 브라우저 소스로 띄우는 "지금 재생" 카드 |
| `common.js` | 공통 코드 `window.App` (Supabase 클라이언트, `coverUrl`, `normalizeTracks`, `themeImage`, `toast` 등) |
| `config.js` | 공개해도 되는 설정값(Supabase URL·publishable 키, 유튜브 API 키, 구글 OAuth client ID, 사이트 제목) |
| `snow.js` | 크리스마스 장식(눈, 가랜드, 카드 위 눈, 제목 산타 모자, 재생 화면 트리·선물). `SEASON_END` 이후 자동으로 꺼짐 |
| `supabase-setup.sql` | 관리자·플리·커버 저장소·재생 실패 기록 테이블 설정 |
| `now-playing-setup.sql` | `now_playing`(방송 연동)·`overlay_settings`(오버레이 옵션) 테이블 설정 |
| `vendor/supabase.js` | Supabase JS 라이브러리 (CDN 대신 저장소에 포함) |

`admin.html`은 클래식 `<script>`로 전역 변수(`all`, `edit`, `dirty`, `select`, `renderItems`, `renderTracks`, `openEditor`, `guardDirty` …)를 만들고, `builder.js`·`check.js`가 그 전역을 씀. `check.js`는 `openEditor`·`renderTracks`를 감싸서(wrap) 편집 화면 이름 점검을 붙임.

---

## 데이터 (Supabase)

| 테이블 | 내용 | 권한 |
|---|---|---|
| `admins` | 관리자 계정(user_id). 여기 있는 계정만 관리 가능. `is_admin()` 함수로 확인 | 본인 행만 읽기 |
| `playlists` | 플리. `title`, `yt_list_id`, `cover_path`, `tracks`(jsonb), `sort_order`, `is_published`, `theme`(jsonb), `playlist_date`, `show_date` | 공개 플리는 누구나 읽기, 쓰기는 관리자 |
| `now_playing` | 방송 중인 곡 한 줄(id=1). `playlist_id`, `playlist_title`, `track_name`, `video_id`, `is_playing`, `position`, `duration`, `updated_at` | 누구나 읽기, 쓰기는 관리자. Realtime 등록 |
| `overlay_settings` | 오버레이 옵션 한 줄(id=1), `settings` jsonb | 누구나 읽기, 쓰기는 관리자. Realtime 등록 |
| `play_errors` | 시청자 화면에서 재생 실패한 영상(video_id별 횟수) | 시청자는 `report_play_error()` 함수로만 기록, 읽기·지우기는 관리자 |
| 저장소 `covers` | 커버 이미지(공개 버킷, 5MB, jpg/png/webp) | 올리기·지우기는 관리자 |

- `tracks` 형식: `[{ "name": "가수 - 곡명", "videoId": "...", "ok": "..." }]`
  - `ok`는 이름 점검에서 "괜찮음"을 누른 이름. **`ok === name`일 때만 유효**하고, 이름을 바꾸면 자동으로 무시됨.
  - `videoId`가 없는 곡은 "직접 추가"한 곡.
- 이 프로젝트는 **테이블을 새로 만들면 `GRANT`를 직접 줘야 함**(자동 권한 없음). 예: `grant select, delete on public.play_errors to authenticated;` 빼먹으면 `permission denied (42501)`.
- SQL 파일은 여러 번 실행해도 안전하게(`if not exists`, `drop policy if exists`) 작성해 둠. Supabase SQL Editor에서 실행하면 "destructive operation" 경고가 뜨지만 `drop policy if exists` 때문이라 괜찮음.

---

## 주요 동작

### 시청자 화면 (`index.html`)
- 주소: `?p=<플리 id>` 재생 화면, `?year=2027` 연도 구분.
- **연도 구분**: 제목 옆 얇은 세로선 + 연도 글자(꺼짐은 흐리게, 켜짐은 하얗게). 누르면 그 연도만, 다시 누르면 전체. 연도가 **2개 이상일 때만** 보임. 날짜 없는 플리는 연도를 안 켰을 때만 보임.
- **전체 곡 검색**(첫 화면): 제목 줄 오른쪽 끝의 테두리 없는 돋보기(PC는 `/`) → 밑줄 입력칸. 검색하는 동안 카드 자리에 결과가 한 줄씩 나옴. DB 조회 없이 이미 받아 둔 `playlists`에서 찾음.
  - `findIn()`: 띄어쓰기·대소문자 무시, 자음만 쓰면 초성 검색, 받침을 치기 전인 마지막 글자도 맞음(바 → 밤). 플리 제목이 맞으면 맨 위.
  - 곡을 누르면 플리를 열어 그 곡만 선택(재생 안 함), ▶는 바로 재생. `goTrack()`이 `wanted`에 담아 두고, 재생목록이 준비되면 `placeWanted()`가 맞춤.
  - 목록으로 돌아오면 검색어·결과·스크롤 위치가 남아 있음. 재생 화면의 "곡 검색"은 그 플리 안에서만 찾는 별개 기능.
- 재생은 플리의 `yt_list_id`(유튜브 재생목록)를 IFrame API로 그대로 틈. 사이트의 `tracks`는 표시용 이름이고, "지금 재생"에도 이 이름을 씀(목록에 없는 곡만 유튜브 제목).
- **셔플 주의**: 유튜브 재생목록(`list`)을 불러온 직후 `cuePlaylist(배열)`/`loadPlaylist(배열)`로 순서를 바꾸면 **첫 번째는 무시됨**(기다려도 같음). `stopVideo()`를 먼저 부른 뒤 넣으면 적용됨 → `onState`의 `arranged` 부분.
- **휴대폰(800px 이하) 목록**: 글자 16px·줄 높이 42px 고정, 목록 안에서만 스크롤. `fitList()`의 글자 크기 자동 조절은 PC에서만.
- **방송 연동**(관리자로 로그인했을 때만 버튼이 보임): 재생 상태를 `now_playing`에 씀.
  - `overlay_settings.settings.autoLive`가 켜져 있으면 자동으로 켜짐. 이 경우 창별로 끄는 상태는 sessionStorage에 저장.
  - 백그라운드 탭에서는 `getCurrentTime()`이 멈추거나 늦게 갱신됨 → `livePos()`가 위치를 기준점에서 계산해 보정.
  - 곡을 넘길 때 플레이어가 **빈 영상 정보로 PAUSED**를 한 번 보냄 → `track_name`이 빈 행은 보내지 않음(오버레이에서도 무시).
- 재생 오류 100/101/150이면 다음 곡으로 넘기고 `report_play_error` RPC로 기록(같은 곡은 창마다 한 번).
- localStorage 키: `playlist-site:shuffle`, `:volume`, `:live`, `:snow` / sessionStorage: `:live-off`.

### OBS 오버레이 (`overlay.html`)
- `now_playing`·`overlay_settings`를 Realtime으로 받고, 20초마다 다시 확인.
- 주소 옵션: `?test=1`(예시 곡), `?preview=1`(관리 페이지 미리보기 안), `pos`, `scale`, `style`, `label=0`, `paused=show`.
- 옵션(관리 페이지 탭 **크기 / 배경 / 글자 / 재생바 / 효과 / 크리스마스 / 방송**):
  - 위치 9곳, 카드 너비(고정/글자에 맞춤), 넘칠 때(흐르기/…), 커버 크기·모양, 라벨 문구·정렬, 재생 바·남은 시간(형식·너비·정렬·색).
  - 나타남·사라짐 효과, 일시정지 동작(숨김/흐리게/그대로)과 사라지는 시간.
  - **곡이 바뀔 때 효과**는 따로 있음(크로스페이드 기본, 위로/옆으로 밀기, 카드 전체, 없음 + 시간). 이전 곡 복제본 클래스 이름은 `.leaving`(`.ghost`는 미리보기 숨김용으로 이미 쓰여서 피함).
  - 크리스마스: 카드 위 눈, 산타 모자(카드 모서리 왼/오), 호랑가시나무(왼/오), 카드 안 눈(양), 전구(기본 끔).
- 관리 페이지는 OBS에 넣을 **추천 너비·높이**를 보여 줌(1920×1080에 맞추지 않음. 사용자가 원하는 위치에 소스를 둠).
- 관리 페이지 미리보기는 `overlay.html?test=1&preview=1&v=<시각>`을 iframe으로 띄우고 `postMessage`로 설정을 보냄(`overlay-settings`, `overlay-play`, `overlay-next`, `overlay-source`, `overlay-size`).

### 플리 점검 (`check.js`)
- 상단 **플리 점검** 버튼 → 탭 **재생 문제 / 이름 확인 / 재생 실패 기록**.
- 한 번 점검에 유튜브 API 요청은 대략 40~50번(재생목록 `playlistItems` + 영상 정보 `videos` 50개씩, part=`snippet,status,contentDetails`). 무료 사용량(하루 10,000 단위) 안에서 충분함.
- 재생 문제: 삭제·비공개, `embeddable:false`(외부 재생 막힘), 한국 지역 제한, 연령 제한, 재생 실패 기록 횟수.
- 이름 확인 규칙:
  - 형식: `가수 - 곡명`이 아닌 이름(긴 줄표 –, 밑줄 _, `-` 앞뒤 띄어쓰기 빠짐, 특수 공백, 띄어쓰기 두 칸, 가수 없음 → 영상 채널 이름 제안). 이름 안에 ` - `가 있으면 형식은 통과.
  - 곡명 vs 영상 제목: 영상 제목에서 `[MV]`·`Official`·`가사` 같은 군더더기를 빼고, `(원곡: …)`·`(cover)` 메모도 빼고 비교.
    - **띄어쓰기만 다름**(덜 띄었든 더 띄었든) → "띄어쓰기"
    - **글자가 빠짐**(영상 쪽이 1~2글자 더 김) → "한 글자 빠짐?"
    - **같은 길이에서 틀림** → "오타?"
    - 사이트 쪽이 더 긴 경우는 잡지 않음(영상 제목이 줄여 쓴 경우가 대부분).
    - 영상 제목이 다른 언어면 판단하지 않음.
  - 버튼: 고치기(바로 저장) / 괜찮음(`ok` 저장) / 직접 수정(그 줄만 입력칸, Enter 저장·Esc 취소). 형식 문제는 "제안대로 모두 고치기".
- 편집 화면 **이름 점검**: 그 플리만 영상 정보 1번 조회 → 줄마다 태그 + 아래 비교 칸, "문제 있는 곡만 보기" 스위치. 여기서 고친 건 **저장**을 눌러야 반영.

### 크리스마스 장식
- `snow.js`의 `SEASON_END = "2027-01-07"`, `overlay.html`의 `XMAS_END = "2027-01-07"`(한국 시간 0시). 이 날짜가 지나면 장식·❄ 버튼이 자동으로 사라짐. 내년에는 날짜만 바꾸면 됨.

---

## 배포·확인

- `main`에 push하면 GitHub Pages가 1~수 분 안에 반영. 브라우저 캐시는 최대 10분쯤 → 확인할 때 `Ctrl+Shift+R`, 또는 `fetch(url + '?' + Date.now(), {cache:'no-store'})`로 새 파일인지 확인.
- OBS 브라우저 소스는 "현재 페이지의 캐시 새로 고침"을 눌러야 새 버전이 뜸.
- 로컬 확인: `python -m http.server 8765` 후 `http://localhost:8765/`. 단, 유튜브 API 키에 주소 제한이 걸려 있으면 localhost에서는 유튜브 조회가 막힐 수 있음(확인 필요).
- 커밋 이메일은 GitHub의 비공개용 주소(`…@users.noreply.github.com`)를 씀. 개인 이메일이 든 커밋은 계정 설정 때문에 push가 거부됨(GH007). 새 PC에서는 `git config user.name`·`user.email`부터 설정.
- 테스트할 때 실제 사이트의 재생 화면을 열면 사용자 PC에서 소리가 날 수 있으니 주의. 데이터를 바꾸는 동작(고치기·저장·삭제)은 사용자가 원할 때만.

---

## 현재 상태 (2026-12-30)

- 공개 플리 17개, 곡 550개. 모두 2026년 날짜라 연도 구분은 아직 안 보임(2027년 플리를 올리면 나타남).
- 2026-12-29 플리 점검에서 나온 문제(재생 문제 5곡, 이름 11곡)는 곡 목록이 그 뒤로 바뀌어 대부분 고쳐진 것으로 보임. 다시 점검하지는 않았으니 관리 페이지 **플리 점검**으로 확인 필요.
- 「게임」: 유튜브에는 39곡, 사이트에는 38곡. 21번째 `[던파OST] 마지막 재회`(영상 `kSk9vGp_zd0`)가 사이트 목록에 없음.
- 재생 화면에서 아직 안 고친 것: 음량·재생 바를 만진 뒤 스페이스바가 안 먹음, 음량 0에서 음소거를 풀어도 0 그대로, 키보드로 목록의 곡을 고를 수 없음.
- 실제 휴대폰에서 검색 결과의 ▶ 바로 재생은 확인 못 함(자동 재생이 막히면 곡만 선택될 수 있음).

## 남은 아이디어 (아직 안 함)

- 이어 듣기, 곡 공유 링크, 재생 화면 단축키(스페이스·←→·S), 카드에 총 재생 시간.
- 관리 페이지: 중복 곡 확인, 오버레이 설정 프리셋(기본/크리스마스/노래 방송용), 전체 백업 내려받기, "곡 목록 불러오기" 직후 새 곡만 자동 이름 점검.
- **가사**: 보류(2026-12-30). 시청자에게 보여 주는 게 목적인데 가사 공개 표시는 저작권 문제가 있음. 대안으로 곡 옆 "가사 찾기" 검색 링크만 이야기해 봄.
