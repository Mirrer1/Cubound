import { clamp01 } from './cellView'
import { type HookPaint, type Vec, polygon, screen } from './hookView'
import { blend } from './shadeView'
import { floorFaces } from './tierView'
import { TILE, blockFaces } from '@/game/iso'

export const EYE = {
  plate: 0.35, // 돌판 반 폭 칸
  plateTop: 3,
  half: 0.25, // 눈알 반 폭 칸
  low: 22, // 바닥에서 눈알 밑면까지 px
  height: 24,
  bob: 2, // 떠서 오르내리는 px
  iris: 0.175, // 홍채 반지름 칸
  drowsy: 0.62, // 어둠 1수 전에 눈꺼풀이 감긴 몫
  faint: 0.55, // 어두울 때 가이드가 비추는 눈의 밝기
}

export const EYE_LOOP: Keyframe[] = [
  { transform: 'translateY(0)', easing: 'ease-in-out' },
  { transform: `translateY(-${EYE.bob}px)`, easing: 'ease-in-out' },
  { transform: 'translateY(0)' },
]
export const EYE_MS = 2400

// 밝은 위쪽 모서리를 뺀 옆면의 가운데
const MIDDLE = EYE.low + 10.4
// 눈알 모서리 반지름, 옆으로 칸이고 위아래로 px
const CORNER = EYE.half / 2
const ROUND = EYE.height / 4
// 옆면에서 한 칸만큼의 높이 px
const CELL = EYE.height / (EYE.half * 2)

const RIM = 'var(--color-eye-rim)'
const BONE = {
  top: 'var(--color-skull)',
  left: 'var(--color-skull-left)',
  right: 'var(--color-skull-right)',
}

// 도는 각도의 사인과 코사인, 각도 0은 v가 커지는 쪽
const turnOf = (angle: number) => {
  const turn = (angle * Math.PI) / 180
  return { sin: Math.sin(turn), cos: Math.cos(turn) }
}

const STEPS = 5

// 모서리가 둥근 네모, angle만큼 돌린 자리
const rounded = (half: number, corner: number, angle: number): Vec[] => {
  const { sin, cos } = turnOf(angle)
  return [0, 1, 2, 3].flatMap((quarter) => {
    const [su, sv] = [quarter % 3 === 0 ? 1 : -1, quarter < 2 ? 1 : -1]
    return Array.from({ length: STEPS + 1 }, (_, i): Vec => {
      const around = ((quarter + i / STEPS) * Math.PI) / 2
      const u = su * (half - corner) + corner * Math.cos(around)
      const v = sv * (half - corner) + corner * Math.sin(around)
      return [u * cos - v * sin, u * sin + v * cos]
    })
  })
}

// 바깥으로 향한 옆면이 왼쪽 앞면에 가까운 몫 0~1
const leftward = (nu: number, nv: number) => clamp01(nv / (Math.abs(nu) + Math.abs(nv)))

// 두 앞면 사이로 도는 옆면은 섞은 색
const sideTone = (nu: number, nv: number) => {
  const share = Math.round(clamp01((leftward(nu, nv) - 0.35) / 0.3) * 10) / 10
  if (share === 0) return BONE.right
  return share === 1 ? BONE.left : blend(BONE.right, BONE.left, share)
}

const flat = (spots: Vec[], z: number) => polygon(spots.map(([u, v]) => screen([u, v, z])))

// 위아래로 둥글린 모서리의 층 경계 px, 밑면 기준
const EDGES = [0, 0.35, 0.7, 1].map((k) => ROUND * k)
const LAYERS = [...EDGES, ...EDGES.toReversed().map((z) => EYE.height - z)]

const layerPaints = (low: number, high: number, angle: number): HookPaint[] => {
  const paths = new Map<string, string>()
  const middle = (low + high) / 2
  const up = clamp01((middle - (EYE.height - ROUND)) / ROUND)
  const bend = Math.max(up, clamp01((ROUND - middle) / ROUND))
  const inset = CORNER * (1 - Math.sqrt(1 - bend * bend))
  const spots = rounded(EYE.half - inset, CORNER - inset, angle)
  spots.forEach((p, i) => {
    const q = spots[(i + 1) % spots.length]
    const [nu, nv] = [q[1] - p[1], p[0] - q[0]]
    if (nu + nv <= 1e-6) return
    const side = sideTone(nu, nv)
    const tone = up > 0.6 ? blend(side, BONE.top, 0.5) : side
    const wall = polygon([
      screen([...p, EYE.low + high]),
      screen([...q, EYE.low + high]),
      screen([...q, EYE.low + low]),
      screen([...p, EYE.low + low]),
    ])
    paths.set(tone, (paths.get(tone) ?? '') + wall)
  })
  return [
    ...[...paths].map(([tone, d]) => ({ d, tone, sealed: true })),
    // 위로 좁아지는 층 사이로 바닥이 비치지 않게 덮는 윗면
    ...(high >= EYE.height - ROUND
      ? [{ d: flat(spots, EYE.low + high), tone: BONE.top, sealed: true }]
      : []),
  ]
}

const ballPaints = (angle: number) =>
  LAYERS.slice(1).flatMap((high, i) => layerPaints(LAYERS[i], high, angle))

const RESTED = ballPaints(0)

// 함께 도는 눈끼리 나눠 쓰는 마지막 모습
let turning = { angle: 0, paints: RESTED }

// 반 층 위에 뜬 둥근 주사위 눈알, 홍채 제외, 90도마다 겹치는 네모라 같은 모습
export const eyeBall = (angle: number) => {
  const quarter = Math.round((((angle % 90) + 90) % 90) * 100) / 100
  if (quarter === 0) return RESTED
  if (turning.angle !== quarter) turning = { angle: quarter, paints: ballPaints(quarter) }
  return turning.paints
}

const shadow = (scale: number, opacity: number, angle: number): HookPaint => ({
  d: flat(rounded(EYE.half * scale, (EYE.half * scale) / 4, angle), EYE.plateTop),
  tone: 'black',
  opacity,
})

// 선 바닥보다 두 단 짙은 돌판과 눈알 그림자
export const eyePlate = (tier: number, angle: number): HookPaint[] => {
  const tones = floorFaces(Math.min(8, tier + 2), false)
  const faces = blockFaces(0, -EYE.plateTop, TILE.width * EYE.plate * 2, EYE.plateTop)
  return [
    ...(['left', 'right', 'top'] as const).map((face) => ({
      d: `M${faces[face]}Z`,
      tone: tones[face],
    })),
    shadow(0.85, 0.07, angle),
    shadow(0.75, 0.12, angle),
  ]
}

const between = (a: number, b: number, t: number) => a + (b - a) * t
const arc = (x: number) => Math.sqrt(Math.max(0, 1 - x * x))
// 감은 눈 금의 처진 정도, 홍채 반지름 기준
const crease = (x: number) => 0.28 * (1 - x * x)
const upperLid = (x: number, shut: number) => between(-arc(x), crease(x), shut)
// 위가 반쯤 내려온 뒤에 올라오는 아래 눈꺼풀
const lowerLid = (x: number, shut: number) => between(arc(x), crease(x), clamp01(shut * 2 - 1))

// 가운데에 촘촘하지 않고 양 끝에 촘촘한 -1~1
const ACROSS = Array.from({ length: 25 }, (_, i) => -Math.cos((Math.PI * i) / 24))

type Plane = (a: number, b: number) => Vec

// 눈꺼풀 사이로 보이는 원, radius는 홍채 반지름 기준, 다 가린 원은 빈 글자
const disc = (plane: Plane, radius: number, shut: number) => {
  const open = ACROSS.map((x) => {
    const a = radius * x
    const half = radius * arc(x)
    return radius > 1
      ? { a, top: -half, bottom: half }
      : { a, top: Math.max(-half, upperLid(a, shut)), bottom: Math.min(half, lowerLid(a, shut)) }
  }).filter(({ top, bottom }) => bottom > top)
  if (open.length === 0) return ''
  return polygon([
    ...open.map(({ a, top }) => plane(a * EYE.iris, top * EYE.iris)),
    ...open.toReversed().map(({ a, bottom }) => plane(a * EYE.iris, bottom * EYE.iris)),
  ])
}

// 반짝임 반지름 px와 홍채 가운데에서 잰 자리, 오른쪽 앞면과 왼쪽 앞면
const GLINT = { radius: 1.1, right: 1, left: -3, up: 0.2 }

// 보는 쪽 면의 홍채와 눈꺼풀, shut은 감긴 몫이고 1이면 금 하나, 뒷모습은 빈 목록
export const irisPaints = (angle: number, shut: number): HookPaint[] => {
  const { sin, cos } = turnOf(angle)
  if (cos - sin <= 1e-6) return []
  // 보는 쪽 면 위의 화면 자리, a는 화면 오른쪽이고 b는 아래쪽 칸
  const plane: Plane = (a, b) =>
    screen([cos * a - sin * EYE.half, sin * a + cos * EYE.half, MIDDLE - b * CELL])
  const line = ACROSS.map((x) => ({
    at: plane(x * EYE.iris, upperLid(x, shut) * EYE.iris),
    thick: 1.1 * arc(x) + 0.25,
  }))
  const lid: HookPaint = {
    d: polygon([
      ...line.map(({ at: [x, y], thick }): Vec => [x, y - thick]),
      ...line.toReversed().map(({ at: [x, y], thick }): Vec => [x, y + thick]),
    ]),
    tone: RIM,
    opacity: clamp01(shut * 4),
  }
  if (shut >= 1) return [lid]
  const [cx, cy] = plane(0, 0)
  const { radius } = GLINT
  const gx = cx + between(GLINT.right, GLINT.left, leftward(-sin, cos))
  const paints: HookPaint[] = [
    {
      d: disc(plane, 1 + 0.025 / EYE.iris, 0),
      tone: 'var(--color-eye-iris)',
      opacity: 0.16 * (1 - shut),
    },
    { d: disc(plane, 1, shut), tone: RIM },
    { d: disc(plane, 0.74, shut), tone: 'var(--color-eye-iris)' },
    { d: disc(plane, 0.48, shut), tone: 'var(--color-eye-core)' },
    { d: disc(plane, 0.26, shut), tone: 'var(--color-eye-pupil)' },
    {
      d: `M${gx - radius},${cy - GLINT.up}a${radius},${radius} 0 1 0 ${2 * radius},0a${radius},${radius} 0 1 0 ${-2 * radius},0Z`,
      tone: 'var(--color-eye-glint)',
      opacity: 0.95 * (1 - clamp01(shut * 1.5)),
    },
    ...(shut > 0 ? [lid] : []),
  ]
  return paints.filter(({ d }) => d !== '')
}

// 가운데로 갈수록 한 겹씩 짙어지는 네 단의 반 폭
const BANDS = [0.225, 0.165, 0.105, 0.05]
const BAND = 0.038
const [WIDE] = BANDS
// 바닥에서 띄운 px
const LIFT = 0.3

const RISE = BANDS.flatMap((w, i) =>
  [i, i + 1].map((layers) => ({
    offset: (1 - w / WIDE) / 2,
    opacity: 1 - (1 - BAND) ** layers,
  })),
)

// 뻗은 축마다 시선 띠를 가로지르는 진하기, 칸 단위로 재고 lay로 바닥에 눕히는 선
export const SIGHT_RAMPS = (['x', 'y'] as const).map((axis) => ({
  id: `sight-${axis}`,
  line:
    axis === 'x' ? { x1: 0, y1: -WIDE, x2: 0, y2: WIDE } : { x1: -WIDE, y1: 0, x2: WIDE, y2: 0 },
  lay: `matrix(${[...screen([1, 0, 0]), ...screen([0, 1, 0]), ...screen([0, 0, LIFT])].join(' ')})`,
  stops: [
    ...RISE,
    ...RISE.toReversed().map(({ offset, opacity }) => ({ offset: 1 - offset, opacity })),
  ],
}))
// 끝나는 변에서 잰 칸 범위마다 남는 진하기
const TAIL = [
  { from: 0.22, to: 1, share: 1 },
  { from: 0.12, to: 0.22, share: 0.62 },
  { from: 0.04, to: 0.12, share: 0.3 },
]

// 240 어둠 1수 전에 다음에 볼 쪽 첫 칸으로 0.6칸 뻗은 자국, 시선의 절반 진하기
const HINT = [
  { from: 0.6, to: 1, share: 0.5 },
  { from: 0.5, to: 0.6, share: 0.31 },
  { from: 0.4, to: 0.5, share: 0.15 },
]

const sightPaints = (
  axis: 'x' | 'y',
  end: 'low' | 'high' | null,
  parts = end === null ? [{ from: 0, to: 1, share: 1 }] : TAIL,
): HookPaint[] =>
  parts.map(({ from, to, share }) => {
    const [a, b] = end === 'high' ? [0.5 - to, 0.5 - from] : [from - 0.5, to - 0.5]
    const spots: Vec[] =
      axis === 'x'
        ? [
            [a, -WIDE],
            [b, -WIDE],
            [b, WIDE],
            [a, WIDE],
          ]
        : [
            [-WIDE, a],
            [WIDE, a],
            [WIDE, b],
            [-WIDE, b],
          ]
    return { d: flat(spots, LIFT), tone: `url(#sight-${axis})`, opacity: share }
  })

// 칸 하나를 지나는 시선 그늘, 이름은 뻗은 축과 끝나는 쪽, hint는 보는 쪽
export const SIGHT = {
  x: sightPaints('x', null),
  'x-low': sightPaints('x', 'low'),
  'x-high': sightPaints('x', 'high'),
  y: sightPaints('y', null),
  'y-low': sightPaints('y', 'low'),
  'y-high': sightPaints('y', 'high'),
  'hint-left': sightPaints('x', 'low', HINT),
  'hint-right': sightPaints('x', 'high', HINT),
  'hint-up': sightPaints('y', 'low', HINT),
  'hint-down': sightPaints('y', 'high', HINT),
}

export type SightName = keyof typeof SIGHT

export const sightsOf = (lane: string) => (lane ? (lane.split('|') as SightName[]) : [])

// 큐브가 들킨 칸 전체에 켜지는 빛
export const FLASH: HookPaint[] = [
  {
    d: flat(
      [
        [-0.5, -0.5],
        [0.5, -0.5],
        [0.5, 0.5],
        [-0.5, 0.5],
      ],
      0.3,
    ),
    tone: 'var(--color-eye-iris)',
    opacity: 0.2,
  },
]
