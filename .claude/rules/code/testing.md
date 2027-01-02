---
paths:
  - 'apps/web/src/**/*.test.ts'
  - 'apps/web/vite.config.ts'
  - 'apps/web/e2e/**'
  - 'apps/web/playwright.config.ts'
---

# 테스트 규칙

## 단위 테스트 (Vitest)

- `vite.config.ts`의 `test.include`가 `src/**/*.test.ts`와 `tools/**/*.test.ts`를 수집한다(`tools/`는 개발 도구, 순수한 부분만 테스트)
- 테스트 파일은 대상 파일 옆에 `대상.test.ts`로 둔다
- 순수 함수만 테스트한다. `game/`의 규칙, 풀이 검사기, 형식 검사, 진행 기록과 `components/board/frame/`의 연출 프레임 계산, `components/board/view/`의 큐브 회전과 그림 계산, `platform/`의 입력과 저장, `routes/`의 주소와 탭 제목이다. 브라우저 저장소는 `vi.stubGlobal`로 흉내 낸다
- 테스트는 폴더 단위로 맞춘다. 계산 폴더(`game/`, `game/rules/`, `components/board/frame/`, `components/board/view/`, `platform/`, `routes/`, `store/`, `dev/`)는 모든 파일에 테스트를 두고(`dev/solveWorker.ts`처럼 함수 하나를 부르기만 하는 Worker 진입점은 예외), 화면 폴더(`components/board/`, `components/ui/`, `components/guide/`, `components/dev/`, `screens/`)와 `hooks/`에는 테스트 파일을 두지 않는다
- 예외는 `index.ts`, 타입 파일(`types.ts`), 테스트 샘플 파일(`testStages.ts`)이다. `i18n/`과 `stages/`는 테스트 하나(`i18n.test.ts`, `stages.test.ts`)가 사전과 판 데이터를 통째로 검사한다
- 판 풀이 테스트는 최단 풀이의 모든 수에서 다시 연 가이드도 본다(`stages.test.ts` `lostGuides`). 실패에 적히는 `<가이드 id> <몇>수`가 엉뚱한 곳을 비춘 순간이고, 고칠 곳은 판이 아니라 `frame/guideFrame.ts`다(`general.md` "위치와 구조")
- **5장부터(21월드~) 판의 풀이 테스트는 평소 `pnpm test`에서 빠진다.** 판 JSON이나 `game/` 규칙이 바뀐 커밋 전에는 `CUBOUND_HEAVY=1 pnpm --filter @cubound/web exec vitest run src/stages/stages.test.ts -t 묶음3`(Git Bash, 판 하나 10분 한도)을 꼭 돌린다. 판 하나만이면 `-t "world-24/01"`처럼 파일 경로로 거른다(판 id `24-1`로 거르면 0개가 돌고도 통과로 나옴)
- `describe`는 함수 이름, `it`은 한국어로 기대 동작을 한 문장으로 쓴다
- 공용 샘플 스테이지는 파일 상단 대문자 상수로 두고 케이스별 차이는 스프레드로 덮어쓴다
- 동작을 바꾸면 기존 기대값을 새 결정에 맞게 고친다. 옛 동작 테스트를 남겨두지 않는다

## 브라우저 테스트 (Playwright)

- `apps/web/e2e/`에 둔다. 개발 서버는 설정이 5199 포트로 직접 띄운다
- **스모크 테스트** (`pnpm e2e`): 화면이 뜨고 조작이 되는지만 최소 개수로 확인한다. 기능마다 E2E를 만들지 않는다
- **화면 캡처**: 테스트 이름에 태그를 붙이고 `e2e/.screenshots/`에 PNG로 저장한다. 결과 파일은 gitignore
  - `@shot` (`pnpm shot`): 타이틀, 스테이지 선택, 스테이지 1 한 판, 가이드, 화면 크기별 배치, 키보드 포커스, 보스 이동 제한. 화면을 바꾸면 이쪽을 돌린다
  - `@shot-stage` (`pnpm shot:stages`): 스테이지마다 한 판을 두며 남기는 장면. 맵이나 필드 그리기를 바꾸면 이쪽도 돌린다
- 스테이지가 늘면 `screenshots.spec.ts`의 `STAGES` 표에 풀이와 장면 이름만 더한다. 캡처 코드는 늘리지 않는다
- 게임 화면을 바꾸면 눈으로 못 재는 것만 캡처해 확인한다(이미지는 한 장이 글 수천 자만큼 들어 두세 장까지, 필요한 부분만 잘라서). 보이는 모습은 사용자 로컬 확인이 맡는다. 캡처 대상 상태가 없으면 스크립트에 추가한다
- **임시 측정은 가볍게 한다.** 순수 함수로 계산되는 값(카메라 viewBox, 칸 자리)은 vitest로 재고 브라우저는 마지막 확인 한 번만 쓴다. Playwright는 workers 1, 창 하나, 판 하나, 필요한 몇 수만 돌리고 `mode: 'parallel'`과 끝없이 쌓이는 rAF 기록은 쓰지 않는다. 화면 크기 12개를 동시에 띄워 판 풀이를 끝까지 재생하다 PC가 멈췄다(2026-10-10, VSCode pty host 오류)
- 픽셀 비교 테스트는 두지 않는다
- 움직임의 느낌과 재미는 사용자가 마일스톤마다 확인한다

## 속도 검사 (`pnpm perf`)

- `pnpm perf <판 id> [잴 수] [폭x높이@배율]`(`e2e/perf.mjs`)은 4173 미리보기에서 풀이를 처음부터 두며 수마다 누른 뒤 연출이 끝날 때까지 멈칫한 시간 합(한 프레임 17ms를 넘긴 몫)과 가장 긴 프레임을 잰다. 짧은 수는 0.9초를 재고, 긴 수는 규칙 재생으로 구한 연출 시간만큼 잰다(2026-12-30, 2초 걸리는 갈고리 수의 뒷부분을 놓쳤음). 판은 개발용 컨트롤러 풀이 저장본(`node_modules/.cache/cubound/devSolutions.json`, 개발 서버나 `e2e/.probe/fillsol.mjs`가 채움)을, 확인용 판은 그 JSON의 `script`를 둔다
- 멈칫 합 400ms나 한 프레임 200ms를 넘은 수는 두 번 더 재서 세 번 중 두 번 넘으면 실패다(종료 코드 1). 2026-12-09 21월드 판은 멈칫 합 300ms 안팎, 고치기 전 210 다리 반짝임은 어둠이 바뀌는 수 550~710ms였다
- 기본 크기는 PC 1920x1080이다. 폰 확대 보기는 판 일부만 그려 무게가 가려지고, 개발 서버는 개발용 React 몫이 섞여 속도를 못 본다
- 4173은 확인용 빌드 미리보기(`e2e/.probe/vite.probe.ts`, 깃에서 빠짐)다. 확인용 판은 이 빌드에만 들어 있다
- 판을 만들거나 고치면 보고 전에 그 판을 잰다. 새 요소 그림은 그 요소를 판 가득 여럿 깐 확인용 판으로 잰다. 끝없는 반복은 한 곳에서는 가볍다가 여러 곳에 깔리면 무거워진다(210 반짝임 20곳)
- 실패하면 그 자리에서 그림이나 판을 고치지 말고 판, 수, 숫자를 보고에 적어 넘긴다
- 한 번에 하나만 돌린다. 판 검사, 전체 테스트, 다른 측정과 같이 돌리지 않는다
