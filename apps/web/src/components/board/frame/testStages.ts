import { AIM } from '../view'
import { type HookedEvent, hookTimes } from './hookTimeFrame'
import { createState, move } from '@/game/rules'
import type { Direction, GameState, Point, Stage } from '@/game/types'

export const STAGE: Stage = {
  version: 1,
  id: 'test-frame',
  name: '프레임',
  heights: [[1, 1, 0, -1, 0]],
  start: { x: 0, y: 0 },
  goal: { x: 4, y: 0 },
  entities: [],
}

export const ICE_STAGE: Stage = {
  version: 1,
  id: 'test-ice',
  name: '얼음',
  heights: [[0, 0, 0, 0, 0]],
  ice: ['.###.'],
  start: { x: 0, y: 0 },
  goal: { x: 4, y: 0 },
  entities: [],
}

// 큐브가 한 층 높은 스위치에서 올라간 발판으로 옮겨 서면 발판과 함께 내려앉는 판
export const LIFT_STAGE: Stage = {
  version: 1,
  id: 'test-lift',
  name: '발판',
  heights: [
    [0, 1, 0],
    [0, 1, 0],
  ],
  start: { x: 1, y: 0 },
  goal: { x: 0, y: 0 },
  entities: [
    { type: 'switch', x: 1, y: 1, target: 'a' },
    { type: 'lift', x: 2, y: 1, id: 'a' },
  ],
}

// 밀린 상자가 얼음을 건너 스위치에 닿으면 큐브가 선 발판이 올라가는 판
export const SLIDE_SWITCH_STAGE: Stage = {
  version: 1,
  id: 'test-slide-switch',
  name: '미끄러지는 스위치',
  heights: [
    [0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0],
  ],
  ice: ['..##.', '.....'],
  start: { x: 0, y: 0 },
  goal: { x: 4, y: 1 },
  entities: [
    { type: 'box', x: 1, y: 0 },
    { type: 'lift', x: 1, y: 0, id: 'a' },
    { type: 'switch', x: 4, y: 0, target: 'a' },
  ],
}

// 한 칸 걸어 들어간 짝 칸에서 저쪽 짝 칸으로 옮겨 서는 판
export const WARP_STAGE: Stage = {
  version: 1,
  id: 'test-warp',
  name: '짝 칸',
  heights: [[0, 0, 0, 0, 0]],
  start: { x: 0, y: 0 },
  goal: { x: 4, y: 0 },
  entities: [
    { type: 'warp', x: 1, y: 0, id: 'a' },
    { type: 'warp', x: 3, y: 0, id: 'a' },
  ],
}

export const TRAM_CELLS: Point[] = [
  { x: 1, y: 1 },
  { x: 2, y: 1 },
  { x: 3, y: 1 },
]

export const TRAM_STAGE: Stage = {
  version: 1,
  id: 'test-tram',
  name: '움직이는 발판',
  heights: [
    [0, 0, 0, 0, 0, 0],
    [0, -1, -1, -1, 0, 0],
    [0, 0, 0, 0, 0, 0],
  ],
  start: { x: 0, y: 1 },
  goal: { x: 5, y: 2 },
  entities: [{ type: 'tram', x: 1, y: 1, id: 'tram-a', level: 0, cells: TRAM_CELLS, dir: 1 }],
}

export const board = () => {
  const prev = createState(TRAM_STAGE)
  return { prev, ...move(prev, 'right') }
}

export const ride = () => {
  const prev = move(createState(TRAM_STAGE), 'right').state
  return { prev, ...move(prev, 'right') }
}

export const SWAMP_STAGE: Stage = {
  version: 1,
  id: 'test-swamp',
  name: '늪',
  heights: [[0, 0, 0, 0, 0]],
  swamp: ['..#..'],
  start: { x: 1, y: 0 },
  goal: { x: 4, y: 0 },
  entities: [],
}

// 늪 옆에 선 큐브가 상자를 늪으로 밀어 넣는 판
export const SINK_STAGE: Stage = {
  ...SWAMP_STAGE,
  start: { x: 0, y: 0 },
  entities: [{ type: 'box', x: 1, y: 0 }],
}

export const enterSwamp = () => {
  const prev = createState(SWAMP_STAGE)
  return { prev, ...move(prev, 'right') }
}

export const struggleSwamp = () => {
  const prev = enterSwamp().state
  return { prev, ...move(prev, 'right') }
}

export const leaveSwamp = () => {
  const prev = move(struggleSwamp().state, 'right').state
  return { prev, ...move(prev, 'right') }
}

export const sinkBox = () => {
  const prev = createState(SINK_STAGE)
  return { prev, ...move(prev, 'right') }
}

// (1,0) 버섯을 밟으면 한 층 벽인 (2,0)을 넘어 (3,0)에 내리는 판
export const HOP_STAGE: Stage = {
  version: 1,
  id: 'test-frame-mushroom',
  name: '버섯',
  heights: [[0, 0, 1, 0, 0, 0, 0]],
  start: { x: 0, y: 0 },
  goal: { x: 6, y: 0 },
  entities: [],
  mushroom: ['.#.....'],
}

// (1,0)과 (3,0)이 이어져 한 수에 다섯 칸을 가는 판
export const CHAIN_STAGE: Stage = {
  ...HOP_STAGE,
  heights: [[0, 0, 0, 0, 0, 0, 0]],
  mushroom: ['.#.#...'],
}

// 착지 칸이 두 층 높아 뛰지 못하고 버섯에 올라서는 판
export const STAND_STAGE: Stage = {
  ...HOP_STAGE,
  heights: [
    [0, 0, 0, 2, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0],
  ],
  mushroom: ['.#.....', '.......', '.......'],
}

// 밟힌 버섯이 시드는 보스 판
export const DRY_STAGE: Stage = { ...CHAIN_STAGE, rules: { mushroomWither: true } }

export const hop = (stage: Stage) => {
  const prev = createState(stage)
  const { state, events } = move(prev, 'right')
  return { prev, state, events }
}

// 오른쪽 (3, 1)과 (3, 2)가 한 층 높아 (2, 1)에 심는 판
export const SEED_STAGE: Stage = {
  version: 1,
  id: 'test-seed-frame',
  heights: [
    [0, 0, 0, 0, 0, 0],
    [0, 0, 0, 1, 0, 0],
    [0, 0, 0, 1, 0, 0],
  ],
  start: { x: 0, y: 1 },
  goal: { x: 5, y: 0 },
  entities: [{ type: 'seed', x: 1, y: 1 }],
}

export const SEED_AT = { x: 2, y: 1 }

// 씨앗을 주워 (2, 1)에 심는 수순
export const PLANT: Direction[] = ['right', 'right', 'right']

// 심은 뒤 옆 칸을 오가 네 번째 수에 큐브가 심은 칸으로 들어서며 솟는 수순
export const RIDE: Direction[] = [...PLANT, 'left', 'right', 'left', 'right']

// 마지막 수의 앞 상태와 결과
export const lastMove = (stage: Stage, directions: Direction[], from = createState(stage)) => {
  const prev = directions.slice(0, -1).reduce((state, d) => move(state, d).state, from)
  const { state, events } = move(prev, directions[directions.length - 1])
  return { prev, game: state, events }
}

export const WIND_STAGE: Stage = {
  version: 1,
  id: 'test-wind',
  name: '바람',
  heights: [
    [0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0],
  ],
  start: { x: 3, y: 1 },
  goal: { x: 4, y: 0 },
  entities: [],
  rules: { wind: 'left' },
}

// 이동 세 번을 쓴 상태, 다음 센 수에 부는 바람
export const gust = (stage: Partial<Stage> = {}, direction: Direction = 'up') => {
  const prev = { ...createState({ ...WIND_STAGE, ...stage }), moves: 3 }
  const { state: game, events } = move(prev, direction)
  return { prev, game, events }
}

// 물 높이 1, (1,1) 소용돌이가 오른쪽 물길 (2~5,1)을 끄는 판, 줄 위의 배 둘과 (5,2) 땅 상자
export const WHIRL_STAGE: Stage = {
  version: 1,
  id: 'test-whirl',
  name: '소용돌이',
  heights: [
    [1, 1, 1, 1, 1, 1, 1],
    [1, 0, 0, 0, 0, 0, 1],
    [1, 1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1, 1],
  ],
  water: 1,
  start: { x: 3, y: 0 },
  goal: { x: 6, y: 3 },
  entities: [
    { type: 'whirlpool', x: 1, y: 1 },
    { type: 'box', x: 3, y: 1 },
    { type: 'box', x: 4, y: 1 },
    { type: 'box', x: 5, y: 2 },
  ],
}

// 위에서 (1,1) 땅 상자를 밀어 (1,2) 소용돌이를 막는 판
export const PLUG_STAGE: Stage = {
  version: 1,
  id: 'test-plug',
  name: '마개',
  heights: [
    [1, 1, 1, 1],
    [1, 1, 1, 1],
    [1, 0, 0, 1],
    [1, 1, 1, 1],
  ],
  water: 1,
  start: { x: 1, y: 0 },
  goal: { x: 3, y: 3 },
  entities: [
    { type: 'whirlpool', x: 1, y: 2 },
    { type: 'box', x: 1, y: 1 },
  ],
  rules: { plug: true },
}

// 물 높이 1, x 2~4와 y 2~3이 물 칸, (2,1) 땅 위 얼음 돌을 아래로 밀면 뜨는 판
// (4,1)은 소용돌이 판에서 끌릴 자리, (0,1)은 땅 위로만 밀리는 돌
export const STONE_STAGE: Stage = {
  version: 1,
  id: 'test-stone',
  name: '얼음 돌',
  heights: [
    [1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1],
    [1, 1, 0, 0, 0, 1],
    [1, 1, 0, 0, 0, 1],
    [1, 1, 1, 1, 1, 1],
  ],
  water: 1,
  start: { x: 2, y: 0 },
  goal: { x: 5, y: 4 },
  entities: [{ type: 'iceStone', x: 2, y: 1 }],
}

// 물 높이 1, (0,0) 수위 장치, (0,1) 늘 물인 칸의 배, (1,1)이 잠기는 줄, 왼쪽으로 장치에 올라 아래 배로 내려섬
export const SLUICE_STAGE: Stage = {
  version: 1,
  id: 'test-sluice',
  name: '수위',
  heights: [
    [2, 2, 2],
    [0, 1, 2],
  ],
  water: 1,
  start: { x: 1, y: 0 },
  goal: { x: 2, y: 1 },
  entities: [
    { type: 'sluice', x: 0, y: 0 },
    { type: 'box', x: 0, y: 1 },
  ],
}

// 물 높이 1, (3,1) 소용돌이, (1,1) 잠기는 줄의 땅 상자, 왼쪽으로 장치에 오르면 상자가 떠서 끌림
export const SLUICE_WHIRL_STAGE: Stage = {
  version: 1,
  id: 'test-sluice-whirl',
  name: '수위 소용돌이',
  heights: [
    [2, 2, 2, 2],
    [2, 1, 1, 0],
  ],
  water: 1,
  start: { x: 1, y: 0 },
  goal: { x: 3, y: 0 },
  entities: [
    { type: 'sluice', x: 0, y: 0 },
    { type: 'box', x: 1, y: 1 },
    { type: 'whirlpool', x: 3, y: 1 },
  ],
}

// 물 높이 1, (2,1) 얼음 돌 옆 (1,1)이 잠기는 줄, 왼쪽으로 장치에 오르면 (1,1)이 어는 판
export const SLUICE_ICE_STAGE: Stage = {
  version: 1,
  id: 'test-sluice-ice',
  name: '수위 얼음',
  heights: [
    [2, 2, 2],
    [2, 1, 2],
  ],
  water: 1,
  start: { x: 1, y: 0 },
  goal: { x: 2, y: 0 },
  entities: [
    { type: 'sluice', x: 0, y: 0 },
    { type: 'iceStone', x: 2, y: 1 },
  ],
}

// 물 높이 1, 가 웅덩이 (1,1)과 (2,1), 나 웅덩이 (4,1)과 (5,1), 사이 (3,1) 수위 장치에서 위아래로 갈린 판
export const LOCK_STAGE: Stage = {
  version: 1,
  id: 'test-lock',
  name: '갑문',
  heights: [
    [2, 2, 2, 2, 2, 2, 2],
    [2, 0, 1, 2, 1, 0, 2],
    [2, 2, 2, 2, 2, 2, 2],
  ],
  water: 1,
  start: { x: 3, y: 0 },
  goal: { x: 6, y: 0 },
  entities: [
    { type: 'sluice', x: 3, y: 1 },
    { type: 'box', x: 2, y: 1 },
    { type: 'box', x: 4, y: 1 },
  ],
  rules: { lock: { x: 1, y: 1 } },
}

// 물 높이 1, (1,2) (2,2) (3,2)가 잠기는 줄, (4,2)는 늘 물, (5,1)은 높이 3, 나머지는 높이 2인 밀물 판
export const TIDE_STAGE: Stage = {
  version: 1,
  id: 'test-tide',
  heights: [
    [2, 2, 2, 2, 2, 2],
    [2, 2, 2, 2, 2, 3],
    [2, 1, 1, 1, 0, 2],
    [2, 2, 2, 2, 2, 2],
  ],
  water: 1,
  start: { x: 1, y: 0 },
  goal: { x: 5, y: 0 },
  entities: [],
  rules: { tide: true },
}

// 왔다 갔다 네 수, 밀물 판의 물때 한 번
export const SHUTTLE: Direction[] = ['right', 'left', 'right', 'left']

// 화약통 (2,1) 둘레 위 두 층, 오른쪽 한 층, 아래 숯 벽, 숯 (3,2)가 타는 중이면 다음 수에 불이 (2,2)로 옴
export const KEG_STAGE: Stage = {
  version: 1,
  id: 'test-keg',
  name: '화약통',
  heights: [
    [1, 1, 2, 0, 0],
    [1, 1, 0, 1, 0],
    [0, 0, 0, 0, 0],
  ],
  fire: ['.....', '.....', '..##.'],
  start: { x: 1, y: 0 },
  goal: { x: 4, y: 0 },
  entities: [{ type: 'keg', x: 2, y: 1 }],
}

// 숯이 타는 판에서 한 수, 아래로 가면 화약통 옆이라 밀려남
export const blast = (stage: Partial<Stage> = {}, direction: Direction = 'left') => {
  const prev = { ...createState({ ...KEG_STAGE, ...stage }), burning: [{ x: 3, y: 2 }] }
  const { state: game, events } = move(prev, direction)
  return { prev, game, events }
}

// 어둠이 있는 세 칸 판
export const NIGHT_STAGE: Stage = {
  version: 1,
  id: '21-1',
  heights: [[0, 0, 0]],
  start: { x: 0, y: 0 },
  goal: { x: 2, y: 0 },
  entities: [],
}

export const nightAt = (moves: number, stage = NIGHT_STAGE) => ({ ...createState(stage), moves })

// (2,2)에서 위 (2,1) 불씨로 오르는 어둠 판, 불씨 옆 화약통은 큐브를 옆 칸이나 온 칸으로 밀어냄
export const EMBER_STAGE: Stage = {
  version: 1,
  id: '23-1',
  heights: Array.from({ length: 4 }, () => [1, 1, 1, 1, 1]),
  fire: ['.....', '..*..', '.....', '.....'],
  start: { x: 2, y: 2 },
  goal: { x: 4, y: 3 },
  entities: [],
}

// 해골 하나가 큐브와 한 줄로 선 어둠 판
export const SKULL_STAGE: Stage = {
  version: 1,
  id: '22-1',
  heights: [
    [0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0],
  ],
  start: { x: 0, y: 1 },
  goal: { x: 0, y: 0 },
  entities: [{ type: 'skull', x: 4, y: 1 }],
}

// 가운데 (6, 6)에 갈고리가 놓인 넓은 판, 스테이지 번호가 없어 어둠 제외
export const HOOK_STAGE: Stage = {
  version: 1,
  id: 'test-hook',
  name: '갈고리',
  heights: Array.from({ length: 13 }, () => Array<number>(13).fill(0)),
  start: { x: 0, y: 0 },
  goal: { x: 0, y: 12 },
  entities: [{ type: 'hook', x: 6, y: 6 }],
}

// 갈고리 칸에서 direction 쪽으로 cells칸, side는 그 줄에서 옆으로 비킨 칸
export const onLine = (direction: Direction, cells: number, side = 0): Point => {
  const { u, v } = AIM[direction]
  return { x: 6 + u * cells + v * side, y: 6 + v * cells + u * side }
}

// 큐브가 direction 쪽으로 갈고리 칸에 들어서는 수
export const shootHook = (
  direction: Direction,
  state: Partial<GameState> = {},
  stage: Partial<Stage> = {},
) => {
  const prev = {
    ...createState({ ...HOOK_STAGE, ...stage }),
    player: onLine(direction, -1),
    ...state,
  }
  const { state: game, events } = move(prev, direction)
  return { prev, game, events }
}

// 줄 위 cells칸 높이를 바꾼 판
export const carved = (
  direction: Direction,
  cells: Record<number, number>,
): Pick<Stage, 'heights'> => ({
  heights: HOOK_STAGE.heights.map((row, y) =>
    row.map((h, x) => {
      const found = Object.entries(cells).find(([n]) => {
        const p = onLine(direction, Number(n))
        return p.x === x && p.y === y
      })
      return found ? found[1] : h
    }),
  ),
})

// 수가 시작되자마자 갈고리가 나가는 것으로 잰 시간
export const hookShot = (...given: Parameters<typeof shootHook>) => {
  const shot = shootHook(...given)
  const event = shot.events.find((e): e is HookedEvent => e.type === 'hooked')
  if (!event) throw new Error('갈고리가 나가지 않는 수')
  return { ...shot, event, times: hookTimes(event, 0) }
}
