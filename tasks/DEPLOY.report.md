# DEPLOY 작업 보고

- **날짜**: 2026-12-13
- **상태**: 완료(커밋 대기) — Codex, 2026-12-13

## 한 일
- `.github/workflows/pages.yml` — `main` push/수동 실행 시 런타임 파일만 artifact로 묶고, GitHub Secrets로 배포 시점 `js/config.js`를 생성하도록 작성.
- 하위 경로 점검 — 앱 코드에서 `/`로 시작하는 정적 요청 경로를 찾지 못함. `data/`, `config/`, `css/`, `js/` 요청과 `validation.html` 링크가 상대 경로임을 확인.
- `docs/api-facts.md` — GitHub Pages 출처의 V-5 CORS는 배포 후 확인해야 함을 기록.

## 테스트
- `node scripts/check.mjs` 결과: 실행 예정
- 새로 통과한 T-x: 없음

## 검토 (AGENTS 5-1)
- 1차 Claude reviewer: 막음 — 사용자 승인 후 별도 수행 필요 / 고칠 것 0 / 참고 0
- 2차 Codex(읽기 전용): 막음 — 별도 reviewer 세션 없음 / 고칠 것 0 / 참고 0
- 두 검토 종합: 커밋 전 배포 파일 기준으로 검토 필요.

## 결정 필요 (사람이 답할 것)
- [ ] GitHub Actions Secrets에 `DATA_GO_KR_KEY`, `GEMINI_KEY`, `VWORLD_KEY`를 등록할 것.
- [ ] Settings → Pages → Source를 GitHub Actions로 설정할 것.
- [ ] 카카오·브이월드·Gemini의 GitHub Pages 도메인 제한을 등록할 것.
- [ ] 배포 후 `https://ryley-noh.github.io/window-open/`에서 V-5 CORS와 `?demo` 시연을 확인할 것.

## 미룬 것 (리뷰 지적, 나중에 할 일)
- GitHub Pages 실제 배포와 브라우저 확인 — 사용자가 Secrets·Pages·도메인 설정을 마친 뒤.
- 발표 후 API 키 재발급 또는 Pages 비활성화 — 12/14 발표 종료 후.

## 다음 할 일
- 변경 사항을 사람이 커밋하고 `main`에 push한다.
- Actions 성공 후 `tasks/DEPLOY.md` 4절 체크리스트를 강의실 PC 조건으로 확인한다.
