# DEPLOY GitHub Pages 배포 — 강의실 PC 시연용 (12/14 발표)

- **우선순위**: 최우선 — 12/14 최종 발표 시연이 이 주소로 진행됨(사람 결정 12/13: "github 배포해서 강의실 컴퓨터로 시연")
- **담당**: 에이전트는 파일·워크플로·점검 목록까지. **키 입력·도메인 등록·GitHub 설정은 사람**(에이전트는 키를 보거나 쓰지 않는다)
- **배포 주소(예상)**: `https://ryley-noh.github.io/window-open/` (원격 `origin` = `github.com/Ryley-Noh/window-open`) — **하위 경로(`/window-open/`)라는 점이 중요**
- **PRD 근거**: 12.1(호스팅 GitHub Pages), 13장 보안, 14.1 V-5(CORS)·V-6(키 노출), 10.2.8·10.2.9(브이월드 `domain`), V-21(브이월드 출처 표기)
- **원칙**: 판정·화면 코드는 바꾸지 않는다(경로 문제만 예외 — 아래 3). 키는 저장소(git 기록)에 넣지 않는다

## 0. 미리 알아 둘 것
- 이 앱은 브라우저에서 API를 바로 부른다 → **배포된 사이트에서는 누구나 키를 볼 수 있다**(PRD V-6). 그래서 **발표 기간만 공개하고 끝나면 키를 다시 발급**한다
- `js/config.js`는 `.gitignore` — 그냥 push하면 사이트에 키가 없다 → UI-8 규칙대로 일반 화면은 "지금 자료를 불러오지 못했어요", `?demo`는 저장 자료. 카카오 지도 키는 `index.html`에 있어 따로 문제없음(도메인 등록만 필요)
- 무료 GitHub Pages는 **공개 저장소**에서만 된다 → 저장소가 비공개면 공개로 바꿀지 사람이 결정(저장소에는 `tools/data/` 원자료·사업자번호가 없음 — `.gitignore`·`check.mjs` 비밀값 검사로 확인)

## 1. 키를 넣는 방법 — A안(추천): GitHub Actions에서 `config.js`를 만들어 배포
- 키는 GitHub 저장소 **Secrets**(Settings → Secrets and variables → Actions)에 사람이 넣는다: `DATA_GO_KR_KEY`, `GEMINI_KEY`, `VWORLD_KEY`
- 에이전트: `.github/workflows/pages.yml` 작성
  - `main`에 push(와 수동 실행 `workflow_dispatch`) 때 실행
  - 저장소 파일을 그대로 복사하되 **배포에 필요 없는 것은 뺀다**: `tests/`, `tools/`, `tasks/`, `docs/`(PRD·검증 문서 — 공개해도 되지만 사이트에는 불필요), `.claude/`, `.githooks/`, `scripts/`, `AGENTS.md`·`CLAUDE.md`. (빼도 앱이 읽는 파일 `index.html`·`validation.html`·`css/`·`js/`·`config/`·`data/`는 남는다 — 에이전트가 앱이 `fetch`하는 경로를 모두 찾아 목록으로 확인)
  - Secrets로 `js/config.js`를 만든다(`config.example.js` 형식 그대로, `BASE_URL: 'https://apis.data.go.kr'`). **로그에 키를 찍지 않는다**(`echo`로 키 출력 금지)
  - `actions/upload-pages-artifact` → `actions/deploy-pages`
- 사람: Settings → Pages → Source를 **GitHub Actions**로
- 장점: 키가 git 기록에 남지 않는다(사이트에서는 여전히 보임)
- **B안(예비)**: Actions가 막히면 `gh-pages` 브랜치에만 `config.js`를 넣어 배포 — 발표 뒤 브랜치 삭제 + 키 재발급. 사람 결정 없이 B안으로 가지 않는다

## 2. 도메인·키 제한 (사람)
| 서비스 | 할 일 | 안 하면 |
|---|---|---|
| 카카오(developers.kakao.com → 내 애플리케이션 → 플랫폼 → Web) | 사이트 도메인에 `https://ryley-noh.github.io` 추가 | **지도·주소 검색이 안 됨**(가장 중요) |
| 브이월드(마이페이지 → 인증키 관리) | 키의 서비스 URL에 `https://ryley-noh.github.io` 추가(앱은 `domain=location.origin`을 보냄) — 반영까지 시간이 걸리는지 확인 | 대형 단지 구역은 원(r 1km), 울산 경계 덮개는 상자로 대신(앱은 동작) |
| Google AI Studio / Cloud 콘솔 API 키 | (권장) 애플리케이션 제한 "웹사이트"에 `https://ryley-noh.github.io/*` | 키가 다른 사이트에서 쓰일 수 있음 |
| data.go.kr | 도메인 제한 없음 — 발표 뒤 재발급 | 사용량 도용 가능 |

## 3. 하위 경로(`/window-open/`) 점검 (에이전트)
- 앱의 모든 파일 요청이 **상대 경로**인지 확인(`/data/…`처럼 `/`로 시작하면 `ryley-noh.github.io/data/…`로 가서 404). 12/13 빠른 검색에서는 `/`로 시작하는 경로를 찾지 못함 — 동적 `import()`·`new URL(…)`·`fetch` 전부 다시 확인
- 발견되면 상대 경로로 고친다(이것만 앱 코드 변경 허용, 테스트 먼저)
- `validation.html` 링크·`index.html`의 "어떻게 판단하나요?" 링크도 하위 경로에서 열리는지

## 4. 배포 뒤 확인 (사람 + Claude가 브라우저로)
- [ ] `https://ryley-noh.github.io/window-open/` 처음 화면: 지도·"울산 지역" 칩·울산 밖 덮개
- [ ] 개발자 도구 콘솔: 404 없음, `NO_KEY` 없음
- [ ] 주소 "삼산로 274" → 결과가 **실시간 자료**로(=data.go.kr CORS가 github.io에서도 됨 — V-5 재확인)
- [ ] `?demo` → 발표용 줄, 덕신리·시나리오 6개
- [ ] AI 해설 한 번에 나옴(Gemini)
- [ ] 콘솔 "대형 단지 구역: … 구역 4/4곳", "울산 경계: 조각 …"(브이월드 domain 등록 확인)
- [ ] 강의실 PC와 같은 조건 흉내: 시크릿 창(로그인·캐시 없음)

## 5. 예비 수단 (사람)
- 노트북 + Live Server(`127.0.0.1:5500`) + 휴대폰 핫스팟 — 이미 등록된 주소라 키·도메인 문제 없음
- 시연 순서 주소 목록을 메모(일반 화면 → `?demo`)

## 6. 발표 뒤 (사람, 12/14 이후)
- data.go.kr·Gemini·브이월드 키 재발급, Secrets 갱신 또는 Pages 끄기
- (B안을 썼다면) `gh-pages` 브랜치 삭제

## 바꿀 파일
- 새 `.github/workflows/pages.yml`
- (발견될 때만) 경로가 `/`로 시작하는 앱 파일 — 상대 경로로
- `docs/api-facts.md` — V-5(github.io CORS) 확인 결과 한 줄
- 보고서 `tasks/DEPLOY.report.md`

## 하지 않는 것
- 키를 저장소에 커밋, 키를 로그·보고서에 적기
- Cloudflare Worker 프록시(PRD 12.1 조건부 — 시간 없음)
- 판정·화면 동작 변경

## 완료 조건
- [ ] 워크플로 push → Actions 성공 → 4절 확인 목록 통과
- [ ] `node scripts/check.mjs` 통과(비밀값 검사 — 워크플로 파일에 키 없음)
- [ ] 커밋: `DEPLOY GitHub Pages 배포(Actions로 config.js 생성)`
