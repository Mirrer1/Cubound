import { chromium } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

// 판 속도 검사, 4173 미리보기에서 풀이를 처음부터 두며 수마다 누른 뒤 연출 끝까지 멈칫한 시간
// 쓰기: pnpm perf <판 id> [잴 수, 쉼표] [폭x높이@배율], 기본은 모든 수와 PC 1920x1080
const [stage, marks = '', size = '1920x1080@1'] = process.argv.slice(2)

// 한 수의 멈칫 합 실패 기준 ms, 21월드 판 300 안팎, 고치기 전 210 다리 반짝임 550~710
const LOST = 400
// 한 프레임 실패 기준 ms, 21월드 판 83 안팎
const FREEZE = 200
// 한 수를 재는 최소 ms, 다음 수 누르기 전 구간
const WINDOW = 900
const KEY = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' }

const [wh, scale = '1'] = size.split('@')
const [width, height] = wh.split('x').map(Number)
const devFile = new URL(`../src/stages/dev/${stage}.json`, import.meta.url)
const cache = new URL('../node_modules/.cache/cubound/devSolutions.json', import.meta.url)
const solutions = existsSync(cache) ? JSON.parse(readFileSync(cache, 'utf8')) : {}
// 확인용 판은 개발용 컨트롤러 수순 전부, 판은 클리어하는 마지막 수를 뺀 풀이
const path = existsSync(devFile)
  ? JSON.parse(readFileSync(devFile, 'utf8')).script
  : solutions[stage]?.path?.slice(0, -1)
const up = await fetch('http://localhost:4173/').then(
  (res) => res.ok,
  () => false,
)
if (!path || !up) {
  console.log(
    !path
      ? `풀이 저장본에 ${stage}가 없음, 개발 서버(pnpm dev)를 띄우면 채워짐`
      : '4173 미리보기가 꺼져 있음, 빌드 뒤 pnpm --filter @cubound/web preview',
  )
  process.exit(1)
}

// 수마다 재는 ms, 규칙 재생으로 구한 연출 시간과 최소 중 긴 쪽
const spansOf = async (file) => {
  const server = await createServer({
    root: fileURLToPath(new URL('..', import.meta.url)),
    configFile: false,
    logLevel: 'error',
    cacheDir: 'node_modules/.cache/cubound/vite',
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] },
    resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
  })
  const { createState, move } = await server.ssrLoadModule('/src/game/rules/index.ts')
  const { durationOf, swampTime } = await server.ssrLoadModule(
    '/src/components/board/frame/index.ts',
  )
  let game = createState(JSON.parse(readFileSync(file, 'utf8')))
  const spans = path.map((direction) => {
    const { state, events } = move(game, direction)
    const seconds = durationOf(events, swampTime(game, state))
    game = state
    return Math.max(WINDOW, Math.ceil(seconds * 1000) + 150)
  })
  await server.close()
  return spans
}

const [world, number] = stage.split('-')
const stageFile = new URL(
  `../src/stages/world-${world}/${number.padStart(2, '0')}.json`,
  import.meta.url,
)
const spans = await spansOf(existsSync(devFile) ? devFile : stageFile)
const targets = marks ? marks.split(',').map(Number) : path.map((_, i) => i + 1)

// 다음 키를 누른 뒤 span ms 동안 rAF 간격, 한 프레임 17ms를 넘긴 시간 합과 가장 긴 간격
const arm = (span) => {
  const rec = { lost: 0, worst: 0 }
  window.__rec = rec
  addEventListener(
    'keydown',
    () => {
      const t0 = performance.now()
      let prev = t0
      const step = (t) => {
        rec.lost += Math.max(0, t - prev - 17)
        rec.worst = Math.max(rec.worst, t - prev)
        prev = t
        if (t - t0 < span) requestAnimationFrame(step)
      }
      requestAnimationFrame(step)
    },
    { once: true, capture: true },
  )
}

// 새 창에서 처음부터 풀이를 두며 고른 수마다 잰 기록, 수 번호 키
const play = async (browser, measure) => {
  const phone = width < 600
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: Number(scale),
    isMobile: phone,
    hasTouch: phone,
  })
  await page.addInitScript((id) => {
    localStorage.setItem('cubound:language', 'ko')
    localStorage.setItem(
      'cubound:progress',
      JSON.stringify({ version: 1, stages: { [id]: { bestMoves: 999, stars: 1 } } }),
    )
  }, stage)
  await page.goto(`http://localhost:4173/?all#/play/${stage}`)
  await page.waitForTimeout(3000)
  const records = new Map()
  for (let move = 1; move <= Math.max(...measure); move++) {
    const span = spans[move - 1]
    if (measure.includes(move)) await page.evaluate(arm, span)
    await page.keyboard.press(KEY[path[move - 1]])
    await page.waitForTimeout(span + 50)
    if (measure.includes(move)) records.set(move, await page.evaluate(() => window.__rec))
  }
  await page.close()
  return records
}

const slow = (rec) => rec.lost > LOST || rec.worst > FREEZE
const label = (rec) => `${Math.round(rec.lost)}/${Math.round(rec.worst)}`
const browser = await chromium.launch()
try {
  const first = await play(browser, targets)
  const top = [...first].sort((a, b) => b[1].lost - a[1].lost).slice(0, 5)
  console.log(`${stage} 속도 검사 (${size}, ${targets.length}수, 멈칫 합/가장 긴 프레임 ms)`)
  console.log(`기준: 멈칫 합 ${LOST} 또는 한 프레임 ${FREEZE} 넘으면 느림`)
  console.log(`많이 멈칫한 수: ${top.map(([move, rec]) => `${move}수 ${label(rec)}`).join(', ')}`)
  const over = [...first].filter(([, rec]) => slow(rec)).map(([move]) => move)
  // 느린 수만 두 번 더 재서 세 번 중 두 번 이상 느릴 때 실패, 이 PC에서 한 번씩 튀는 프레임 대비
  const again = over.length > 0 ? [await play(browser, over), await play(browser, over)] : []
  const runs = [first, ...again]
  const failed = over.filter((move) => runs.filter((run) => slow(run.get(move))).length >= 2)
  console.log(
    failed.length > 0
      ? `실패: ${failed.map((move) => `${move}수 ${runs.map((run) => label(run.get(move))).join(' ')}`).join(', ')}`
      : over.length > 0
        ? `통과 (${over.join(', ')}수는 다시 재니 기준 안)`
        : '통과',
  )
  if (failed.length > 0) process.exitCode = 1
} finally {
  await browser.close()
}
