import { AIM, SKULL_REST, type SkullPose } from '../view'
import { bridgedAt, pulledBarEnd } from './barFrame'
import { clamp01, easeIn, easeOut, lerp, smooth } from './curveFrame'
import { type Throw, swerveGone } from './eyeTimeFrame'
import { type HookShot, dragCell, dragsAt, isDragged } from './hookTimeFrame'
import { has, same } from './pathFrame'
import { restartDrop, restartDuration } from './restartFrame'
import { TILE } from '@/game/iso'
import { barCells, grabbers, rawHeight, standHeight } from '@/game/rules'
import type { Direction, GameEvent, GameState, Point } from '@/game/types'

// 해골 연출 초, 뜀 px, 다가앉는 칸, 큐브가 물드는 몫
export const SKULL = {
  walk: 0.24,
  climb: 0.3,
  drop: 0.32,
  perLayer: 0.05, // 한 층 넘게 오르내리는 걸음과 떨어짐에 층마다 더하는 초
  hop: 4, // 높이가 바뀌는 걸음만
  glide: 0.05, // 걸으며 가는 쪽으로 기운 칸
  climbHop: 5,
  twitch: 3, // 사방이 막힌 해골이 제자리에서 뜨는 px
  touch: 0.07, // 미는 큐브가 해골에 닿는 때
  crumble: 0.16, // 다 갈라진 때
  stuck: 0.2, // 못 밀린 해골이 다시 맞춰지기 시작하는 때
  slide: 0.3, // 밀린 해골이 다음 칸에 다 온 때
  mend: 0.2, // 멈춘 뒤 다시 맞춰지는 몫
  doorWait: 0.15, // 스위치가 눌린 뒤 문이 반쯤 열리는 때
  doorOpen: 0.3, // 스위치가 눌린 뒤 문이 다 내려간 때
  turn: 0.24, // 붙잡기 전 큐브 쪽으로 고개를 돌리는 몫
  lead: 0.04, // 걸음이 끝나기 전에 미리 다가앉기 시작하는 몫
  grab: 0.28,
  wriggle: 0.27,
  tug: 0.09, // 버둥대는 큐브가 가장 멀리 끌려간 때
  letGo: 0.15, // 놓는 수에 해골이 놓기 시작하는 때
  release: 0.24,
  near: 0.15,
  lean: 0.08,
  tint: 0.3,
  pause: 0.06, // 해골이 다 걸은 뒤 어둠이 걷히기 시작할 때까지 멈춘 몫
  dawn: 0.24, // 그 어둠이 걷히는 몫
}

const GLOW = 0.85
const HELD_EYE = 1.45

type Walked = Extract<GameEvent, { type: 'skullWalked' }>
type Pushed = Extract<GameEvent, { type: 'skullPushed' }>

// 갈고리에 걸린 해골, index는 걸린 차례
interface Dragged {
  type: 'skullDragged'
  from: Point
  to: Point
  drop: number
  hook: HookShot
  index: number
}

// 시각마다 값을 이은 선, 처음 앞과 끝 뒤는 끝 값
const track = (s: number, keys: [number, number][]) => {
  if (s <= keys[0][0]) return keys[0][1]
  const i = keys.findIndex(([at]) => s <= at)
  if (i < 0) return keys[keys.length - 1][1]
  const [[t0, v0], [t1, v1]] = [keys[i - 1], keys[i]]
  return lerp(v0, v1, smooth((s - t0) / (t1 - t0)))
}

const walkSeconds = (rise: number) =>
  rise > 0
    ? SKULL.climb + SKULL.perLayer * (rise - 1)
    : rise < 0
      ? SKULL.drop + SKULL.perLayer * (-rise - 1)
      : SKULL.walk

// 밀려 떨어진 해골이 바닥에 닿는 때
const landOf = (e: Pushed) =>
  e.result === 'fell' ? SKULL.drop + SKULL.perLayer * ((e.drop ?? 1) - 1) : SKULL.slide

const NO_SHOVE = { start: 0, late: 0 }

interface Motion {
  event: Walked | Pushed | Dragged
  since: number // 이 구간으로 그리기 시작하는 때, 끌려온 뒤 걷는 해골은 다시 맞춰진 때
  start: number
  end: number
}

// 앞쪽에서 드는 해골은 문이 반쯤 열린 때, 문 뒤쪽에서 드는 해골은 높은 문에 가려 있다가 다 내려간 때
const doorWaitOf = ({ from, to }: Walked) =>
  to.x + to.y > from.x + from.y ? SKULL.doorOpen : SKULL.doorWait

// 갈고리에 걸린 해골은 갈고리가 받침에 꽂힐 때까지 제자리에서도 움직이는 그림
const dragsOf = (hook: HookShot | null, pushes: Motion[]): Motion[] =>
  (hook?.event.pulls ?? []).flatMap((pull, index) =>
    hook && pull.kind === 'skull'
      ? [
          {
            event: {
              type: 'skullDragged',
              from: pull.from,
              to: pull.to,
              drop: pull.drop ?? 0,
              hook,
              index,
            },
            since: pushes.find((m) => same(m.event.to, pull.from))?.end ?? 0,
            start: hook.times.drag,
            end: Math.max(
              hook.times.end,
              isDragged(pull) ? hook.times.seats[index] + SKULL.mend : 0,
            ),
          },
        ]
      : [],
  )

// 갈고리가 나가는 수에 해골이 걷거나 붙잡아도 되는 때, 나가지 않는 수는 0
const readyAt = (hook: HookShot | null, drags: Motion[]) =>
  hook ? Math.max(hook.times.end, pulledBarEnd(hook), ...drags.map((m) => m.end)) : 0

// 해골마다 이번 수에 움직이는 구간, 큐브가 연 문으로 드는 걸음이 있으면 다 같이 문이 열린 뒤
// 해골이 연 문으로 드는 해골은 앞서 걸은 해골이 다 닿고 문이 열린 뒤, 그 빈자리로 드는 해골도 같은 때
// shove는 눈에 튕겨 나온 큐브에 해골이 밀리기 시작하는 때, 걸어온 해골은 다 걸은 뒤
const motionsOf = (
  events: GameEvent[],
  arrive: number,
  hook: HookShot | null = null,
  shove = NO_SHOVE,
): Motion[] => {
  const pushes = events.flatMap<Motion>((e) =>
    e.type === 'skullPushed' && !e.spotted
      ? [{ event: e, since: 0, start: 0, end: landOf(e) + SKULL.mend }]
      : [],
  )
  const drags = dragsOf(hook, pushes)
  const opened = hook?.event.pulls.some(isDragged) ? hook.times.seated : arrive
  const walkFrom = Math.max(
    readyAt(hook, drags),
    ...events.flatMap((e) =>
      e.type === 'skullWalked' && e.opened && !e.bySkull ? [opened + doorWaitOf(e)] : [],
    ),
  )
  const walks: Motion[] = []
  for (const e of events) {
    if (e.type !== 'skullWalked') continue
    const start = e.bySkull
      ? Math.max(...walks.map((w) => w.end)) + doorWaitOf(e)
      : Math.max(
          walkFrom,
          bridgedAt(events, e.to),
          walks.find((w) => same(w.event.from, e.to))?.start ?? 0,
        )
    const since = drags.find((m) => same(m.event.to, e.from))?.end ?? 0
    walks.push({ event: e, since, start, end: start + walkSeconds(e.rise) })
  }
  const moved = [...pushes, ...drags, ...walks]
  const shoved = events.flatMap<Motion>((e) =>
    e.type === 'skullPushed' && e.spotted
      ? [
          {
            event: e,
            since: moved.find((m) => same(m.event.to, e.from))?.end ?? 0,
            start: shove.start,
            end: shove.start + landOf(e) + shove.late + SKULL.mend,
          },
        ]
      : [],
  )
  return [...moved, ...shoved]
}

// 해골이 걷기 시작하는 가장 이른 때, 걷는 해골이 없으면 null
export const walkFrom = (events: GameEvent[], arrive: number, hook: HookShot | null) => {
  const walks = motionsOf(events, arrive, hook).filter((m) => m.event.type === 'skullWalked')
  return walks.length === 0 ? null : Math.min(...walks.map((m) => m.start))
}

// 튕겨 나온 큐브에 닿은 해골이 밀리기 시작하는 때와 늦게 멈추는 몫, 밀리지 않는 수는 0
export const shoveStart = (thrown: Throw | null) =>
  thrown ? { start: thrown.hit - SKULL.touch, late: thrown.swerve?.late ?? 0 } : NO_SHOVE

const SKULL_EVENTS = new Set([
  'skullWalked',
  'skullPushed',
  'skullStuck',
  'grabbed',
  'released',
  'wriggled',
])

// 해골 연출이 있는 수
export const isSkullMove = (events: GameEvent[]) =>
  events.some(
    (e) =>
      SKULL_EVENTS.has(e.type) ||
      (e.type === 'blocked' && e.skull) ||
      (e.type === 'hooked' && e.pulls.some((pull) => pull.kind === 'skull')),
  )

// 어둠이 내리며 붙잡는 수에 어둠이 다 내리고 해골이 고개를 돌리기 시작하는 때
export const nightfallAt = (events: GameEvent[], arrive: number) =>
  events.some((e) => e.type === 'grabbed' && e.nightfall) ? Math.max(arrive, SKULL.walk) : null

// 어둠 마지막 수에 큐브가 연 문으로 해골이 드는 수
export const isLateDawn = (events: GameEvent[]) =>
  events.some((e) => e.type === 'skullWalked' && e.dawn)

// 그 수에 해골이 다 걷고 어둠이 걷히기 시작하는 때
export const dawnAt = (events: GameEvent[], arrive: number, hook: HookShot | null = null) =>
  isLateDawn(events)
    ? Math.max(
        ...motionsOf(events, arrive, hook)
          .filter(({ event }) => !(event.type === 'skullPushed' && event.spotted))
          .map((m) => m.end),
      ) + SKULL.pause
    : null

// 붙잡기가 시작하는 때, 큐브가 다 오고 붙잡는 해골도 다 와서 고개를 돌린 뒤
const grabFromOf = (events: GameEvent[], arrive: number, hook: HookShot | null = null) => {
  const grab = events.find((e) => e.type === 'grabbed')
  if (grab?.type !== 'grabbed') return null
  const motions = motionsOf(events, arrive, hook)
  const drags = motions.filter((m) => m.event.type === 'skullDragged')
  const ends = motions
    .filter((m) => has(grab.at, m.event.to))
    .map((m) =>
      m.event.type === 'skullPushed'
        ? landOf(m.event) + SKULL.turn
        : m.event.type === 'skullDragged'
          ? m.event.hook.times.seats[m.event.index] + SKULL.turn
          : m.end,
    )
  return Math.max(
    arrive,
    readyAt(hook, drags),
    (nightfallAt(events, arrive) ?? 0) + SKULL.turn,
    ...ends,
  )
}

// arrive는 큐브가 제 길을 다 간 때
export const skullEnd = (
  events: GameEvent[],
  arrive: number,
  hook: HookShot | null = null,
  shove = NO_SHOVE,
) => {
  if (!isSkullMove(events)) return 0
  const grab = grabFromOf(events, arrive, hook)
  const dawn = dawnAt(events, arrive, hook)
  return Math.max(
    0,
    ...motionsOf(events, arrive, hook, shove).map((m) => m.end),
    dawn === null ? 0 : dawn + SKULL.dawn,
    grab === null ? 0 : grab + SKULL.grab,
    ...events.map((e) =>
      e.type === 'wriggled'
        ? SKULL.wriggle
        : e.type === 'released'
          ? SKULL.letGo + SKULL.release
          : e.type === 'blocked' && e.skull
            ? SKULL.stuck + SKULL.mend
            : e.type === 'skullStuck'
              ? SKULL.walk
              : 0,
    ),
  )
}

// 해골이 제 발로 걷거나 큐브에 밀려 그 칸에 닿는 때와 떠나는 때
export const skullTouch = (
  events: GameEvent[],
  p: Point,
  arrive: number,
  hook: HookShot | null = null,
  shove = NO_SHOVE,
) => {
  let at: number | null = null
  let leave: number | null = null
  for (const { event, start, end } of motionsOf(events, arrive, hook, shove)) {
    if (event.type === 'skullDragged') continue
    const pushed = event.type === 'skullPushed'
    if (same(event.from, p)) leave = start + (pushed ? SKULL.touch : 0)
    if (same(event.to, p))
      at = pushed ? start + landOf(event) + (event.spotted ? shove.late : 0) : end
  }
  return { arrive: at, leave }
}

interface SkullView {
  before: GameState
  game: GameState
  events: GameEvent[]
  moving: boolean
  dropping: boolean
  t: number
  elapsed: number // 이동이 시작한 뒤로 흐른 초
  arrive: number // 큐브가 제 길을 다 간 때
  thrown?: Throw | null // 눈에 들킨 큐브가 튕겨 나가는 구간
  hook?: HookShot | null
  ride?: (p: Point) => number // 그 칸 발판이 오르내린 몫 0~1
}

// 그 순간 판 전체의 해골 값, 멈춘 뒤에는 마지막 수의 끝 모습
export const skullScene = ({
  before,
  game,
  events,
  moving,
  dropping,
  t,
  elapsed,
  arrive,
  thrown = null,
  hook = null,
  ride = () => 0,
}: SkullView) => {
  const live = moving && !dropping
  const shown = dropping || game.skulls.length === 0 ? [] : events
  return {
    before,
    game,
    events: shown,
    dropping,
    t,
    s: live ? elapsed : Infinity,
    motions: live ? motionsOf(events, arrive, hook, shoveStart(thrown)) : [],
    grabFrom: live ? grabFromOf(events, arrive, hook) : null,
    thrown,
    ride,
    restore: dropping
      ? smooth(clamp01((t * restartDuration(game.boxes.length, game.stones.length)) / 0.24))
      : 1,
  }
}

export type SkullScene = ReturnType<typeof skullScene>

export interface SkullLook extends SkullPose {
  on: boolean
  boss: boolean // 집으로 가는 해골의 다른 색
  glow: number // 어둠 속 눈 점 세기
  hop: number // 바닥에서 뜬 px
  lift: number // 재시작에 처음 자리 위로 뜬 층 수
  opacity: number
}

export const NO_SKULL: SkullLook = {
  ...SKULL_REST,
  on: false,
  boss: false,
  glow: GLOW,
  hop: 0,
  lift: 0,
  opacity: 1,
}

const REST: SkullLook = { ...NO_SKULL, on: true }

// a쪽에서 b쪽으로 가까운 쪽으로 돌리는 각도, 없으면 앞
export const swing = (a: Direction | undefined, b: Direction | undefined, p: number) => {
  const [from, to] = [AIM[a ?? 'down'].angle, AIM[b ?? 'down'].angle]
  return from + (((((to - from + 180) % 360) + 360) % 360) - 180) * p
}

const gazeOf = (state: GameState, p: Point) => state.gazes.find((g) => same(g, p))?.direction

const faceToward = (from: Point, to: Point): Direction =>
  to.x > from.x ? 'right' : to.x < from.x ? 'left' : to.y > from.y ? 'down' : 'up'

// 큐브가 닿으면 갈라지고 land에 멈춘 뒤 다시 맞춰지는 모습, late는 밀리기 시작한 뒤에 닿는 초
const crumbleLook = (s: number, land: number, late = 0): SkullLook => ({
  ...REST,
  split: track(s, [
    [SKULL.touch + late, 0],
    [SKULL.crumble + late, 0.05],
    [land, 0.05],
    [land + SKULL.mend, 0],
  ]),
})

// 붙잡힌 큐브 쪽으로 다가앉은 모습
const heldLook = (face: Direction): SkullLook => ({
  ...REST,
  face,
  heading: AIM[face].angle,
  near: SKULL.near,
  lean: SKULL.lean,
  eye: HELD_EYE,
  glow: 1,
})

// 버둥대는 큐브를 놓치지 않는 몸짓
const wriggleLook = (face: Direction, s: number): SkullLook => ({
  ...heldLook(face),
  lean: track(s, [
    [0, SKULL.lean],
    [SKULL.tug, 0.11],
    [SKULL.wriggle, SKULL.lean],
  ]),
  eye: track(s, [
    [0, HELD_EYE],
    [SKULL.tug, 1.8],
    [SKULL.wriggle, HELD_EYE],
  ]),
})

// 걸음과 다가앉기를 한 번에 잇는 거리 칸, 걸음이 끝나는 때 한 칸
const glideTo = (s: number) => {
  const p = clamp01(s / 0.32)
  return (1 + SKULL.near) * lerp(smooth(p), easeOut(p), 0.28)
}

// 걸음에 이어 한 번에 다가앉으며 턱을 벌렸다 다무는 모습, 입이 안 보이는 뒷모습은 턱이 밑에서 떨려 보여 제외
// glided는 걸어온 쪽 그대로 이어서 무는 해골
const grabLook = (face: Direction, heading: number, s: number, glided: boolean): SkullLook => {
  const press = smooth(clamp01((s + SKULL.lead) / (0.2 + SKULL.lead)))
  const bite = smooth(clamp01((s - 0.08) / 0.16))
  const front = face === 'right' || face === 'down'
  return {
    ...REST,
    face,
    heading,
    near: glided ? Math.max(0, glideTo(s + SKULL.walk) - 1) : SKULL.near * press,
    lean: lerp(
      glided ? SKULL.glide * smooth(clamp01((s + SKULL.walk) / 0.08)) : 0,
      SKULL.lean,
      press,
    ),
    jaw: front
      ? track(s, [
          [-SKULL.lead, 0],
          [0.08, 3.5],
          [0.2, 0],
        ])
      : 0,
    eye: lerp(1, HELD_EYE, bite),
    glow: lerp(GLOW, 1, bite),
  }
}

// 붙잡던 자세 held를 펴며 heading 쪽을 보는 모습
const loosenLook = (held: SkullLook, t: number, heading: number): SkullLook => {
  const p = smooth(t)
  return {
    ...held,
    heading: lerp(held.heading, heading, p),
    near: lerp(held.near, 0, p),
    lean: lerp(held.lean, 0, p),
    eye: lerp(held.eye, 1, p),
    glow: lerp(held.glow, GLOW, p),
  }
}

const releaseLook = (face: Direction, s: number): SkullLook =>
  s <= SKULL.letGo
    ? wriggleLook(face, s)
    : loosenLook(
        wriggleLook(face, SKULL.letGo),
        clamp01((s - SKULL.letGo) / SKULL.release),
        AIM[face].angle,
      )

const OFFSET: Record<Direction, Point> = {
  up: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
}

const stepOf = (p: Point, direction: Direction) => ({
  x: p.x + OFFSET[direction].x,
  y: p.y + OFFSET[direction].y,
})

// 큐브 쪽으로 고개를 돌린 정도, 붙잡기가 시작하는 때 끝
const turnAt = ({ grabFrom, s }: SkullScene) =>
  smooth(clamp01((s - (grabFrom ?? 0)) / SKULL.turn + 1))

// 평지를 걸어온 쪽 그대로 이어서 무는 해골
const isGlided = ({ game, grabFrom }: SkullScene, { event, end }: Motion) =>
  event.type === 'skullWalked' &&
  event.rise === 0 &&
  end === grabFrom &&
  faceToward(event.from, event.to) === faceToward(event.to, game.player)

const isBoss = (state: GameState, p: Point) => state.skulls.some((s) => s.boss && same(s, p))

// 이 수에 끌려와 p에 앉은 해골
const draggedTo = ({ motions }: SkullScene, p: Point) =>
  motions.flatMap(({ event }) =>
    event.type === 'skullDragged' && same(event.to, p) ? [event] : [],
  )[0]

// p에서 움직이기 시작하는 해골이 보던 쪽, 끌려온 해골과 밀린 해골은 그 전 칸 기준
const startGaze = (scene: SkullScene, p: Point) => {
  const from = draggedTo(scene, p)?.from ?? p
  const pushed = scene.motions.find((m) => m.event.type === 'skullPushed' && same(m.event.to, from))
  return gazeOf(scene.before, pushed?.event.from ?? from)
}

// p에 온 뒤 튕겨 나온 큐브에 다시 밀린 해골이 멈춘 칸
const restOf = ({ motions }: SkullScene, p: Point) =>
  motions.find(({ event }) => event.type === 'skullPushed' && event.spotted && same(event.from, p))
    ?.event.to ?? p

// 튕겨 나온 큐브에 밀리는 해골이 이 수에 그 칸으로 걸어온 쪽
const cameBy = ({ motions }: SkullScene, event: Walked | Pushed) => {
  if (event.type !== 'skullPushed' || !event.spotted) return undefined
  const walk = motions.find((m) => m.event.type === 'skullWalked' && same(m.event.to, event.from))
  return walk && faceToward(walk.event.from, walk.event.to)
}

const standingLook = (scene: SkullScene, p: Point): SkullLook => {
  const { before, game, events, dropping, s } = scene
  const now = has(game.skulls, p)
  if (dropping) {
    const left = has(before.skulls, p)
    const old = loosenLook(
      has(grabbers(before), p)
        ? heldLook(faceToward(p, before.player))
        : { ...REST, heading: swing('down', gazeOf(before, p), 1) },
      scene.restore,
      0,
    )
    if (!now) return left ? { ...old, opacity: 1 - scene.restore } : NO_SKULL
    if (left) return old
    const { boxes, stones } = game
    const drop = restartDrop(scene.t, boxes.length, boxes.length, stones.length)
    return { ...REST, lift: drop.lift, opacity: drop.opacity }
  }
  if (!now) return NO_SKULL
  const motion = scene.motions.findLast((m) => same(m.event.to, p))
  if (motion && s < motion.end) return NO_SKULL

  const face = faceToward(p, game.player)
  let grabbed = false
  let released = false
  let wriggled = false
  let blocked = false
  let twitched = false
  for (const e of events) {
    if (e.type === 'grabbed' && has(e.at, p)) grabbed = true
    else if (e.type === 'released' && has(e.at, p)) released = true
    else if (e.type === 'wriggled') wriggled = true
    else if (e.type === 'blocked' && e.skull && same(stepOf(before.player, e.direction), p))
      blocked = true
    else if (e.type === 'skullStuck' && same(e.at, p)) twitched = true
  }
  if (released) return releaseLook(face, s)
  if (grabbed) {
    const heading =
      motion && motion.event.type !== 'skullDragged'
        ? AIM[face].angle
        : swing(startGaze(scene, p), face, turnAt(scene))
    const glided = motion !== undefined && isGlided(scene, motion)
    return grabLook(face, heading, s - (scene.grabFrom ?? 0), glided)
  }
  if (blocked) return { ...crumbleLook(s, SKULL.stuck), heading: swing('down', gazeOf(game, p), 1) }
  if (twitched) {
    const hop = SKULL.twitch * Math.sin(Math.PI * clamp01(s / SKULL.walk))
    return { ...REST, heading: swing('down', gazeOf(game, p), 1), hop }
  }
  if (!has(grabbers(game), p)) {
    const from = motion ? gazeOf(game, p) : gazeOf(before, p)
    return { ...REST, heading: swing(from, gazeOf(game, p), smooth(clamp01(s / SKULL.turn))) }
  }
  return wriggled ? wriggleLook(face, s) : heldLook(face)
}

// 칸 하나에 멈춰 선 해골 모습, 이 수에 걸어오거나 밀려 오는 동안의 도착 칸은 제외
export const skullLookOf = (scene: SkullScene, p: Point): SkullLook => {
  const look = standingLook(scene, p)
  if (!look.on) return look
  return { ...look, boss: isBoss(has(scene.game.skulls, p) ? scene.game : scene.before, p) }
}

export interface SkullFrame {
  x: number // 칸 좌표, 지금 자리
  y: number
  from: Point
  to: Point
  level: number
  fromLevel: number
  toLevel: number
  sunk: boolean // 떠난 칸 높이 아래로 내려간 동안
  low: boolean // 도착 칸 윗면보다 낮은 동안
  waiting: boolean // 문이 열리거나 큐브가 튕겨 오기를 기다리는 동안
  ground: number // 그림자 진하기, 층 사이에 뜬 동안 옅어짐
  pushed: boolean
  boss: boolean
  look: SkullLook
  cell?: Point // 갈고리에 걸린 해골을 그리는 칸
}

// 막대 다리는 칸보다 좁아 해골 그림자 제외
export const skullGround = (state: GameState, p: Point) =>
  state.bars.some((bar) => has(barCells(bar), p)) ? 0 : 1

// 갈고리에 걸린 해골, 보던 쪽 그대로 떠서 오다 앉으며 갈라졌다 다시 맞춰지는 모습
const draggedFrame = (scene: SkullScene, event: Dragged): SkullFrame => {
  const { from, to, drop, hook, index } = event
  const { x, y, lift, land, seat } = dragsAt(hook, scene.s)[index]
  const fromLevel = standHeight(scene.before, from)
  const level = fromLevel + Math.min(0, lift) / TILE.layer
  const grabbed = scene.events.some((e) => e.type === 'grabbed' && has(e.at, to))
  const face = faceToward(to, scene.game.player)
  const gaze = startGaze(scene, to)
  const heading = swing(gaze, grabbed ? face : gaze, grabbed ? turnAt(scene) : 0)
  const cell = dragCell({ x, y })
  const back = { x: Math.floor(x + 1e-6), y: Math.floor(y + 1e-6) }
  // 구덩이, 다른 높이 바닥, 그대로 놓인 막대 다리는 그림자 제외
  const groundAt = (p: Point) =>
    rawHeight(scene.before, p) === Math.round(level)
      ? Math.max(skullGround(scene.before, p), skullGround(scene.game, p))
      : 0
  const frac = level - Math.floor(level)
  return {
    x,
    y,
    from,
    to,
    level,
    fromLevel,
    toLevel: fromLevel - drop,
    sunk: level < fromLevel,
    low: false,
    waiting: false,
    ground:
      (1 - clamp01(4 * Math.min(frac, 1 - frac))) *
      lerp(groundAt(back), groundAt(cell), x - back.x + (y - back.y)),
    pushed: false,
    boss: isBoss(scene.before, from),
    look: {
      ...(grabbed ? grabLook(face, heading, scene.s - (scene.grabFrom ?? 0), false) : REST),
      heading,
      hop: Math.max(0, lift),
      split: same(from, to)
        ? 0
        : track(scene.s, [
            [land, 0],
            [seat, 0.05],
            [seat + SKULL.mend, 0],
          ]),
    },
    cell,
  }
}

const frameOf = (scene: SkullScene, motion: Motion): SkullFrame => {
  const { event, start } = motion
  if (event.type === 'skullDragged') return draggedFrame(scene, event)
  const grabbed = scene.events.some((e) => e.type === 'grabbed' && has(e.at, event.to))
  const glided = grabbed && isGlided(scene, motion)
  const s = scene.s - start
  const seat = draggedTo(scene, event.from)
  const fromLevel = seat
    ? standHeight(scene.before, seat.from) - seat.drop
    : standHeight(scene.before, event.from)
  const pushed = event.type === 'skullPushed'
  const thrown = pushed && event.spotted ? scene.thrown : null
  const swerve = thrown?.swerve
  const toLevel = pushed
    ? fromLevel - (event.result === 'fell' ? (event.drop ?? 1) : 0)
    : fromLevel + event.rise
  let gone: number
  let level = fromLevel
  let hop = 0
  let look = REST
  if (pushed) {
    const late = swerve?.late ?? 0
    const land = landOf(event) + late
    gone = thrown?.swerve
      ? swerveGone(thrown, scene.s)
      : easeOut(clamp01((s - SKULL.touch) / (SKULL.slide - SKULL.touch)))
    if (event.result === 'fell')
      level = lerp(fromLevel, toLevel, easeIn(clamp01((s - 0.18 - late) / (land - 0.18 - late))))
    look = crumbleLook(s, land, thrown ? thrown.touch - thrown.hit : 0)
  } else {
    const secs = walkSeconds(event.rise)
    const p = clamp01(s / secs)
    if (event.rise < 0) {
      gone = smooth(clamp01(s / SKULL.walk))
      const f = clamp01((s - 0.12) / (secs - 0.12))
      level = lerp(fromLevel, toLevel, easeIn(f))
      hop = s <= 0.12 ? SKULL.hop * easeOut(clamp01(s / 0.12)) : SKULL.hop * (1 - f)
    } else if (event.rise > 0) {
      gone = smooth(p)
      level = lerp(fromLevel, toLevel, easeOut(Math.min(1, p / 0.6)))
      hop = SKULL.climbHop * Math.sin(Math.PI * p)
    } else {
      gone = glided ? Math.min(1, glideTo(s)) : smooth(p)
      look = {
        ...REST,
        face: faceToward(event.from, event.to),
        lean: track(s, [
          [0, 0],
          [0.08, SKULL.glide],
          [0.12, SKULL.glide],
          [SKULL.walk - SKULL.lead, 0],
        ]),
      }
    }
  }
  const rest = restOf(scene, event.to)
  const heading = swing(
    cameBy(scene, event) ?? startGaze(scene, event.from),
    gazeOf(scene.game, rest),
    pushed ? turnAt(scene) : smooth(clamp01(s / SKULL.turn)),
  )
  const bite = scene.s - (scene.grabFrom ?? 0)
  if (grabbed && (glided || pushed || bite >= -SKULL.lead))
    look = {
      ...grabLook(faceToward(event.to, scene.game.player), heading, bite, glided),
      split: look.split,
    }
  const frac = level - Math.floor(level)
  // 오르내리는 발판으로 가는 해골은 발판과 같은 빠르기로 따라가는 높이
  const lift = scene.game.stage.entities.some((e) => e.type === 'lift' && same(e, event.to))
  const riding = lift ? (standHeight(scene.game, event.to) - toLevel) * scene.ride(event.to) : 0
  return {
    x: lerp(event.from.x, event.to.x, gone),
    y: lerp(event.from.y, event.to.y, gone),
    from: event.from,
    to: event.to,
    level: level + riding,
    fromLevel,
    toLevel: lift ? standHeight(scene.game, event.to) : toLevel,
    sunk: level + riding < fromLevel,
    low: level < toLevel,
    waiting: scene.s < (thrown?.last ?? start),
    pushed,
    boss: isBoss(scene.game, rest),
    ground:
      (1 - clamp01(4 * Math.min(frac, 1 - frac))) *
      lerp(skullGround(scene.before, event.from), skullGround(scene.game, event.to), gone),
    look: { ...look, heading, hop },
  }
}

// 걸어가거나 밀려 가는 해골들의 지금 자리, 화면 뒤쪽 해골부터 그리는 순서
export const movingSkulls = (scene: SkullScene): SkullFrame[] =>
  scene.motions
    .filter((m) => scene.s >= m.since && scene.s < m.end)
    .map((m) => frameOf(scene, m))
    .sort((a, b) => a.x + a.y - (b.x + b.y))

// 붙잡힌 큐브가 해골 빛으로 물든 몫
export const cubeTint = (scene: SkullScene) => {
  const { events, s, grabFrom, game } = scene
  const wriggled = events.some((e) => e.type === 'wriggled')
  const released = events.some((e) => e.type === 'released')
  const [fade, end, rest] = released
    ? [SKULL.letGo, SKULL.letGo + SKULL.release, 0]
    : [0.15, SKULL.wriggle, SKULL.tint]
  if (wriggled)
    return track(s, [
      [0, SKULL.tint],
      [SKULL.tug, 0.6],
      [fade, 0.6],
      [end, rest],
    ])
  if (grabFrom !== null) return SKULL.tint * smooth(clamp01((s - grabFrom) / SKULL.grab))
  return grabbers(game).length > 0 ? SKULL.tint : 0
}

// 버둥대는 큐브가 누른 쪽으로 밀렸다 돌아오는 칸, 해골 쪽이면 부딪혀 덜 감
export const wriggleAt = (state: GameState, direction: Direction, s: number) => {
  const toward = has(state.skulls, stepOf(state.player, direction))
  const shift = track(s, [
    [0, 0],
    [SKULL.tug, toward ? 0.03 : 0.07],
    [SKULL.wriggle, 0],
  ])
  return {
    x: state.player.x + OFFSET[direction].x * shift,
    y: state.player.y + OFFSET[direction].y * shift,
  }
}
