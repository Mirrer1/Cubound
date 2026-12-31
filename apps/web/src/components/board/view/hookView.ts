import { clamp01 } from './cellView'
import { isoEllipse } from './kegView'
import { blend, shade } from './shadeView'
import { TILE, blockFaces } from '@/game/iso'

export type Vec = [number, number]
export type Spot3 = [number, number, number] // u, v 칸과 z px

export const HOOK = {
  plate: 0.4, // 쇠판 반 폭 칸
  plateTop: 1.5,
  hole: 0.13, // 가운데 구멍 반지름 칸
  post: { u: 0.345, v: -0.345, half: 0.055, top: 5.5, socket: 0.55 },
  stand: -45, // 서 있을 때 앞면이 놓인 각도
  chain: 1.6, // 사슬 반 두께 px
  bite: 1.2, // 끝이 면 안으로 들어간 px
  pierced: 2.8, // 사슬이 꿰뚫은 구멍 반 폭 px
}

// 앞면 폭 px, 깊이 칸, 배율의 서 있을 때와 날 때 값
const WIDTH: Vec = [4, 5]
const DEPTH: Vec = [0.0425, 0.085]
const SCALE: Vec = [1, 1.05]

const HW = TILE.width / 2
const HH = TILE.height / 2

const between = ([a, b]: Vec, t: number) => a + (b - a) * t
const round = (n: number) => Math.round(n * 100) / 100
const polar = (deg: number): Vec => {
  const rad = (deg * Math.PI) / 180
  return [Math.cos(rad), Math.sin(rad)]
}

const go = ([x, y]: Vec, [dx, dy]: Vec, by: number): Vec => [x + dx * by, y + dy * by]
const gap = ([ax, ay]: Vec, [bx, by]: Vec) => Math.hypot(bx - ax, by - ay)
export const screen = ([u, v, z]: Spot3): Vec => [(u - v) * HW, (u + v) * HH - z]
const toward = (a: Vec, b: Vec): Vec => {
  const d = gap(a, b)
  return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]
}

// 자루 밑에서 뾰족한 끝까지 앞면 가운데 줄, 앞쪽 px와 높이 px
// 굽이는 반지름 7.5px 원 위의 직선 네 토막, 끝 토막은 안쪽 아래로 9px
const LOOP = [180, 125, 70, 15, -40].map((deg) => go([7.5, 12.5], polar(deg), 7.5))
const TAIL = 9
const LINE: Vec[] = [
  [0, 0],
  [0, 6],
  ...LOOP,
  go(LOOP[4], polar(-131), TAIL * 0.42),
  go(LOOP[4], polar(-131), TAIL),
]
// 가늘어지기 시작하는 굽이 가운데 꼭짓점, 붉은 끝이 시작하는 꼭짓점
const BEND = 4
const RUST = 7

const REST = LINE.map((_, i) =>
  LINE.slice(i + 1).reduce((sum, p, k) => sum + gap(LINE[i + k], p), 0),
)

interface Corner {
  at: Vec
  grow: Vec // 앞면 폭 1px마다 바깥으로 벌어지는 px
  thin: number // 끝 토막에서 줄어드는 깊이 비율
}

// 가운데 줄 꼭짓점의 바깥 쪽 1, 안쪽 -1 모서리, 굽이는 바깥만 1px 깎은 두 점
const corners = (i: number, side: 1 | -1): Corner[] => {
  const e0 = i > 0 ? toward(LINE[i - 1], LINE[i]) : toward(LINE[0], LINE[1])
  const e1 = i < LINE.length - 1 ? toward(LINE[i], LINE[i + 1]) : e0
  const half: Vec = [-e0[1] - e1[1], e0[0] + e1[0]]
  const size = Math.hypot(...half)
  const taper = i <= BEND ? 1 : (REST[i] / REST[BEND]) ** 0.75
  // 이등분선 길이 보정, size / 2는 꺾인 각도 반의 코사인
  const by = (side * taper) / (2 * (size / 2) * size)
  const corner = (at: Vec): Corner => ({
    at,
    grow: [half[0] * by, half[1] * by],
    thin: Math.min(1, REST[i] / TAIL),
  })
  return side > 0 && i >= 2 && i < RUST
    ? [corner(go(LINE[i], e0, -1)), corner(go(LINE[i], e1, 1))]
    : [corner(LINE[i])]
}

const strip = (from: number, to: number) => {
  const order = Array.from({ length: to - from + 1 }, (_, k) => from + k)
  return [
    ...order.flatMap((i) => corners(i, 1)),
    ...order.toReversed().flatMap((i) => corners(i, -1)),
  ]
}

const IRON = strip(0, RUST)
const POINT = strip(RUST, LINE.length - 1)

interface Spot {
  a: number // 밑동에서 앞쪽으로 px
  h: number
  thin: number
}

// 젖힌 각도와 굵기를 적용한 앞면 둘레
const outline = (list: Corner[], tilt: number, fly: number): Spot[] => {
  const [cos, sin] = polar(tilt)
  const [width, k] = [between(WIDTH, fly), between(SCALE, fly)]
  return list.map(({ at, grow, thin }) => {
    const [x, y] = go(at, grow, width)
    return { a: (x * cos - y * sin) * k, h: (x * sin + y * cos) * k, thin }
  })
}

const mid = (p: Spot, q: Spot, t: number): Spot => ({
  a: p.a + (q.a - p.a) * t,
  h: p.h + (q.h - p.h) * t,
  thin: p.thin + (q.thin - p.thin) * t,
})

// limit에서 자른 둘레, keep 1은 뒤쪽이 남고 -1은 앞쪽이 남는 조각
const cut = (spots: Spot[], limit: number, keep: 1 | -1): Spot[] =>
  spots.flatMap((p, i) => {
    const q = spots[(i + 1) % spots.length]
    const [pIn, qIn] = [p, q].map((s) => (limit - s.a) * keep >= 0)
    return [...(pIn ? [p] : []), ...(pIn !== qIn ? [mid(p, q, (limit - p.a) / (q.a - p.a))] : [])]
  })

// 밑동에서 잰 앞뒤 범위와 높이 범위 px
export const hookBounds = (tilt: number, fly: number) => {
  const spots = outline([...IRON, ...POINT], tilt, fly)
  const range = (list: number[]): Vec => [Math.min(...list), Math.max(...list)]
  return { ahead: range(spots.map((s) => s.a)), height: range(spots.map((s) => s.h)) }
}

export interface HookPose {
  angle: number // 앞면이 놓인 각도, +u가 0도이고 +v가 90도
  tilt: number // 뒤로 젖힌 각도
  fly: number // 서 있을 때 0, 날 때 1
  span?: Vec // 그리는 앞뒤 범위 px
}

// 갈고리 칸 윗면 중심에서 잰 색칠한 경로
export interface HookPaint {
  d: string
  tone: string
  sealed?: boolean // 맞닿은 면 사이로 뒤가 비치지 않게 메우는 제 색 테두리
  opacity?: number
}

const IRON_TONE = {
  top: 'var(--color-hook-rim)',
  left: shade('hook', 'left'),
  right: shade('hook', 'right'),
}
const RUST_TONE = {
  top: 'var(--color-hook-rust)',
  left: 'var(--color-hook-rust-left)',
  right: 'var(--color-hook-rust-right)',
}

const mixTone = (a: string, b: string, t: number) => {
  const share = Math.round(t * 20) / 20
  return share === 0 ? a : share === 1 ? b : blend(a, b, share)
}

// 면이 보는 가로 방향의 왼쪽 면 색 몫
const leftShare = ([u, v]: Vec) => clamp01((v - u + 1) / 2)

// 위를 보는 면의 윗면 색 몫, 깎은 모서리는 옆면과 윗면의 가운데
const topShare = (up: number) => (clamp01((up - 0.25) * 10) + clamp01((up - 0.75) * 10)) / 2

// 각도 angle로 한 칸 간 화면 길이 px
const cellLength = ([cu, cv]: Vec) => Math.hypot((cu - cv) * HW, (cu + cv) * HH)

const area = (list: Vec[]) =>
  list.reduce((sum, [x0, y0], i) => {
    const [x1, y1] = list[(i + 1) % list.length]
    return sum + x0 * y1 - x1 * y0
  }, 0)

// 감김 방향을 맞춘 다각형, 같은 색 조각을 한 경로로 묶을 때 겹친 곳이 비는 문제 방지
export const polygon = (list: Vec[]) => {
  const ordered = area(list) < 0 ? list.toReversed() : list
  return `M${ordered.map(([x, y]) => `${round(x)},${round(y)}`).join(' ')}Z`
}

// base는 밑동 자리, side는 깊이 방향 앞뒤 끝 1과 -1
const placer = (angle: number, fly: number, base: Spot3) => {
  const [x, y] = screen(base)
  const face = polar(angle)
  const deep = polar(angle + 45 * (1 + fly))
  const unit = 1 / cellLength(face)
  const half = between(DEPTH, fly) / 2
  return ({ a, h, thin }: Spot, side: number, spare = 0): Vec => {
    const [u, v] = go([face[0] * a * unit, face[1] * a * unit], deep, side * (half * thin + spare))
    return [x + (u - v) * HW, y + (u + v) * HH - h]
  }
}

export const hookShape = (
  { angle, tilt, fly, span = [-Infinity, Infinity] }: HookPose,
  base: Spot3 = [0, 0, 0],
) => {
  const at = placer(angle, fly, base)
  const [du, dv] = polar(angle + 45 * (1 + fly))
  const deep: Vec = [(du - dv) * HW, (du + dv) * HH]
  const normal = polar(angle + 90)
  const near = normal[0] + normal[1] >= 0 ? 1 : -1
  const parts = [
    { list: IRON, tones: IRON_TONE },
    { list: POINT, tones: RUST_TONE },
  ].map(({ list, tones }) => ({
    tones,
    spots: cut(cut(outline(list, tilt, fly), span[0], -1), span[1], 1),
  }))
  // 쇠와 붉은 끝이 맞닿은 변과 자른 변은 쇠막대 속이라 옆면 제외
  const inner = (p: Spot, q: Spot) =>
    [p, q].every((s) => span.some((limit) => Math.abs(s.a - limit) < 1e-6)) ||
    [p, q].every((s) => seam.some((t) => Math.hypot(t.a - s.a, t.h - s.h) < 1e-6))
  const seam = outline([...corners(RUST, 1), ...corners(RUST, -1)], tilt, fly)
  const rims = parts
    .flatMap(({ spots, tones }) =>
      spots.map((p, i) => ({ p, q: spots[(i + 1) % spots.length], tones })),
    )
    .flatMap(({ p, q, tones }) => {
      const size = Math.hypot(q.a - p.a, q.h - p.h)
      const [[x0, y0], [x1, y1]] = [at(p, 0), at(q, 0)]
      if (size < 1e-6 || (x1 - x0) * deep[1] - (y1 - y0) * deep[0] <= 1e-6 || inner(p, q)) return []
      const [out, up] = [-(q.h - p.h) / size, (q.a - p.a) / size]
      const side = mixTone(tones.right, tones.left, leftShare([out * dv, -out * du]))
      return [
        {
          up,
          tone: mixTone(side, tones.top, topShare(up)),
          d: polygon([at(p, 1), at(q, 1), at(q, -1), at(p, -1)]),
        },
      ]
    })
    .sort((a, b) => a.up - b.up)
  const share = leftShare([normal[0] * near, normal[1] * near])
  const caps = parts
    .filter(({ spots }) => spots.length > 2)
    .map(({ spots, tones }) => ({
      tone: mixTone(tones.right, tones.left, share),
      d: polygon(spots.map((s) => at(s, near))),
    }))
  // 이어진 같은 색 면을 묶은 한 경로
  return [...rims, ...caps].reduce<HookPaint[]>((list, { d, tone }) => {
    const last = list.at(-1)
    if (last?.tone === tone) last.d += d
    else list.push({ d, tone, sealed: true })
    return list
  }, [])
}

// 끝이 박힌 면의 자국, face는 밑동에서 그 면까지 px
export const hookMark = (
  angle: number,
  tilt: number,
  face: number,
  base: Spot3 = [0, 0, 0],
): string => {
  const spots = cut(outline(POINT, tilt, 1), face, 1).filter((s) => Math.abs(s.a - face) < 1e-6)
  if (spots.length === 0) return ''
  const place = placer(angle, 1, base)
  const heights = spots.map((s) => s.h)
  const thin = Math.max(...spots.map((s) => s.thin))
  const [lo, hi] = [Math.min(...heights) - 1, Math.max(...heights) + 1]
  const corner = (h: number, side: number) => place({ a: face, h, thin }, side, 1 / 58)
  return polygon([corner(lo, -1), corner(hi, -1), corner(hi, 1), corner(lo, 1)])
}

// 사슬이 꿰뚫은 면의 구멍, at은 그 면의 사슬 가운데
const chainHole = (angle: number, [u, v, z]: Spot3) => {
  const [du, dv] = polar(angle + 90)
  const half = HOOK.pierced / 58
  const corner = (side: number, up: number) =>
    screen([u + du * half * side, v + dv * half * side, z + HOOK.pierced * up])
  return polygon([corner(-1, -1), corner(-1, 1), corner(1, 1), corner(1, -1)])
}

// 사슬 마디 사이 px와 마디가 차지하는 몫
const LINK = 6.4
const LINK_FILL = 0.55

export interface ChainSpan {
  from: Spot3 // 받침 쪽 끝, z는 사슬 가운데 높이
  to: Spot3
  left: number // to에서 갈고리 밑동까지 남은 사슬 길이 px
}

export interface ChainShape {
  band: string
  links: [string, string] // 번갈아 놓인 두 밝기 마디
  low: string // 아랫단
}

// 화면 두 점을 잇는 띠, from과 to는 가운데에서 화면 아래쪽으로 잰 두께 범위 px
const ribbon = (a: Vec, b: Vec, from: number, to: number) => {
  const [dx, dy] = toward(a, b)
  const down: Vec = dx < 0 ? [dy, -dx] : [-dy, dx]
  return polygon([go(a, down, from), go(b, down, from), go(b, down, to), go(a, down, to)])
}

export const chainLength = (from: Spot3, to: Spot3) => gap(screen(from), screen(to))

export const chainShape = ({ from, to, left }: ChainSpan): ChainShape => {
  const [a, b] = [screen(from), screen(to)]
  const length = gap(a, b)
  const at = (d: number) => go(b, toward(b, a), d - left)
  const links: [string, string] = ['', '']
  for (let i = Math.floor(left / LINK); i * LINK < left + length; i++) {
    const [near, far] = [Math.max(left, i * LINK), Math.min(left + length, (i + LINK_FILL) * LINK)]
    if (far - near > 1e-6) links[i % 2] += ribbon(at(far), at(near), -HOOK.chain, 0.4)
  }
  return {
    band: ribbon(a, b, -HOOK.chain, HOOK.chain),
    links,
    low: ribbon(a, b, 0.8, HOOK.chain),
  }
}

const chainPaint = ({ band, links, low }: ChainShape): HookPaint[] => [
  { d: band, tone: 'var(--color-iron)' },
  { d: links[0], tone: 'var(--color-chain)' },
  { d: links[1], tone: 'var(--color-chain-dim)' },
  { d: low, tone: 'var(--color-chain-low)' },
]

// 윗면 가운데가 top인 쇠 블록
const block = (top: Spot3, half: number, depth: number): HookPaint[] => {
  const [x, y] = screen(top)
  const faces = blockFaces(x, y, TILE.width * half * 2, depth)
  return (['left', 'right', 'top'] as const).map((face) => ({
    d: `M${faces[face]}Z`,
    tone: shade('hook', face),
  }))
}

const holePaint = (d: string): HookPaint => ({ d, tone: 'var(--color-hook-hole)' })

const { post } = HOOK
const ON_POST: Spot3 = [post.u, post.v, post.top]
export const STAND_POSE: HookPose = { angle: HOOK.stand, tilt: 0, fly: 0 }

const { rx, ry } = isoEllipse(HOOK.hole)

// 가운데에 구멍이 난 쇠판
export const HOOK_PLATE = [
  ...block([0, 0, HOOK.plateTop], HOOK.plate, HOOK.plateTop),
  holePaint(
    `M${-rx},${-HOOK.plateTop}a${rx},${ry} 0 1 0 ${2 * rx},0a${rx},${ry} 0 1 0 ${-2 * rx},0Z`,
  ),
]

const POST = block(ON_POST, post.half, post.top - HOOK.plateTop)

// 받침에 선 갈고리
export const HOOK_STAND = [...POST, ...hookShape(STAND_POSE, ON_POST)]

// 갈고리가 빠져 구멍이 드러난 받침
export const HOOK_POST = [
  ...POST,
  holePaint(`M${blockFaces(...screen(ON_POST), TILE.width * post.half * post.socket * 2, 0).top}Z`),
]

// 나는 갈고리와 사슬, 끌려오는 것 그림자의 한 조각, 자리는 갈고리 칸에서 잰 값
export type HookItem =
  | { kind: 'shadow'; spots: Vec[]; sink: number; opacity: number }
  | { kind: 'mark' | 'hook'; at: Spot3; pose: HookPose }
  | { kind: 'chain'; from: Spot3; to: Spot3; left: number }
  | { kind: 'hole'; at: Spot3; angle: number }

export const hookPaint = (item: HookItem): HookPaint[] => {
  switch (item.kind) {
    case 'shadow':
      return [{ d: polygon(item.spots.map(([u, v]) => screen([u, v, -item.sink]))), tone: 'black' }]
    case 'mark': {
      const { angle, tilt, span } = item.pose
      return [{ d: hookMark(angle, tilt, span?.[1] ?? 0, item.at), tone: 'var(--color-hook-mark)' }]
    }
    case 'hook':
      return hookShape(item.pose, item.at)
    case 'chain':
      return chainPaint(chainShape(item))
    case 'hole':
      return [holePaint(chainHole(item.angle, item.at))]
  }
}
