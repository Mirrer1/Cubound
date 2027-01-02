import { type NightLight, VEIL_STEPS, cellVeil, lightReach, pileVeil } from '../view'
import { clamp01 } from './curveFrame'
import { rawHeight, same, standHeight } from '@/game/rules'
import type { GameState, Point } from '@/game/types'

// 빛보다 높은 벽 옆면이 받는 빛의 몫
const WALL_LIGHT = 0.5
// 빛보다 한 층 낮은 칸 윗면이 받는 빛의 몫
const LOW_LIGHT = 0.6
// 빛과 같거나 낮은 칸 옆면이 받는 빛의 몫
const DROP_LIGHT = 0.6
// 높은 벽 옆면을 비추는 낮은 빛의 칸 거리, 1.5칸부터 줄어 2칸에서 꺼짐
const WALL_REACH = { from: 1.5, to: 2 }

const braziers = (game: GameState): Point[] =>
  (game.stage.fire ?? []).flatMap((row, y) =>
    [...row].flatMap((c, x) => (c === '@' ? [{ x, y }] : [])),
  )

const lightHeight = (state: GameState, p: Point) => ({
  h: standHeight(state, p),
  boxed: state.boxes.some((q) => same(q, p)),
})

// 큐브, 타는 숯, 화로의 빛, 이번 수에 켜지거나 꺼지는 숯은 세기를 이어 바꿈
export const nightLights = (
  prev: GameState | null,
  game: GameState,
  t: number,
  cube: { x: number; y: number; level?: number },
  settled?: number, // 큐브 빛을 출발 칸 0이나 도착 칸 1에 둔 값
  dropping = false, // 다시 시작해 내려앉는 중, 큐브가 아직 안 온 자리에 큐브 빛을 안 켬
  lifting = false, // 이 수 끝에 어둠이 걷힘, 떠나는 칸 빛을 끄지 않음(꺼졌다 밝아지면 그 칸 물건이 까맣게 깜빡임)
  warped = false, // 짝 칸으로 건너는 수
  lighting = t, // 새로 붙는 불빛의 진행도
): NightLight[] => {
  const before = prev?.burning ?? game.burning
  const has = (list: Point[], p: Point) => list.some((q) => same(q, p))
  const spot = (p: Point, weight: number) => ({
    ...p,
    ...lightHeight(game, p),
    wide: false,
    weight,
  })
  // 칸에 붙은 큐브 빛, 큐브가 간 몫만큼 떠나는 칸에서 도착 칸으로 넘어가는 세기
  const from = prev?.player ?? game.player
  const to = game.player
  const arrived = settled ?? snap(cubeArrived(prev, game, cube, warped))
  // 떠나는 칸 빛은 폭발에 깎이기 전 높이 기준
  const cubeLight = (p: Point, flame: number, weight: number) => ({
    ...p,
    ...lightHeight(same(p, to) ? game : (prev ?? game), p),
    wide: flame > 0,
    weight,
    cube: true,
  })
  // 큐브가 떠나는 칸에 이번 수에 붙는 불, 처음부터 다 켠 불빛
  // 0부터 켜면 큐브 빛이 꺼지는 사이 한 번 어두워졌다 밝아지는 다리(21-1 31수)
  const catching =
    !dropping && !lifting && has(game.burning, from) && !has(before, from) && !same(from, to)
  // 제자리에서 든 불을 숯에 옮기는 수, 숯에 불이 붙는 동안 넓던 큐브 빛에서 좁은 큐브 빛으로 넘어가는 세기
  // 수 처음에 바로 좁히면 넓은 빛에 보이던 벽이 한 번에 까매졌음(21-3 7수)
  const handing =
    !dropping && prev !== null && same(from, to) && prev.flame > 0 && game.flame !== prev.flame
  const crossed = handing ? snap(t) : arrived
  const cubeLights = dropping
    ? []
    : [
        cubeLight(to, game.flame, crossed),
        ...(crossed < 1 || lifting
          ? [cubeLight(from, prev?.flame ?? game.flame, lifting ? 1 : 1 - crossed)]
          : []),
      ]
  // 어둠이 걷히는 수의 불빛은 수 처음 세기, 걷히는 내내 불빛 둘레 칸 빛 지도를 다시 그리는 무거운 장면 방지
  const kindled = lifting ? 0 : snap(t)
  return [
    ...cubeLights,
    ...game.burning.map((p) =>
      spot(p, has(before, p) || (catching && same(p, from)) ? 1 : lifting ? 0 : snap(lighting)),
    ),
    // 꺼지는 불빛은 재가 되기 전 높이 기준
    ...before
      .filter((p) => !has(game.burning, p))
      .map((p) => ({ ...spot(p, 1 - kindled), ...lightHeight(prev ?? game, p) })),
    ...braziers(game).map((p) => spot(p, 1)),
  ]
}

// 칸 윗면과 옆면 빛 지도, fall은 옆면 빛 중 위에서 오는 몫 0~1, 그만큼 아래로 어두워짐
// rise는 칸 윗면에서 아래 빛까지 층 수, 아래 빛 몫은 거기서 위로 어두워짐
export interface Veil {
  top: number[]
  sides: number[]
  fall?: number
  rise?: number
}

// 타지 않은 숯 벽 더미가 얹힌 칸
const heldBy = (game: GameState, q: Point) => {
  const at = { x: Math.round(q.x), y: Math.round(q.y) }
  return (game.stage.fire?.[at.y]?.[at.x] ?? '.') === '#' && !game.ashes.some((a) => same(a, at))
}

// 칸의 보이는 앞 옆면이 딱 한 층인지, 앞 두 칸 중 낮은 칸과의 높이 차
const shortSides = (game: GameState, q: Point, h: number) => {
  const x = Math.round(q.x)
  const y = Math.round(q.y)
  const front = Math.min(game.heights[y + 1]?.[x] ?? -1, game.heights[y]?.[x + 1] ?? -1)
  // 앞 칸이 같거나 높아 옆면이 안 보이는 칸은 제외, 받침 윗면 앞 꼭짓점만 숯 밑에 회색으로 튀어나와 보였음(21-3 39수)
  return h - front === 1
}

// 숯 벽 칸 받침 타일이 가장 어두워지는 값, 숯 덩이(칸 밝은 쪽 절반)보다 한 단계 어둡게
const HELD_STEP = 0.35
// 숯 벽 칸 받침은 다른 타일처럼 빛 지도 그라데이션, 다만 숯보다 한 단계 어두운 값보다 까매지지 않음
// 빛 지도대로만 두면 받침 앞쪽과 옆면이 까매 숯이 떠 보였음(21-2 38수)
// 앞 칸보다 1층 이하로 높은 칸만(옆면이 짧은 칸), 옆면이 길게 내려가는 숯 기둥은 빛 지도대로
// 기둥까지 하면 빛 밖 기둥 옆면이 통째로, 윗면만 해도 먼 기둥 윗면이 평평하게 보였음(21-3 6수, 54수)
const helds = new WeakMap<object, Veil>()
const heldVeil = (veil: Veil) => {
  const hit = helds.get(veil)
  if (hit) return hit
  const pile = pileVeil(veil.top)
  const floor = pile + (1 - pile) * HELD_STEP
  const clamp = (list: number[]) =>
    list.some((v) => v > floor) ? list.map((v) => Math.min(v, floor)) : list
  const top = clamp(veil.top)
  const sides = veil.sides === veil.top ? top : clamp(veil.sides)
  const out =
    top === veil.top && sides === veil.sides
      ? veil
      : { top, sides, fall: veil.fall, rise: veil.rise }
  helds.set(veil, out)
  return out
}

// 두 빛 지도의 빛을 더한 어둠, 빛이 없는 쪽(어둠 1)은 그대로
const addLight = (a: number[], b: number[]): number[] => {
  if (a.length === 1 && b.length === 1) return [Math.max(0, a[0] + b[0] - 1)]
  const n = VEIL_STEPS * VEIL_STEPS
  const at = (list: number[], k: number) => (list.length === 1 ? list[0] : list[k])
  const out = Array.from({ length: n }, (_, k) => Math.max(0, at(a, k) + at(b, k) - 1))
  return out.every((v) => v === out[0]) ? [out[0]] : out
}

// 큐브가 출발 칸에서 도착 칸까지 간 몫 0~1
export const cubeArrived = (
  prev: GameState | null,
  game: GameState,
  cube: { x: number; y: number; level?: number },
  warped = false,
) => {
  const from = prev?.player ?? game.player
  const to = game.player
  // 짝 칸으로 건너면 큐브가 출구에 나타날 때 켜짐, 간 거리로 재면 입구로 걷는 동안 먼 출구가 미리 켜짐
  if (warped) return clamp01(1 - Math.hypot(cube.x - to.x, cube.y - to.y))
  const span = Math.hypot(to.x - from.x, to.y - from.y)
  const walked = Math.hypot(cube.x - from.x, cube.y - from.y)
  // 낮은 칸으로 떨어지는 수는 떨어진 높이까지 간 몫에 넣어 바닥에 닿을 때 다 켜짐
  // 가로 거리만 재면 큐브가 아직 떠 있는 동안 도착 칸이 다 켜짐
  const top = standHeight(prev ?? game, from)
  const drop = top - standHeight(game, to)
  if (prev && drop > 0 && cube.level !== undefined) {
    const fell = Math.min(drop, Math.max(0, top - cube.level))
    return clamp01((walked + fell) / (span + drop))
  }
  return span === 0 ? 1 : clamp01(walked / span)
}

// 빛이 1/8칸씩 옮겨 가는 자리, 그 사이에는 칸 막을 다시 안 그림
export const snap = (v: number) => Math.round(v * VEIL_STEPS) / VEIL_STEPS

// 칸 하나의 윗면과 옆면 빛 지도
// 칸보다 낮은 빛은 윗면에 닿지 않고 옆면만 비춤
// 거의 까만 옆면은 다 까맣게, 어둠 96%쯤 남은 벽 옆면끼리 모서리가 희미한 선으로 보였음(21-3 4수)
const SIDE_BLACK = 0.95
// 바뀔 값이 없으면 같은 배열, 윗면과 같은 옆면은 빈 글자로 넘겨 한 덩이로 그림
const darkSides = (values: number[]) => {
  if (!values.some((v) => v >= SIDE_BLACK && v < 1)) return values
  const out = values.map((v) => (v >= SIDE_BLACK ? 1 : v))
  return out.every((v) => v === out[0]) ? [out[0]] : out
}

// 옆면 빛 중 위 빛의 몫, 켜고 끄면 낮은 빛이 막 켜지는 수에 깊은 벽이 한 번에 고른 밝기로 바뀌었음(21-4 22수)
const fromAbove = (upper: number[], sides: number[]) => {
  const lit = (list: number[]) => list.reduce((sum, v) => sum + 1 - v, 0) / list.length
  const all = lit(sides)
  return all === 0 ? 1 : Math.round(Math.min(1, lit(upper) / all) * 20) / 20
}

type RawVeil = Veil & { raw: number[] } // 거의 까만 옆면을 까맣게 바꾸기 전 옆면 빛

const litVeil = (lights: NightLight[], q: Point, h: number): RawVeil => {
  // 빛보다 낮은 칸은 층마다 LOW_LIGHT씩 덜 밝게, 상자 위 빛의 층 셈은 상자 밑 땅 기준
  const above = lights
    .filter((l) => l.h >= h)
    .map((l) => {
      const ground = l.boxed ? l.h - 1 : l.h
      return ground > h ? { ...l, weight: l.weight * LOW_LIGHT ** (ground - h) } : l
    })
  const high = above.length < lights.length
  const wall = (share: number) => (v: number) => 1 - (1 - v) * share
  // 빛보다 높은 벽의 옆면은 바닥보다 덜 밝게, 바닥만큼 밝으면 빛 기둥처럼 보임
  // 낮은 빛 몫만 덜 밝게 더해, 큐브가 내려가는 수에 낮은 빛이 막 켜질 때 벽 옆면이 한 번에 바뀌지 않음
  // 면이 보는 쪽 빛만 그 면을 비춤, 칸 뒤 빛이 구덩이 안쪽 벽까지 밝혔음(21-4 28수)
  // 위 빛은 같은 줄까지, 벽보다 낮은 빛은 면 앞 칸부터
  const sideOf = (list: NightLight[], reach: number) => {
    const n = VEIL_STEPS
    const facing = (axis: 'x' | 'y') =>
      list
        .map((l) => ({ ...l, weight: l.weight * clamp01(reach + l[axis] - q[axis]) }))
        .filter((l) => l.weight > 0)
    const grid = (list: number[]) => (list.length === 1 ? Array<number>(n * n).fill(list[0]) : list)
    const left = grid(cellVeil(facing('y'), q.x, q.y))
    const right = grid(cellVeil(facing('x'), q.x, q.y))
    const out = left.map((v, k) => {
      if (k % n < n - 1) return v
      return Math.floor(k / n) < n - 1 ? right[k] : Math.min(v, right[k])
    })
    return out.every((v) => v === out[0]) ? [out[0]] : out
  }
  // 벽 옆면에 닿는 낮은 빛은 바로 옆과 대각선 칸 빛까지, 불 든 큐브의 넓은 빛이 두 칸 너머 높은 벽 옆면 끝만 비춰
  // 윗면은 까만 채 판자가 떠 보였음(21-3 31수)
  const near = (l: NightLight) => {
    const d = Math.max(Math.abs(l.x - q.x), Math.abs(l.y - q.y))
    return {
      ...l,
      weight: l.weight * clamp01((WALL_REACH.to - d) / (WALL_REACH.to - WALL_REACH.from)),
    }
  }
  // 옆면은 빛 높이와 상관없이 벽 몫, 낮은 칸으로 떨어지는 벽이 바닥만큼 밝으면 같은 층으로 읽힘
  const upper = sideOf(above, 1).map(wall(DROP_LIGHT))
  const lows = lights.filter((l) => l.h < h).map(near)
  const sides = high ? addLight(upper, sideOf(lows, 0).map(wall(WALL_LIGHT))) : upper
  const top = cellVeil(above, q.x, q.y)
  const reached = lows.filter((l) => l.weight > 0)
  const rise = reached.length > 0 ? h - Math.max(...reached.map((l) => l.h)) : 0
  const fall = high ? fromAbove(upper, sides) : 1
  return { top, sides: darkSides(sides), raw: sides, fall, rise }
}

// 빛 지도 저장, 칸에서 본 닿는 빛들의 자리, 넓이, 세기, 높이와 판 끝 변이 같으면 같은 값
// 빛은 1/8칸씩 옮겨 가 여러 프레임과 여러 칸이 한 값을 씀, 빛이 안 닿는 칸은 다 같은 열쇠
// 빛보다 높은 칸 여부는 안 닿는 빛까지 따져 옆면 셈이 저장 전과 같음
const VEIL_CACHE_SIZE = 4000
const veilCache = new Map<string, RawVeil>()

// 빛과 칸 사이가 빛보다 높은 벽으로 막힌 경우, 두 칸 떨어진 칸만 사이 칸이 있음
// 사이가 두 칸에 걸치면 둘 다 높을 때만 막힘
const shaded = (game: GameState, l: NightLight, q: Point) => {
  const [x, y] = [Math.round(q.x), Math.round(q.y)]
  if (Math.max(Math.abs(x - l.x), Math.abs(y - l.y)) < 2) return false
  const [mx, my] = [(l.x + x) / 2, (l.y + y) / 2]
  const xs = [...new Set([Math.floor(mx), Math.ceil(mx)])]
  const ys = [...new Set([Math.floor(my), Math.ceil(my)])]
  return xs.every((cx) => ys.every((cy) => (rawHeight(game, { x: cx, y: cy }) ?? -1) > l.h))
}

// 빛보다 낮은 대각선 칸은 사이 두 칸이 그 칸보다 낮거나 비면 막힘, 빛 칸 모서리 밑에 떠 보이는 빛 방지
const cornered = (game: GameState, l: NightLight, q: Point, h: number) => {
  const [x, y] = [Math.round(q.x), Math.round(q.y)]
  if (h >= l.h || Math.abs(x - l.x) !== 1 || Math.abs(y - l.y) !== 1) return false
  const side = (p: Point) => (rawHeight(game, p) ?? -1) >= h
  return !side({ x, y: l.y }) && !side({ x: l.x, y })
}

const veilKey = (lights: NightLight[], q: Point, h: number) => {
  const flag = (on: boolean | undefined) => (on ? 1 : 0)
  let key = `${flag(lights.some((l) => l.h < h))}`
  for (const l of lights) {
    const [dx, dy] = [l.x - q.x, l.y - q.y]
    if (Math.max(Math.abs(dx), Math.abs(dy)) >= lightReach(l.wide)) continue
    key += `|${dx},${dy},${flag(l.wide)},${l.weight},${flag(l.cube)},${l.h - h},${flag(l.boxed)}`
  }
  return key
}

// 수 처음과 끝 빛 지도 사이 값, 겹친 두 빛이 다른 빠르기로 바뀌어 수 도중 칸이 어두워졌다 밝아지는 일렁임 방지
const betweens = new Map<string, Veil>()
const unlit = ({ top }: Veil) => top.length === 1 && top[0] === 1
const between = (now: [string, RawVeil], start: [string, Veil], end: [string, Veil]) => {
  const [key, veil] = now
  if (key === start[0] || key === end[0]) return veil
  const id = `${key}~${start[0]}~${end[0]}`
  const hit = betweens.get(id)
  if (hit) return hit
  const at = (list: number[], k: number) => (list.length === 1 ? list[0] : list[k])
  const fit = (list: number[], a: number[], b: number[], edge = [1]) => {
    const size = Math.max(list.length, a.length, b.length, edge.length)
    const out = Array.from({ length: size }, (_, k) => {
      const [least, most] = [Math.min(at(a, k), at(b, k)), Math.max(at(a, k), at(b, k))]
      const v = Math.min(Math.max(at(list, k), least), most)
      return Math.min(v, Math.max(at(edge, k), least))
    })
    if (out.every((v, k) => v === at(list, k))) return list
    return out.every((v) => v === out[0]) ? [out[0]] : out
  }
  const top = fit(veil.top, start[1].top, end[1].top)
  // 새로 밝아지거나 다 어두워지는 칸의 벽은 제 밝기까지 윗면 앞 변과 같은 밝기, 윗면만 보이고 벽이 까만 면으로 남는 구간 방지
  const edge = unlit(start[1]) === unlit(end[1]) ? undefined : top
  const sides = fit(veil.raw, start[1].sides, end[1].sides, edge)
  const out =
    top === veil.top && sides === veil.sides
      ? veil
      : { top, sides, fall: veil.fall, rise: veil.rise }
  if (betweens.size >= VEIL_CACHE_SIZE) betweens.clear()
  betweens.set(id, out)
  return out
}

const rawVeil = (game: GameState, all: NightLight[], q: Point, h: number): [string, RawVeil] => {
  const lights = all.filter((l) => !shaded(game, l, q) && !cornered(game, l, q, h))
  // 같은 빛 배치는 저장한 값, 빛 밖 칸과 빛이 안 옮겨 간 프레임은 다시 안 셈
  const key = veilKey(lights, q, h)
  const hit = veilCache.get(key)
  const veil = hit ?? litVeil(lights, q, h)
  if (!hit) {
    if (veilCache.size >= VEIL_CACHE_SIZE) veilCache.clear()
    veilCache.set(key, veil)
  }
  return [key, veil]
}

// 빛 배치에서 칸마다 윗면과 옆면 빛 지도, edges는 수 처음과 끝 빛 배치
export const veilMap =
  (game: GameState, all: NightLight[], edges?: [NightLight[], NightLight[]]) =>
  (q: Point, h: number) => {
    const now = rawVeil(game, all, q, h)
    const veil = edges
      ? between(now, rawVeil(game, edges[0], q, h), rawVeil(game, edges[1], q, h))
      : now[1]
    return heldBy(game, q) && shortSides(game, q, h) ? heldVeil(veil) : veil
  }
