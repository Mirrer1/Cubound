export type Direction = 'up' | 'right' | 'down' | 'left'

export interface Point {
  x: number
  y: number
}

export type Entity = (
  | { type: 'box' }
  | { type: 'switch'; target: string }
  | { type: 'door'; id: string }
  | { type: 'lift'; id: string }
  | { type: 'warp'; id: string }
  | { type: 'ladder' }
  | { type: 'seed' }
  | { type: 'tram'; id: string; level: number; cells: Point[]; dir: 1 | -1 } // x, y는 cells 안의 시작 자리
  | { type: 'vine'; id: string; cells: Point[] } // x, y는 뿌리 칸, cells는 자랄 순서
  | { type: 'post'; length: number; boat: Point } // x, y는 말뚝 칸, boat는 묶인 배의 처음 자리
  | { type: 'whirlpool' }
  | { type: 'iceStone' }
  | { type: 'sluice' }
  | { type: 'keg'; fuse?: true } // fuse는 불이 닿고 4수 뒤에 터지는 심지 화약통
  | { type: 'bar'; axis: 'x' | 'y' } // x, y는 두 칸 쇠막대의 왼쪽이나 위쪽 끝
  | { type: 'skull'; boss?: true } // boss는 어둠에 큐브 대신 집으로 걷고 물지 않는 해골
  | { type: 'hook' }
  | { type: 'eye'; dir: Direction } // dir은 처음 바라보는 쪽
) &
  Point

export type Tram = Extract<Entity, { type: 'tram' }>

export type Limit = 'moves' | 'pushes' | 'climbs' | 'rides' | 'dir' | 'tide'

export interface StageRules {
  moveLimit?: number
  pushLimit?: number
  climbLimit?: number
  rideLimit?: number
  dirLimit?: { dir: Direction; count: number }
  swampDeepen?: boolean // 늪에 빠질 때마다 한 수씩 느는 버둥
  mushroomWither?: boolean // 밟힌 버섯이 시드는 판, 클리어 조건은 버섯 전부 밟기
  vineStop?: boolean // 큐브가 밟은 덩굴이 그 길이로 굳는 판
  seedGrow?: boolean // 솟은 씨앗 칸이 4수마다 한 층씩 세 층까지 솟는 판
  wind?: Direction // 4수마다 큐브가 밀려 가는 방향
  plug?: boolean // 땅 상자를 밀어 넣으면 소용돌이가 막히는 판
  melt?: number // 물에 뜬 얼음 돌이 녹기까지의 수
  lock?: Point // 갑문 판의 가 웅덩이 칸, 수위 장치가 비면 물이 높은 쪽
  tide?: boolean // 4수마다 판 전체 물이 차고 빠지는 판
  devour?: boolean // 불이 이어진 같은 높이 숯 끝까지 한 수에 번지는 판
  burnBox?: boolean // 불 붙은 큐브가 민 상자가 재가 되는 판
  forge?: boolean // 불붙은 숯에 닿은 막대가 세 칸으로 늘어나는 판
  trail?: boolean // 큐브가 처음부터 꺼지지 않는 불이고 지나간 칸이 3수 동안 타는 판
  pierce?: boolean // 갈고리가 줄에 선 것을 모두 꿰어 끄는 판
  turn?: boolean // 어둠이 끝날 때마다 모든 눈이 시계 방향으로 도는 판
}

export interface Stage {
  version: 1
  id: string
  name?: string // 유저가 만든 맵의 이름, 공식 스테이지 이름은 사전
  heights: number[][] // 행 먼저, -1은 바닥 없는 칸
  ice?: string[] // heights와 같은 모양, '#'이 얼음 칸
  swamp?: string[] // heights와 같은 모양, '#'이 늪 칸
  mushroom?: string[] // heights와 같은 모양, '#'이 버섯 칸
  cracks?: string[] // heights와 같은 모양, 1~9는 무너지기까지 견디는 횟수
  water?: number // 물 높이, 이보다 낮은 바닥 칸이 물 칸
  fire?: string[] // heights와 같은 모양, '*' 불씨 칸, '#' 숯 벽, '=' 숯 다리, '@' 화로
  shadow?: string[] // heights와 같은 모양, 숫자는 그림자 다리 윗면 높이
  start: Point
  goal: Point
  entities: Entity[]
  best?: number // 풀이 검사기가 구한 최소 이동 수
  rules?: StageRules
  guides?: Guide[]
  zones?: Zone[] // 카메라 구역, 없으면 맵 전체
}

// 칸 좌표나 화면 요소 이름
export type GuideTarget =
  | Point
  | 'restart'
  | 'moves'
  | 'pushes'
  | 'climbs'
  | 'rides'
  | 'dir'
  | 'wind'
  | 'melt'
  | 'lock'
  | 'tide'
  | 'night'

export interface Guide {
  id: string // 문구 사전의 키
  target: GuideTarget
}

export interface Zone {
  x: number
  y: number
  w: number
  h: number
}

// (x, y) 칸에서 direction 쪽 높은 칸에 기대 놓인 사다리
export type LeaningLadder = Point & { direction: Direction }

// 바닥에 놓인 사다리, dir이 있으면 ↑ ↓로 길게 누운 모습, 그림에만 쓰는 값
export type FloorLadder = Point & { dir?: 'down' }

// 무너지는 칸이 앞으로 견디는 횟수, -1은 이미 무너진 칸
export type Crack = Point & { left: number }

// 큐브가 떠난 꼬리 불 칸, left는 남은 수
export type Trail = Point & { left: number }

export interface TramSpot {
  id: string
  at: number // cells 안의 자리
  dir: 1 | -1
}

export interface VineSpot {
  id: string
  grown: number // 자라서 메운 칸 수
  stopped: boolean
}

export interface Keg extends Point {
  fuse: boolean
  lit: number // 심지 불이 터지기까지 남은 수, 0은 안 붙은 심지
}

export interface Bar extends Point {
  dir: Direction // 꼬리 끝 x, y에서 머리 끝 쪽
  length: number
  level: number // 막대가 얹힌 높이, 밑이 다 구덩이면 다리 높이
  heat: 'head' | 'tail' | null // 달궈져 늘어날 끝
}

export interface HeldLift {
  id: string
  up: boolean
}

export type Carried = 'ladder' | 'seed'

// 솟는 칸과 함께 올라간 것
export type Lifted = 'player' | 'box'

export interface PlantedSeed extends Point {
  left: number // 다음에 솟기까지 남은 수
  rises: number // 이미 솟은 층 수
}

export interface Skull extends Point {
  boss?: true
}

export interface Gaze extends Point {
  direction: Direction
}

// 그림자 다리에 오르거나 눈앞 길에 들어서기 전 칸, direction은 눈앞 길로 들어선 쪽
export type Entry = Point & { direction?: Direction }

export interface GameState {
  stage: Stage
  heights: number[][] // 상자와 덩굴로 메운 칸, 무너진 칸, 씨앗으로 솟은 칸이 반영된 높이
  boxes: Point[]
  tethered: Point[] // 말뚝 순서대로 묶인 배의 지금 자리
  plugged: Point[] // 상자로 막혀 보통 물 칸이 된 소용돌이
  stones: Point[] // 얼음 돌
  iced: Point[] // 언 칸 위에 올라선 상자, 얼어붙은 배는 제외
  melt: number | null // 물에 뜬 얼음 돌이 녹기까지 남은 수, 녹는 판이 아니거나 뜬 돌이 없으면 null
  cracks: Crack[]
  sparks: Point[] // 아직 안 켜진 불씨 칸
  burning: Point[] // 불붙은 숯, 이번 수 동안 통행 불가
  ashes: Point[] // 재가 된 숯, 숯 다리 자리는 바닥 없는 칸
  flame: number // 큐브 불의 남은 수, 0은 꺼진 불
  trail: Trail[]
  charred: Point[] // 재가 된 상자 자리
  kegs: Keg[]
  scorched: Point[] // 터진 화약통 자리, 그림에만 쓰는 값
  bars: Bar[]
  held: HeldLift[] // 막대가 걸쳐 제자리에 멈춘 엘리베이터 발판
  skulls: Skull[]
  gazes: Gaze[] // 고개를 돌린 해골, 그림에만 쓰는 값
  trams: TramSpot[]
  swamps: Point[] // 남아 있는 늪 칸, 상자가 가라앉은 칸은 제외
  mushrooms: Point[] // 남아 있는 버섯 칸, 시드는 판에서 밟힌 칸은 제외
  vines: VineSpot[]
  struggles: number // 지금 선 늪 칸에서 버둥거린 수
  sinks: number // 늪에 빠진 횟수
  ladders: FloorLadder[]
  leaningLadders: LeaningLadder[]
  seeds: Point[]
  planted: PlantedSeed[] // 아직 솟을 차례가 남은 심은 칸
  carrying: Carried | null
  player: Point
  entry: Entry | null
  moves: number
  pushes: number // 상자를 민 이동 수
  climbs: number // 한 층 올라선 이동 수
  rides: number // 발판에 올라탄 횟수
  dirUses: number // 제한된 방향으로 센 이동 수
  cleared: boolean
}

// 갈고리에 걸린 것 하나, 제자리에 남으면 from과 같은 to
export type HookPull =
  | {
      kind: 'box' | 'skull' | 'keg'
      from: Point
      to: Point
      result: 'slid' | 'fell' | 'filled'
      drop?: number // 떨어진 층 수
    }
  | {
      kind: 'ladder'
      from: FloorLadder | LeaningLadder
      to: FloorLadder | LeaningLadder
      result: 'slid' | 'fell'
      drop?: number
    }
  | {
      kind: 'bar'
      bar: number // bars 순서
      cell: Point // 사슬이 걸린 칸
      from: Bar
      to: Bar
      tip?: true // 한쪽 끝이 낮은 땅에 닿게 기우는 수
      bridge?: true // 다리로 내려앉는 수
    }

interface BarMove {
  type: 'barPushed'
  bar: number // bars 순서
  from: Bar
  to: Bar
  pivot: Point | null // 돌기의 축 칸
  tip?: true // 한쪽 끝이 낮은 땅에 닿게 기우는 수
  bridge?: true // 다리로 내려앉는 수
}

export type GameEvent =
  | { type: 'moved'; from: Point; to: Point }
  | { type: 'fell'; from: Point; to: Point; drop: number } // drop은 떨어진 층 수
  | { type: 'climbed'; from: Point; to: Point; via: 'box' | 'ladder' }
  | { type: 'slid'; subject: 'player' | 'box' | 'stone' | 'keg'; from: Point; to: Point } // 얼음 위 미끄러짐, 이웃하지 않을 수도 있는 from과 to
  | {
      type: 'pushed'
      from: Point
      to: Point
      result: 'slid' | 'fell' | 'filled' | 'floated' // floated는 땅에서 물에 떨어져 뜬 상자
      drop?: number // 떨어진 층 수
    }
  | { type: 'returned'; from: Point; to: Point } // 밝아질 때 다리 위에서 오르기 전 칸으로 간 큐브
  | { type: 'shadowFilled'; at: Point } // 밝아질 때 다리 위 상자가 빠져 메운 칸
  | { type: 'awoke'; turned?: true } // 어둠이 끝나 눈이 뜨인 수, turned는 모든 눈이 시계 방향으로 돈 판
  | {
      type: 'spotted' // 시선에 들켜 튕겨 나온 큐브
      from: Point
      to: Point
      via: Point[] // 한 칸씩 내려앉으며 되짚는 눈앞 길 위의 칸
      rise: number // 오른 층 수, 내려가면 음수
      over?: true // 물건이나 무너진 칸을 넘어간 수
      lost?: true // 양옆과 온 길로 나갈 칸이 없어 가장 가까운 칸으로 간 수
    }
  | {
      type: 'boxShoved' // 시선에서 튕겨 나온 큐브에 밀린 상자
      from: Point
      to: Point
      result: 'slid' | 'fell' | 'filled' | 'floated'
      drop?: number // 떨어진 층 수
    }
  | { type: 'kegShoved'; from: Point; to: Point; result: 'slid' | 'fell'; drop?: number } // 시선에서 튕겨 나온 큐브에 밀린 화약통
  | (Omit<BarMove, 'type'> & { type: 'barShoved' }) // 시선에서 튕겨 나온 큐브에 밀린 막대
  | { type: 'cracked'; at: Point; left: number; gone: boolean; worn?: true } // gone은 바닥 없는 칸이 되었는지 여부, worn은 이미 다 닳은 칸에 올라선 수
  | { type: 'struggled'; at: Point } // 늪에서 제자리에 선 수
  | { type: 'sank'; at: Point } // 늪에 밀려 들어가 가라앉는 상자
  | { type: 'pickedUp'; at: Point; item: Carried }
  | { type: 'placed'; ladder: LeaningLadder }
  | { type: 'door'; id: string; open: boolean }
  | { type: 'lift'; id: string; up: boolean }
  | { type: 'warped'; from: Point; to: Point }
  | { type: 'rowed'; from: Point; to: Point } // 뜬 상자를 탄 채 함께 간 한 칸
  | { type: 'pulled'; from: Point; to: Point } // 소용돌이에 끌려 한 칸 간 빈 배
  | { type: 'plugged'; at: Point } // 밀어 넣은 땅 상자로 막힌 소용돌이
  | {
      type: 'stonePushed'
      from: Point
      to: Point
      result: 'slid' | 'fell' | 'filled' | 'floated' | 'rowed' // rowed는 물에 뜬 채 한 칸
      drop?: number // 떨어진 층 수
    }
  | { type: 'stonePulled'; from: Point; to: Point } // 소용돌이에 끌려 한 칸 간 물에 뜬 얼음 돌
  | { type: 'melted'; at: Point } // 녹아 사라진 얼음 돌
  | { type: 'froze'; cells: Point[] } // 이번 수에 언 물 칸
  | { type: 'thawed'; cells: Point[] } // 이번 수에 녹아 물로 돌아간 칸
  | { type: 'kindled'; at: Point } // 큐브가 밟아 켜진 불씨 칸
  | { type: 'caught'; from: Point; to: Point } // from에서 번져 불붙은 숯 to
  | { type: 'ashed'; cells: Point[]; smothered?: Point[] } // 재가 된 숯, smothered는 그 옆이나 켠 불씨 옆에서 덮여 못 붙은 숯
  | { type: 'torched'; from: Point; to: Point } // 불 붙은 큐브가 from에서 불을 옮긴 숯 벽 to
  | { type: 'ignited'; at: Point; by: 'brazier' | 'fire' } // 큐브에 붙거나 4로 다시 찬 불, fire는 번진 불
  | { type: 'doused'; at: Point } // 큐브 불의 남은 수가 0이 된 수
  | { type: 'trailLit'; at: Point } // 큐브가 떠나 꼬리 불이 켜진 칸
  | { type: 'trailOut'; at: Point } // 꼬리 불이 꺼진 칸
  | { type: 'boxBurned'; at: Point } // 불 붙은 큐브가 밀어 재가 된 상자
  | { type: 'kegPushed'; from: Point; to: Point; result: 'slid' | 'fell'; drop?: number } // drop은 떨어진 층 수
  | { type: 'torchedKeg'; from: Point; to: Point } // 불 붙은 큐브가 from에서 불을 옮긴 화약통 to
  | { type: 'fuseLit'; at: Point }
  | { type: 'fuseTicked'; at: Point; left: number }
  | { type: 'exploded'; at: Point; lowered: Point[]; caught: Point[] } // 연쇄 순서대로 하나씩, lowered는 한 층 깎인 칸, caught는 불이 붙은 숯
  | { type: 'blasted'; from: Point; to: Point; direction: Direction } // 폭발에 밀려 to 쪽으로 간 이동, 그 이동의 이벤트는 바로 뒤
  | { type: 'blastBraced'; direction: Direction } // 밀릴 자리가 막혀 폭발을 버틴 수
  | BarMove
  | { type: 'barSettled'; bar: number; from: number; to: number } // 밑 칸이 바뀌어 달라진 막대 높이
  | { type: 'barHeated'; bar: number; end: 'head' | 'tail' }
  | {
      type: 'barStretched'
      bar: number
      at: Point // 늘어난 칸
      shoved: { subject: 'player' | 'box'; from: Point; to: Point } | null
    }
  | {
      type: 'skullPushed'
      from: Point
      to: Point
      result: 'slid' | 'fell'
      drop?: number // 떨어진 층 수
      spotted?: true // 시선에서 튕겨 나온 큐브가 민 경우
    }
  | {
      type: 'skullWalked'
      from: Point
      to: Point
      rise: number // 오른 층 수, 내려가면 음수
      opened?: true // 이번 수에 열린 문으로 든 걸음
      bySkull?: true // 그 문을 먼저 걸은 해골이 연 경우
      dawn?: true // 그 문을 큐브가 연 어둠 마지막 수
    }
  | { type: 'skullStuck'; at: Point } // 어둠에 사방이 막혀 제자리에서 움찔하는 해골
  | { type: 'wriggled'; direction: Direction } // 해골에게 붙잡혀 제자리에 선 수, direction은 누른 쪽
  | { type: 'grabbed'; at: Point[]; nightfall?: true } // 이번 수에 큐브를 붙잡은 해골 자리, nightfall은 어둠이 내린 수
  | { type: 'released'; at: Point[] } // 이번 수에 큐브를 놓은 해골 자리
  | {
      type: 'hooked'
      at: Point
      direction: Direction
      reach: number // 사슬이 날아간 칸 수, 걸리거나 박힌 칸 포함
      end: 'caught' | 'wall' | 'miss'
      pulls: HookPull[] // 갈고리에서 가까운 차례
    }
  | { type: 'tram'; id: string; from: Point; to: Point }
  | { type: 'grew'; id: string; at: Point } // 덩굴이 한 칸 뻗어 메운 칸
  | { type: 'stiffened'; id: string } // 큐브가 밟아 그 길이로 굳은 덩굴
  | { type: 'planted'; at: Point; direction: Direction } // direction은 턱 쪽으로 민 방향
  | { type: 'seedTicked'; at: Point; left: number } // 심은 칸이 솟기까지 남은 수
  | { type: 'rose'; at: Point; height: number; lifted: Lifted[]; growing: boolean } // height는 솟은 뒤 바닥 높이, growing은 또 솟을 차례가 남았는지 여부
  | { type: 'blown'; from: Point; to: Point; direction: Direction } // 바람에 밀려 to 쪽으로 간 이동, 그 이동의 이벤트는 바로 뒤
  | { type: 'braced'; direction: Direction; sheltered?: true } // 바람을 버틴 수, sheltered는 바람 오는 쪽이 막혀 숨은 경우
  | { type: 'sluice'; up: boolean; pool?: 0 | 1; cells: Point[]; tide?: true } // 수위가 바뀐 웅덩이, pool은 갑문 판의 가 0과 나 1, cells는 새로 잠기거나 드러난 칸, tide는 밀물 판
  | { type: 'blocked'; direction: Direction; flooded?: true; pit?: true; skull?: true } // flooded는 큐브가 선 칸에 물이 차오르는 수, pit는 화약통을 구덩이 쪽으로 민 수, skull은 해골을 못 미는 쪽으로 민 수
  | { type: 'limit'; limit: Limit } // 보스 제약에 막힌 이동
  | { type: 'cleared' }

export interface MoveResult {
  state: GameState
  events: GameEvent[]
}
