import { clamp01 } from './cellView'
import { nightTone } from './nightView'
import { blend, dim } from './shadeView'
import { TILE } from '@/game/iso'
import type { Direction } from '@/game/types'

// 머리 반 폭과 턱 반 폭과 관 반 폭 칸, 턱 윗면과 머리 윗면과 관 윗면 px
const HEAD = 0.32
const JAW = 0.24
const CROWN = 0.28
const JAW_TOP = 5.5
const HEAD_TOP = 24
const CROWN_TOP = 26
// 갈라짐과 기울임이 한 칸 폭만큼 옮겨 가는 높이 px
const SPLIT_BASE = 26
const LEAN_BASE = 30
// 오른쪽 눈을 지나는 금 자리와 틈 반 폭
const CUT_AT = 0.13
const CUT_GAP = 0.014
// 이 다섯 개 자리, 눈구멍 두 개 범위
const TEETH = [-0.16, -0.08, 0, 0.08, 0.16]
const JAW_SPAN = [HEAD - 0.42, HEAD - 0.02]
const SOCKETS: [number, number][] = [
  [-0.2, -0.065],
  [0.065, 0.2],
]

// 턱 딱딱 연출에서 가장 크게 벌린 턱 px
export const JAW_OPEN = 3.5

// 머리통 폭과 관 폭 칸, 관 윗면까지 높이 px
export const SKULL_SIZE = { head: HEAD * 2, crown: CROWN * 2, height: CROWN_TOP }

// 어둠에서 칠이 어둠에 묻히는 몫, 위로 갈수록 밝고 눈구멍은 늘 제 색
const GHOST = { head: 0.8, top: 0.64, crown: 0.51, bone: 0.28, socket: 0 }

type Part = keyof typeof GHOST
type Tone = 'L' | 'R' | 'T'
type Family = 'skull' | 'jaw' | 'crown' | 'knob' | 'cap' | 'cut' | 'teeth' | 'nose' | 'socket'
type Vec = [number, number, number] // u, v, z

const SKULL = 'var(--color-skull)'
const SKULL_LEFT = 'var(--color-skull-left)'
const SKULL_RIGHT = 'var(--color-skull-right)'
const JAW_TONE = 'var(--color-skull-jaw)'
const JAW_LEFT = 'var(--color-skull-jaw-left)'
const JAW_RIGHT = 'var(--color-skull-jaw-right)'
const SOCKET = 'var(--color-skull-socket)'

// 면 종류마다의 색, 화면 왼쪽 앞을 보는 면과 오른쪽 앞을 보는 면과 윗면
const TONES: Record<Family, Record<Tone, string>> = {
  skull: { T: SKULL, L: SKULL_LEFT, R: SKULL_RIGHT },
  jaw: { T: JAW_TONE, L: JAW_LEFT, R: JAW_RIGHT },
  crown: {
    T: blend(SKULL, 'white', 0.15),
    L: blend(SKULL_LEFT, 'white', 0.12),
    R: blend(SKULL_RIGHT, 'white', 0.12),
  },
  knob: { T: blend(JAW_TONE, 'white', 0.2), L: JAW_LEFT, R: JAW_RIGHT },
  cap: { T: blend(JAW_TONE, 'white', 0.4), L: JAW_LEFT, R: JAW_RIGHT },
  cut: {
    T: blend(SKULL, SKULL_LEFT, 0.35),
    L: blend(SKULL, SKULL_LEFT, 0.35),
    R: blend(SKULL, SKULL_LEFT, 0.35),
  },
  teeth: { T: dim(JAW_LEFT, 24), L: dim(JAW_LEFT, 24), R: dim(JAW_RIGHT, 24) },
  nose: { T: dim(SKULL_LEFT, 38), L: dim(SKULL_LEFT, 38), R: dim(SKULL_RIGHT, 38) },
  socket: { T: SOCKET, L: SOCKET, R: SOCKET },
}

interface Face {
  points: Vec[]
  family: Family
  normal: number | null // 옆면이 보는 각도, +u가 0도이고 +v가 90도, 윗면은 null
  part: Part
  side: number // 갈라진 왼쪽 덩이 -1, 오른쪽 덩이 1
}

// 앞을 본 머리의 앞면과 뒷면, 오른쪽 면과 왼쪽 면
const FRONT_BACK = [90, 270]
const RIGHT_LEFT = [0, 180]
const SIDES = [...FRONT_BACK, ...RIGHT_LEFT]

// 앞(down)에서 그쪽을 볼 때까지 도는 각도와 그쪽 한 칸
export const AIM: Record<Direction, { angle: number; u: number; v: number }> = {
  down: { angle: 0, u: 0, v: 1 },
  right: { angle: -90, u: 1, v: 0 },
  up: { angle: -180, u: 0, v: -1 },
  left: { angle: 90, u: -1, v: 0 },
}

export interface SkullPose {
  face: Direction // 다가앉고 기우는 쪽
  heading: number // 고개를 돌린 각도, 앞을 보면 0
  near: number // 얼굴 쪽으로 다가앉은 칸
  lean: number // 얼굴 쪽으로 기운 칸, 30px 높이 기준
  jaw: number // 벌린 턱 px
  split: number // 갈라진 두 덩이가 바깥으로 기운 칸, 머리 높이 기준
  eye: number // 어둠 속 눈 점 크기 배율
}

export const SKULL_REST: SkullPose = {
  face: 'down',
  heading: 0,
  near: 0,
  lean: 0,
  jaw: 0,
  split: 0,
  eye: 1,
}

export interface SkullPiece {
  d: string
  tone: string
  weight: number // 칸 어둠에 곱하는 몫
}

export interface SkullShape {
  shadow: { d: string; opacity: number }
  gap: SkullPiece | null // 턱보다 먼저 칠하는 입속
  jaw: SkullPiece[] // 턱 딱딱 연출에 함께 움직이는 턱과 이
  head: SkullPiece[]
  eyes: string | null
}

const wall = (normal: number, at: number, [a0, a1]: number[], [z0, z1]: number[]): Vec[] =>
  FRONT_BACK.includes(normal)
    ? [
        [a0, at, z0],
        [a1, at, z0],
        [a1, at, z1],
        [a0, at, z1],
      ]
    : [
        [at, a0, z0],
        [at, a1, z0],
        [at, a1, z1],
        [at, a0, z1],
      ]

// 상자 하나의 면, normals에 든 면만, inner는 innerAt 쪽 잘린 면
const box = (
  [u0, u1]: number[],
  [v0, v1]: number[],
  zs: number[],
  family: Family,
  part: Part,
  normals: Face['normal'][] = [...SIDES, null],
  side = 0,
  inner: Family | null = null,
  innerAt = 0,
): Face[] =>
  normals.map((normal) => ({
    points:
      normal === null
        ? [
            [u0, v0, zs[1]],
            [u1, v0, zs[1]],
            [u1, v1, zs[1]],
            [u0, v1, zs[1]],
          ]
        : FRONT_BACK.includes(normal)
          ? wall(normal, normal === 90 ? v1 : v0, [u0, u1], zs)
          : wall(normal, normal === 0 ? u1 : u0, [v0, v1], zs),
    family: normal === innerAt && inner ? inner : family,
    normal,
    part,
    side,
  }))

// 앞면에 칠한 무늬
const detail = (
  family: Family,
  part: Part,
  at: number,
  span: number[],
  zs: number[],
  side = 0,
): Face => ({ points: wall(90, at, span, zs), family, normal: 90, part, side })

const clip = ([a0, a1]: number[], [l0, l1]: number[]) => [Math.max(a0, l0), Math.min(a1, l1)]

// 뼈다귀가 다 기울었을 때 뜬 px, 오른쪽 끝이 더 들린 px, 돌아간 각도
export const BONE_TILT = { lift: 2, rise: 5, yaw: -12 }

// 관 위에 눕힌 뼈다귀, tilt는 기운 정도 0~1, 축을 따라 손잡이 둘씩 두 끝과 그 사이 막대
// depth가 작은 먼 쪽부터 칠하고 막대의 끝 면은 손잡이에 가려 뺌
const boneFaces = (tilt: number, depth: (u: number, v: number) => number): Face[] => {
  const yaw = BONE_TILT.yaw * tilt
  const [cos, sin] = [Math.cos((yaw * Math.PI) / 180), Math.sin((yaw * Math.PI) / 180)]
  const turn = (u: number, v: number): [number, number] => [u * cos - v * sin, u * sin + v * cos]
  const farFirst = (spots: [number, number][]) =>
    [...spots].sort((a, b) => depth(...turn(...a)) - depth(...turn(...b)))
  const block = (
    [u, v]: number[],
    [hu, hv]: number[],
    h: number,
    family: Family,
    ns: Face['normal'][],
  ) => box([u - hu, u + hu], [v - hv, v + hv], [CROWN_TOP, CROWN_TOP + h], family, 'bone', ns)
  const knobs = (end: number) => {
    const pair = farFirst([
      [end, -0.056],
      [end, 0.056],
    ])
    return [
      ...[...SIDES, null].flatMap((normal) =>
        pair.flatMap((spot) => block(spot, [0.065, 0.065], 3, 'knob', [normal])),
      ),
      ...pair.flatMap((spot) => block(spot, [0.039, 0.039], 3.6, 'cap', [null])),
    ]
  }
  const [far, close] = farFirst([
    [-0.211, 0],
    [0.211, 0],
  ])
  return [
    ...knobs(far[0]),
    ...block([0, 0], [0.146, 0.035], 1.8, 'jaw', [null, ...FRONT_BACK]),
    ...knobs(close[0]),
  ].map((face) => ({
    ...face,
    normal: face.normal === null ? null : face.normal + yaw,
    points: face.points.map(([u, v, h]): Vec => {
      const [tu, tv] = turn(u, v)
      return [tu, tv, h + tilt * (BONE_TILT.lift + BONE_TILT.rise * (u / 0.552 + 0.5))]
    }),
  }))
}

const headFaces = (jaw: number, gap: number) => ({
  gap:
    gap > 0 ? [detail('socket', 'head', HEAD - 0.02, [-JAW, JAW], [JAW_TOP - gap, JAW_TOP])] : [],
  jaw: [
    ...box([-JAW, JAW], JAW_SPAN, [-jaw, JAW_TOP - jaw], 'jaw', 'head', SIDES),
    ...TEETH.map((u) =>
      detail('teeth', 'head', HEAD - 0.02, [u - 0.018, u + 0.018], [0.8 - jaw, 4.4 - jaw]),
    ),
  ],
  head: [
    ...box([-HEAD, HEAD], [-HEAD, HEAD], [5, HEAD_TOP], 'skull', 'head'),
    ...SOCKETS.map((span) => detail('socket', 'socket', HEAD, span, [13.5, 22])),
    detail('nose', 'head', HEAD, [-0.035, 0.035], [9.5, 12.2]),
    ...box([-CROWN, CROWN], [-CROWN, CROWN], [HEAD_TOP, CROWN_TOP], 'crown', 'crown'),
  ],
})

// 눈 하나를 지나 얼굴에서 뒤통수로 난 금으로 갈라진 두 덩이, 먼 덩이의 잘린 면이 틈에 보임
// along은 금과 수직인 머리 쪽 각도, 화면 뒤로 향하는 쪽이 먼 덩이
const splitFaces = (gap: number, along: number) =>
  [-1, 1].flatMap((side) => {
    const onU = along === 0 || along === 180
    const [lo, hi] = side < 0 ? [-Infinity, CUT_AT - gap] : [CUT_AT + gap, Infinity]
    const range = along === 0 || along === 90 ? [lo, hi] : [-hi, -lo]
    const inner = side < 0 ? ('cut' as const) : null
    const filled = ([a0, a1]: number[]) => a1 > a0
    const within = (list: number[][], limit: number[]) =>
      list.map((l) => clip(l, limit)).filter(filled)
    const piece = (
      us: number[],
      vs: number[],
      zs: number[],
      family: Family,
      normals?: Face['normal'][],
    ) => {
      const [u, v] = onU ? [clip(us, range), vs] : [us, clip(vs, range)]
      return filled(u) && filled(v)
        ? box(u, v, zs, family, 'head', normals, side, inner, along)
        : []
    }
    // 앞면 무늬, 머리를 앞뒤로 가르면 앞면이 든 덩이 몫
    const front = (list: number[][], at: number, span: number[]) =>
      onU ? within(list, clip(span, range)) : at >= range[0] && at <= range[1] ? list : []
    return [
      ...piece([-JAW, JAW], JAW_SPAN, [0, JAW_TOP], 'jaw', SIDES),
      ...front(
        TEETH.map((u) => [u - 0.018, u + 0.018]),
        HEAD - 0.02,
        [-JAW, JAW],
      ).map((l) => detail('teeth', 'head', HEAD - 0.02, l, [0.8, 4.4], side)),
      ...piece([-HEAD, HEAD], [-HEAD, HEAD], [5, HEAD_TOP], 'skull'),
      ...front(SOCKETS, HEAD, [-HEAD, HEAD]).map((l) =>
        detail('socket', 'socket', HEAD, l, [13.5, 22], side),
      ),
      ...front([[-0.035, 0.035]], HEAD, [-HEAD, HEAD]).map((l) =>
        detail('nose', 'head', HEAD, l, [9.5, 12.2], side),
      ),
      ...piece([-CROWN, CROWN], [-CROWN, CROWN], [HEAD_TOP, CROWN_TOP], 'crown').map((face) => ({
        ...face,
        part: 'crown' as const,
      })),
    ]
  })

const HW = TILE.width / 2
const HH = TILE.height / 2
const round = (n: number) => Math.round(n * 100) / 100

export const skullShape = (pose: SkullPose, chatter = false): SkullShape => {
  const aim = AIM[pose.face]
  const angle = pose.heading
  const cos = Math.cos((angle * Math.PI) / 180)
  const sin = Math.sin((angle * Math.PI) / 180)
  const spin = (u: number, v: number) => [u * cos - v * sin, u * sin + v * cos]
  const along = Math.cos((angle * Math.PI) / 180) + Math.sin((angle * Math.PI) / 180) > 0 ? 0 : 180
  const [du, dv] = [
    Math.round(Math.cos((along * Math.PI) / 180)),
    Math.round(Math.sin((along * Math.PI) / 180)),
  ]
  const project = ([u, v, z]: Vec, side: number): [number, number] => {
    const shift = (side * pose.split * z) / SPLIT_BASE
    const [pu, pv] = spin(u + du * shift, v + dv * shift)
    const go = pose.near + (pose.lean * z) / LEAN_BASE
    const [su, sv] = [pu + aim.u * go, pv + aim.v * go]
    return [round((su - sv) * HW), round((su + sv) * HH - z)]
  }
  const depth = (u: number, v: number) => {
    const [pu, pv] = spin(u, v)
    return round(pu + pv)
  }
  // 화면 앞쪽을 보는 면인지, 돌아간 각도
  const turned = (normal: number) => ((((normal + angle + 180) % 360) + 360) % 360) - 180
  const seen = (face: Face) =>
    face.normal === null || (turned(face.normal) > -45 && turned(face.normal) < 135)
  // 감김 방향을 맞춘 다각형, 같은 색 조각을 한 경로로 묶어도 겹친 곳이 비지 않게
  const polygon = (face: Face) => {
    const points = face.points.map((p) => project(p, face.side))
    const area = points.reduce((sum, [x0, y0], i) => {
      const [x1, y1] = points[(i + 1) % points.length]
      return sum + x0 * y1 - x1 * y0
    }, 0)
    const ordered = area < 0 ? [...points].reverse() : points
    return `M${ordered.map(([x, y]) => `${x},${y}`).join(' ')}Z`
  }
  const toneOf = ({ family, normal }: Face) => {
    const { T, L, R } = TONES[family]
    if (normal === null) return T
    const left = clamp01(turned(normal) / 90)
    return left === 1 ? L : left === 0 ? R : blend(R, L, round(left))
  }
  const weightOf = ({ part, normal }: Face) =>
    GHOST[part === 'head' && normal === null ? 'top' : part]
  // 이어진 같은 색 면을 한 경로로
  const pieces = (faces: Face[]) =>
    faces.filter(seen).reduce<SkullPiece[]>((list, face) => {
      const tone = toneOf(face)
      const weight = weightOf(face)
      const last = list[list.length - 1]
      if (last && last.tone === tone && last.weight === weight) last.d += polygon(face)
      else list.push({ d: polygon(face), tone, weight })
      return list
    }, [])

  const spread = clamp01(pose.split / 0.05)
  const opening = Math.max(pose.jaw, chatter ? JAW_OPEN : 0)
  const parts =
    pose.split > 0
      ? { gap: [], jaw: [], head: splitFaces(CUT_GAP * spread, along) }
      : headFaces(pose.jaw, opening)
  const bone = boneFaces(spread, depth)
  const s = 0.36 + 0.02 * spread
  const [shadow] = box([-s, s], [-s, s], [0, 0], 'socket', 'head', [null])
  const eyes =
    pose.split > 0
      ? []
      : SOCKETS.map(([a0, a1]) => {
          const [m, k] = [(a0 + a1) / 2, pose.eye]
          const span = [m - 0.03 * k, m + 0.03 * k]
          return detail('socket', 'socket', HEAD, span, [17.75 - 1.7 * k, 17.75 + 1.7 * k])
        }).filter(seen)
  return {
    shadow: { d: polygon(shadow), opacity: 0.16 - 0.02 * spread },
    gap: pieces(parts.gap)[0] ?? null,
    jaw: pieces(parts.jaw),
    head: pieces([...parts.head, ...bone]),
    eyes: eyes.length > 0 ? eyes.map(polygon).join('') : null,
  }
}

// 칸 어둠 값 night에 맞춘 조각 칠, 어둠에서 머리는 옅게 뼈다귀는 또렷하게 남음
export const skullFill = (piece: SkullPiece, night: number | null) =>
  night === null || piece.weight === 0 ? piece.tone : nightTone(piece.tone, night * piece.weight)

// 어둠 세기를 따라 켜지는 눈 점 세기
export const skullEyeOpacity = (glow: number) => `calc(var(--veil) * ${glow})`

// 붙잡힌 큐브 면 색, tint는 해골 보라로 물든 몫
export const grabTint = (color: string, tint: number) =>
  tint > 0 ? blend(color, 'var(--color-skull-grab)', tint) : color

// 턱 딱딱 한 번의 턱과 몸 키프레임, 한 바퀴 cycle ms 안의 비
// 0.075초마다 벌렸다 닫고 닫는 순간 몸이 1px 튐
export const chatterLoops = (cycle: number) => {
  const at = (ms: number) => Math.min(1, ms / cycle)
  const down = (px: number) => `translateY(${px}px)`
  const jaw = [0, 75, 150, 225, 300].map((ms, i) => ({
    offset: at(ms),
    transform: down(i % 2 === 1 ? JAW_OPEN : 0),
  }))
  const body = [
    [0, 0],
    [140, 0],
    [150, -1],
    [185, 0],
    [290, 0],
    [300, -1],
    [335, 0],
  ].map(([ms, px]) => ({ offset: at(ms), transform: down(px) }))
  return {
    jaw: [...jaw, { ...jaw.at(-1)!, offset: 1 }],
    body: [...body, { ...body.at(-1)!, offset: 1 }],
  }
}
