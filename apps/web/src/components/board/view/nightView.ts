import { TILE } from '@/game/iso'

export interface NightLight {
  x: number
  y: number
  h: number // 빛이 선 높이
  wide: boolean // 화로 불 붙은 큐브의 한 칸 더 넓은 빛
  weight: number // 켜지고 꺼지는 빛의 세기 0~1
  cube?: boolean // 큐브 빛, 움직이는 동안 출발 칸과 도착 칸에 나뉜 한 빛
  boxed?: boolean // 상자 위 빛, 낮은 칸 층 셈 기준은 상자 밑 땅
}

export const NIGHT_PRE = 0.22
export const VEIL_STEPS = 8

// 빛 칸 바깥 거리마다의 어둠, 빛 칸 쪽 변은 두 칸 평균
const KNOTS: Record<'normal' | 'wide', [number, number][]> = {
  normal: [
    [0.5, 0.475],
    [1, 0.75],
    [1.5, 1],
  ],
  wide: [
    [0.5, 0.4],
    [1, 0.6],
    [2, 0.9],
    [2.5, 1],
  ],
}

const smooth = (s: number) => s * s * (3 - 2 * s)

// 빛 가운데에서 체비셰프 거리 d칸에 남는 어둠
export const lightVeil = (d: number, wide: boolean) => {
  const knots = KNOTS[wide ? 'wide' : 'normal']
  if (d <= 0.5) return 0.2
  const i = knots.findIndex(([at]) => d <= at)
  if (i < 0) return 1
  const [d0, v0] = knots[i - 1]
  const [d1, v1] = knots[i]
  return v0 + (v1 - v0) * smooth((d - d0) / (d1 - d0))
}

// 불빛끼리는 더한 밝기, 큐브 빛과 불빛 사이는 밝은 쪽 밝기
// 큐브 빛까지 더하면 두 빛이 겹친 칸의 층 테두리가 사선 계단 무늬
const veilAt = (lights: NightLight[], px: number, py: number) => {
  // 큐브 빛 한 벌(출발 칸과 도착 칸)은 밝은 쪽을 쓰되, 두 빛이 함께 닿는 칸은 넘어가는 동안 약한 쪽 밝기 밑으로 안 떨어짐
  // (밝은 쪽만 고르면 빛이 넘어가는 동안 두 칸 사이 칸이 잠깐 어두워져 깜빡임)
  const cube: { light: number; weight: number }[] = []
  let rest = 1
  for (const { x, y, wide, weight, cube: own } of lights) {
    const d = Math.max(Math.abs(px - x), Math.abs(py - y))
    const light = 1 - lightVeil(d, wide)
    if (own) cube.push({ light, weight })
    else rest *= 1 - weight * light
  }
  const each = Math.max(0, ...cube.map((c) => c.weight * c.light))
  const both =
    cube.length === 2
      ? Math.min(cube[0].light, cube[1].light) * Math.min(1, cube[0].weight + cube[1].weight)
      : 0
  return Math.min(1 - Math.max(each, both), rest)
}

// 빛 가운데에서 이 거리(체비셰프) 밖 칸은 빛이 하나도 안 닿음, 칸 안 가장 가까운 점도 마지막 매듭 밖
// 보통 빛은 1.5칸, 넓은 빛은 2.5칸에서 어둠 1, 칸 반 폭을 더한 거리
export const lightReach = (wide: boolean) => (wide ? 3 : 2)
const quantize = (v: number) => Math.round(v * 50) / 50

// 칸 하나의 8x8 어둠, 행 먼저, 고르면 값 하나
// 옆면 띠 k번째 값, 왼쪽 면은 맨 앞 줄, 오른쪽 면은 맨 오른쪽 열
// 두 면이 만나는 모서리 띠는 그 면의 옆 띠 값, 한 면만 판 끝 쪽으로 사그라질 때 모서리 값을 같이 쓰면
// 어두운 면 끝에 밝은 세로줄이 남았음(21-3 4수)
const sideAt = (grid: number[], left: boolean, k: number) => {
  const n = VEIL_STEPS
  const i = Math.min(k, n - 2)
  return left ? grid[(n - 1) * n + i] : grid[i * n + n - 1]
}

export const cellVeil = (lights: NightLight[], x: number, y: number): number[] => {
  const near = lights.filter(
    (l) => Math.max(Math.abs(l.x - x), Math.abs(l.y - y)) < lightReach(l.wide),
  )
  if (near.length === 0) return [1]
  const step = 1 / VEIL_STEPS
  const values = Array.from({ length: VEIL_STEPS * VEIL_STEPS }, (_, k) =>
    quantize(
      veilAt(
        near,
        x - 0.5 + ((k % VEIL_STEPS) + 0.5) * step,
        y - 0.5 + (Math.floor(k / VEIL_STEPS) + 0.5) * step,
      ),
    ),
  )
  return values.every((v) => v === values[0]) ? [values[0]] : values
}

const HW = TILE.width / 2
const HH = TILE.height / 2
// 옆 칸과 겹쳐 바닥 테두리를 덮는 칸 둘레 비율, 고른 칸은 px
const EDGE = 0.006
const SEAM_PX = 1.5
const SPARE_PX = 4
// 판 끝 변을 넘겨 덮는 칸 비율, 약 1.5px
const OPEN_EDGE = 0.06

// 칸 윗면 위 (u, v) 자리의 화면 좌표, u와 v는 -0.5~0.5
const onTop = (cx: number, cy: number, u: number, v: number) =>
  `${cx + (u - v) * HW},${cy + (u + v) * HH}`

export interface VeilShape {
  points: string
  opacity: number
}

export interface VeilOpen {
  left: boolean // 왼쪽 앞 칸이 낮거나 없음
  right: boolean // 오른쪽 앞 칸이 낮거나 없음
  backLeft: boolean // 왼쪽 뒤 칸이 없거나 구덩이
  backRight: boolean // 오른쪽 뒤 칸이 없거나 구덩이
}

export interface VeilBlock {
  x: number // 칸 윗면 가운데에서 블록 밑면 가운데까지 px
  y: number
  width: number
  height: number // 옆면 높이 px
}

// 블록 둘레 여섯 점, 칸 윗면 막과 같은 감김 방향
const blockPoints = (cx: number, cy: number, block: VeilBlock) => {
  const [hw, q] = [block.width / 2, block.width / 4]
  const [x, y] = [cx + block.x, cy + block.y]
  const top = y - block.height
  return [
    [x, top - q],
    [x + hw, top],
    [x + hw, y],
    [x, y + q],
    [x - hw, y],
    [x - hw, top],
  ]
}

// 물건 블록들의 합친 모양 경로, 겹친 곳도 한 번만 칠함
export const coverPath = (cx: number, cy: number, blocks: VeilBlock[]) =>
  blocks
    .map(
      (block) =>
        `M${blockPoints(cx, cy, block)
          .map(([x, y]) => `${x},${y}`)
          .join(' ')}Z`,
    )
    .join(' ')

// 물건 블록들을 감싸는 볼록 둘레, 바닥 막을 잘라 내는 구멍
export const coverOutline = (cx: number, cy: number, blocks: VeilBlock[]) =>
  convexOutline(blocks.flatMap((block) => blockPoints(cx, cy, block)))

// 화면 점들을 감싸는 볼록 둘레
export const convexOutline = (points: number[][]) => {
  const sorted = [...points].sort(([ax, ay], [bx, by]) => ax - bx || ay - by)
  const cross = (o: number[], a: number[], b: number[]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const half = (list: number[][]) =>
    list.reduce<number[][]>((hull, p) => {
      while (hull.length >= 2 && cross(hull[hull.length - 2], hull[hull.length - 1], p) <= 0)
        hull.pop()
      return [...hull, p]
    }, [])
  const lower = half(sorted)
  const upper = half([...sorted].reverse())
  return [...lower.slice(0, -1), ...upper.slice(0, -1)].map(([x, y]) => `${x},${y}`).join(' ')
}

// 물건 덮개 세기, 빛 지도 가운데 값
export const veilMiddle = (values: number[]) =>
  values.length === 1 ? values[0] : values[(VEIL_STEPS / 2) * (VEIL_STEPS + 1)]

// 칸 가운데에서 dx, dy 떨어진 자리의 빛 지도 값, 칸 끝은 ±0.5
export const veilPoint = (values: number[], dx: number, dy: number) => {
  if (values.length === 1) return values[0]
  const index = (d: number) =>
    Math.min(VEIL_STEPS - 1, Math.max(0, Math.floor((d + 0.5) * VEIL_STEPS)))
  return values[index(dy) * VEIL_STEPS + index(dx)]
}

// 숯 벽 더미 덮개 세기, 칸에서 밝은 쪽 절반 평균
// 칸 가운데 값이면 큐브가 바로 옆에 와도 숯은 그대로 어둡고 큐브 쪽 받침만 밝아 보였음(21-3 61수)
export const pileVeil = (values: number[]) => {
  if (values.length === 1) return values[0]
  const bright = [...values].sort((a, b) => a - b).slice(0, values.length / 2)
  return bright.reduce((a, b) => a + b, 0) / bright.length
}

// 어둠 칸의 물건은 덮개 대신 색을 직접 어둡게, dim은 칸 어둠 값이고 --veil과 곱함, null이면 제 색
// 덮개는 물건 테두리가 반쯤 덮여 밝게 샘
export const nightTone = (color: string, dim: number | null) =>
  dim === null
    ? color
    : `color-mix(in srgb, var(--color-night) calc(var(--veil) * ${dim * 100}%), ${color})`

// 어둠에 빛이 안 닿는 문의 투명도, 안 보이는 문에 뒤쪽 해골이 잘렸다 나타나는 탓
export const doorOpacity = (dim: number | null) => {
  const unlit = Math.max(0, (dim ?? 0) * 10 - 9)
  return unlit > 0 ? `calc(1 - max(0, var(--veil) * 10 - 9) * ${unlit})` : 1
}

// 판 테두리 받침 띠, 빛과 상관없이 까맣게
// 앞이 트인 변은 윗면으로 살짝 올려 테두리 틈을 덮음
const lipShape = (
  cx: number,
  cy: number,
  depth: number,
  open: VeilOpen,
  tight = false,
): VeilShape => {
  const [s, d0] = [SEAM_PX, Math.max(0, depth - TILE.lip)]
  const up = (on: boolean) => (on && d0 === 0 && !tight ? s : 0)
  const points = [
    `${cx - HW - s},${cy + d0 - up(open.left)}`,
    `${cx},${cy + HH + d0 - up(open.left || open.right)}`,
    `${cx + HW + s},${cy + d0 - up(open.right)}`,
    `${cx + HW + s},${cy + depth}`,
    `${cx},${cy + HH + depth + s}`,
    `${cx - HW - s},${cy + depth}`,
  ].join(' ')
  return { points, opacity: 1 }
}

// 칸 윗면과 앞 두 옆면 어둠 조각, 옆면 맨 아래 받침 띠는 까맣게
// tight는 어둠이 바뀌는 동안, 조각끼리 겹친 줄이 두 번 칠해지지 않게 판 끝 넓힘 없음
export const veilShapes = (
  cx: number,
  cy: number,
  depth: number,
  values: number[],
  sideValues = values,
  open: VeilOpen = { left: false, right: false, backLeft: false, backRight: false },
  tight = false,
): VeilShape[] => {
  const side = depth - TILE.lip
  const lip = lipShape(cx, cy, depth, open, tight)
  if (values.length === 1 && sideValues === values) {
    const s = SEAM_PX
    const d = Math.max(0, side)
    const points = [
      `${cx},${cy - HH - s}`,
      `${cx + HW + s},${cy}`,
      `${cx + HW + s},${cy + d}`,
      `${cx},${cy + HH + d}`,
      `${cx - HW - s},${cy + d}`,
      `${cx - HW - s},${cy}`,
    ].join(' ')
    return [{ points, opacity: values[0] }, lip]
  }

  const n = VEIL_STEPS
  const at = (i: number) => -0.5 + i / n
  const s = SEAM_PX
  const flat =
    values.length === 1
      ? [
          {
            points: [
              `${cx},${cy - HH - s}`,
              `${cx + HW + s},${cy}`,
              `${cx},${cy + HH + s}`,
              `${cx - HW - s},${cy}`,
            ].join(' '),
            opacity: values[0],
          },
        ]
      : null
  const sideGrid = sideValues.length === 1 ? Array<number>(n * n).fill(sideValues[0]) : sideValues
  // 줄마다 같은 값끼리 묶은 조각, across면 세로 줄
  const runs = (across: boolean) =>
    Array.from({ length: n }, (_, j) => j).flatMap((j) => {
      const value = (i: number) => (across ? values[i * n + j] : values[j * n + i])
      const shapes: VeilShape[] = []
      let start = 0
      for (let i = 1; i <= n; i++) {
        if (i < n && value(i) === value(start)) continue
        // u 축은 왼쪽 뒤와 오른쪽 앞 변, v 축은 오른쪽 뒤와 왼쪽 앞 변
        const out = (k: number, alongU: boolean) => {
          const [back, front] = alongU ? [open.backLeft, open.right] : [open.backRight, open.left]
          if (k !== 0 && k !== n) return 0
          if (tight) return 0
          return (k === 0 ? back : front) ? OPEN_EDGE : EDGE
        }
        const [a0, a1, b0, b1] = [
          at(start) - out(start, !across),
          at(i) + out(i, !across),
          at(j) - out(j, across),
          at(j + 1) + out(j + 1, across),
        ]
        const corner = (a: number, b: number) =>
          across ? onTop(cx, cy, b, a) : onTop(cx, cy, a, b)
        const points = [corner(a0, b0), corner(a1, b0), corner(a1, b1), corner(a0, b1)].join(' ')
        shapes.push({ points, opacity: value(start) })
        start = i
      }
      return shapes
    })
  const [rows, columns] = flat ? [flat, flat] : [runs(false), runs(true)]
  const top = rows.length <= columns.length ? rows : columns
  // 앞 두 옆면, 같은 값끼리 묶은 띠
  const strips = (left: boolean) => {
    const value = (k: number) => sideAt(sideGrid, left, k)
    const edge = (k: number) => (left ? onTop(cx, cy, at(k), 0.5) : onTop(cx, cy, 0.5, at(k)))
    const lift = (left ? open.left : open.right) && !tight ? SEAM_PX : 0
    const down = (pt: string, by: number) => {
      const [x, y] = pt.split(',').map(Number)
      return `${x},${y + by}`
    }
    const shapes: VeilShape[] = []
    let start = 0
    for (let k = 1; k <= n; k++) {
      if (k < n && value(k) === value(start)) continue
      const [p, q] = [edge(start), edge(k)]
      const corners = [down(p, -lift), down(q, -lift), down(q, side), down(p, side)]
      shapes.push({ points: corners.join(' '), opacity: value(start) })
      start = k
    }
    return shapes
  }
  const sides = side > 0 ? [...strips(true), ...strips(false)] : []
  return [...top, ...sides, lip]
}

// 칸 윗면과 앞 옆면 둘레, inner는 옆 칸과 맞닿은 변을 칸 끝에 맞추고 판 끝 변은 넉넉히
// outer는 판 끝 변을 칸 끝에 맞추고 옆 칸 쪽은 넉넉히, 두 둘레가 겹친 안쪽만 막을 그림
// 어둠이 바뀌는 동안 옆 칸 막과 겹친 곳이 두 번 칠해지는 검은 줄과 판 밖 테두리 막기
export const veilFootprint = (
  cx: number,
  cy: number,
  depth: number,
  open: VeilOpen,
  side: 'inner' | 'outer',
) => {
  const d = Math.max(0, depth)
  // 시계 방향 꼭짓점과 그 꼭짓점에서 시작하는 변의 넓힘
  const corners: [number, number][] = [
    [cx - HW, cy],
    [cx, cy - HH],
    [cx + HW, cy],
    [cx + HW, cy + d],
    [cx, cy + HH + d],
    [cx - HW, cy + d],
  ]
  const rim = (shut: boolean) => ((side === 'inner') === shut ? 0 : SPARE_PX)
  const grow = [
    rim(!open.backLeft),
    rim(!open.backRight),
    rim(!open.backRight),
    rim(!open.right),
    rim(!open.left),
    rim(!open.backLeft),
  ]
  const n = corners.length
  // 변을 바깥 법선으로 밀어낸 선끼리 만나는 점
  const lines = corners.map(([x0, y0], i) => {
    const [x1, y1] = corners[(i + 1) % n]
    const len = Math.hypot(x1 - x0, y1 - y0)
    const nx = (y1 - y0) / len
    const ny = -(x1 - x0) / len
    return { x: x0 + nx * grow[i], y: y0 + ny * grow[i], dx: x1 - x0, dy: y1 - y0 }
  })
  return lines
    .map((b, i) => {
      const a = lines[(i + n - 1) % n]
      const det = a.dx * b.dy - a.dy * b.dx
      const t = ((b.x - a.x) * b.dy - (b.y - a.y) * b.dx) / det
      return `${(a.x + a.dx * t).toFixed(2)},${(a.y + a.dy * t).toFixed(2)}`
    })
    .join(' ')
}

export interface ShadePiece {
  points: string
  value: number // 이 조각의 어둠 0~1
  face: 'top' | 'left' | 'right'
}

// 칸 윗면과 앞 두 옆면을 빛 지도 조각으로 나눈 칠, 막 대신 타일 색 자체를 어둡게 칠하는 조각
// 칸 둘레는 타일 끝에 딱 맞추고 칸 안 조각끼리만 살짝 겹쳐 틈 없음, 옆면 맨 아래 받침 띠는 까맣게
// 옆면 아래로 어두워지는 띠 높이와 다 어두워지는 깊이 px
const FALL_BAND = 10
const FALL_DEPTH = TILE.layer * 3

// 윗변 값 v인 옆면의 깊이 d px 자리 값, s는 위 빛의 몫, 나머지 아래 빛은 빛 높이 bottom px에서 위로 어두워짐
const fallen = (v: number, d: number, s: number, bottom: number) => {
  if (v >= 1) return 1
  const above = s * Math.max(0, 1 - d / FALL_DEPTH)
  const below = (1 - s) * Math.max(0, 1 - Math.max(0, bottom - d) / FALL_DEPTH)
  return Math.round((1 - (1 - v) * (above + below)) * 50) / 50
}

export const shadeShapes = (
  cx: number,
  cy: number,
  depth: number,
  values: number[],
  sideValues = values,
  inner = { left: false, right: false }, // 판 안쪽 칸을 보는 옆면, 받침 띠도 빛대로
  fall = 0, // 옆면 빛 중 위에서 오는 몫, 그만큼 아래로 어두워지고 나머지는 위로 어두워짐
  rise = 0, // 칸 윗면에서 아래 빛까지 층 수
): ShadePiece[] => {
  const n = VEIL_STEPS
  const e = 0.02
  const at = (i: number) => -0.5 + i / n
  const xy = (u: number, v: number): [number, number] => [cx + (u - v) * HW, cy + (u + v) * HH]
  const text = (points: [number, number][]) => points.map(([x, y]) => `${x},${y}`).join(' ')
  const grid = (list: number[]) => (list.length === 1 ? Array<number>(n * n).fill(list[0]) : list)
  const top = grid(values)
  const sides = grid(sideValues)
  // 빛이 안 닿아 다 어두운 칸은 조각 없이 타일 면만 어둡게 칠함
  if (top.every((v) => v === 1) && sides.every((v) => v === 1)) return []
  const pieces: ShadePiece[] = []
  const even = top.every((v) => v === top[0])
  if (even)
    pieces.push({
      points: text([xy(-0.5, -0.5), xy(0.5, -0.5), xy(0.5, 0.5), xy(-0.5, 0.5)]),
      value: top[0],
      face: 'top',
    })
  for (let j = 0; j < n && !even; j++) {
    let start = 0
    for (let i = 1; i <= n; i++) {
      if (i < n && top[j * n + i] === top[j * n + start]) continue
      const [u0, u1] = [at(start) - (start > 0 ? e : 0), at(i) + (i < n ? e : 0)]
      const [v0, v1] = [at(j) - (j > 0 ? e : 0), at(j + 1) + (j + 1 < n ? e : 0)]
      pieces.push({
        points: text([xy(u0, v0), xy(u1, v0), xy(u1, v1), xy(u0, v1)]),
        value: top[j * n + start],
        face: 'top',
      })
      start = i
    }
  }
  const side = Math.max(0, depth - TILE.lip)
  const strip = (left: boolean) => {
    const value = (k: number) => sideAt(sides, left, k)
    const edge = (k: number) => (left ? xy(at(k), 0.5) : xy(0.5, at(k)))
    const face = left ? 'left' : 'right'
    // 판 안쪽을 보는 면은 받침 띠까지 옆면 빛으로, 금 간 칸처럼 작게 그린 옆 칸 틈으로 드러나는 테두리
    // 까맣게 두면 빛을 받는 칸이 테두리 없이 떠 보였음, 판 바깥 테두리는 하얗게 뜨지 않게 까맣게
    const lit = left ? inner.left : inner.right
    const reach = lit ? depth : side
    let start = 0
    for (let k = 1; k <= n; k++) {
      if (k < n && value(k) === value(start)) continue
      const [p, q] = [edge(start > 0 ? start - e * n : start), edge(k < n ? k + e * n : k)]
      // 옆면은 FALL_BAND px 띠마다 깊이만큼 어둡게, 다 어두워진 아래는 한 조각
      for (let d = 0; d < reach;) {
        const v = fallen(value(start), d + FALL_BAND / 2, fall, rise * TILE.layer)
        const to = v < 1 ? Math.min(reach, d + FALL_BAND) : reach
        pieces.push({
          points: text([
            [p[0], p[1] + d],
            [q[0], q[1] + d],
            [q[0], q[1] + to],
            [p[0], p[1] + to],
          ]),
          value: v,
          face,
        })
        d = to
      }
      start = k
    }
    if (lit) return
    // 구덩이나 판 밖을 보는 받침 띠는 윗면 그 변의 빛, 빛을 받는 칸은 테두리가 보이고 빛 밖 칸은 까맘
    // 판 끝 쪽으로 사그라진 옆면 값을 쓰면 빛을 받는 칸도 테두리가 까매 칸이 떠 보였음
    // 옆면이 있는 높은 칸은 옆면 값, 위가 사그라져 어두운데 테두리만 밝으면 벽 중간에 뜬 가로줄(21-3 4수)
    const rim = (k: number) =>
      side > 0 ? value(k) : left ? top[(n - 1) * n + k] : top[k * n + n - 1]
    let from = 0
    for (let k = 1; k <= n; k++) {
      if (k < n && rim(k) === rim(from)) continue
      const [p, q] = [edge(from > 0 ? from - e * n : from), edge(k < n ? k + e * n : k)]
      pieces.push({
        points: text([
          [p[0], p[1] + side],
          [q[0], q[1] + side],
          [q[0], q[1] + depth],
          [p[0], p[1] + depth],
        ]),
        value: fallen(rim(from), side + TILE.lip / 2, fall, rise * TILE.layer),
        face,
      })
      from = k
    }
  }
  strip(true)
  strip(false)
  return pieces
}

export type ShadePath = Omit<ShadePiece, 'points'> & { d: string }

// 같은 면 같은 어둠 조각을 하나로 묶은 경로, 어둠 세기가 바뀔 때 다시 계산하는 요소 수 절감
export const shadePaths = (pieces: ShadePiece[]): ShadePath[] => {
  const paths = new Map<string, ShadePath>()
  for (const { points, value, face } of pieces) {
    const path = paths.get(`${face} ${value}`)
    if (path) path.d += `M${points}Z`
    else paths.set(`${face} ${value}`, { d: `M${points}Z`, value, face })
  }
  return [...paths.values()]
}
