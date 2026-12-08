import {
  type CSSProperties,
  type ReactNode,
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import BoardBlock from './BoardBlock'
import type { FireLook } from './frame'
import {
  ASH_LUMPS,
  ASH_MARK,
  CHAR_WALL,
  EMBER_LIFE,
  EMBER_SPOTS,
  FLICKER,
  FLICKER_MS,
  type ShadePath,
  blend,
  bridgePieces,
  charTone,
  emberKeyframes,
  fireStyle,
  floorFaces,
  glowOf,
  isoPoint,
  logQuads,
  lumpTops,
  pileLumps,
  wallAshTone,
  wallCrumble,
} from './view'
import { TILE, blockFaces } from '@/game/iso'
import { useLoop } from '@/hooks/useLoop'

const HOT = { fill: 'var(--color-heat-hot)' }
const CORE = { fill: 'var(--color-heat-core)' }

// 어두워지는 수부터 어둠이 걷히는 수 전까지 참인 판 값
const Dark = createContext(false)

// 빛 조각 마스크 밝기, 어둠 값만큼 검정
const maskTone = (value: number) =>
  `color-mix(in srgb, black calc(var(--veil) * ${value * 100}%), white)`

// 윗면 조각을 나중에, 가려진 옆면 까만 조각 테두리가 윗면 끝을 덮는 경우 방지
const topLast = (pieces: ShadePath[]) => [
  ...pieces.filter((p) => p.face !== 'top'),
  ...pieces.filter((p) => p.face === 'top'),
]

// 바닥에 고이는 빛 세 겹의 크기와 진하기 비
const POOL = [
  [1, 0.35],
  [0.74, 0.6],
  [0.5, 1],
]

// 불씨 칸 돌 테와 재 바닥, 숯 한 덩이 칸 폭 배수와 높이 px
const SPARK = { rim: 0.6, bed: 0.48, glow: 0.34, coal: 0.2, coalHeight: 4, pool: 1.05, rise: 9 }

const plate = (x: number, y: number, scale: number) => blockFaces(x, y, TILE.width * scale, 0).top

const ashFaces = (ember: boolean) =>
  ember
    ? {
        top: 'var(--color-heat-top)',
        left: 'var(--color-heat-left)',
        right: 'var(--color-heat-right)',
      }
    : {
        top: 'var(--color-ash-top)',
        left: 'var(--color-ash-left)',
        right: 'var(--color-ash-right)',
      }

interface DarkBoardProps {
  dark: boolean
  children: ReactNode
}

export const DarkBoard = ({ dark, children }: DarkBoardProps) => (
  <Dark value={dark}>{children}</Dark>
)

interface EmberProps {
  x: number
  y: number
  i: number
  top: number
  cycle: number
  every: number
}

const Ember = ({ x, y, i, top, cycle, every }: EmberProps) => {
  const dark = useContext(Dark)
  const keyframes = useMemo(() => emberKeyframes(top, cycle), [top, cycle])
  const loop = useLoop(keyframes, cycle, i * every, !dark)
  const size = i % 2 ? 1.2 : 1.5

  return (
    <polygon
      ref={loop}
      points={`${x},${y - size} ${x + size * 0.7},${y} ${x},${y + size} ${x - size * 0.7},${y}`}
      opacity={0}
      style={i % 2 ? HOT : CORE}
    />
  )
}

interface EmbersProps {
  x: number
  y: number // 불티가 나는 면 가운데
  count: number
  top: number
  every: number
  opacity: number
}

// 드문드문 오르는 작은 불티, 움직임 줄이기 설정과 어두운 판은 제외
export const Embers = ({ x, y, count, top, every, opacity }: EmbersProps) => {
  const cycle = Math.max(count * every, EMBER_LIFE + 100)
  const spots = EMBER_SPOTS.slice(0, count).map(([u, v]) => isoPoint(x, y, u, v, 3))

  return (
    <g opacity={opacity}>
      {spots.map((p, i) => (
        <Ember key={i} x={p.x} y={p.y} i={i} top={top} cycle={cycle} every={every} />
      ))}
    </g>
  )
}

interface FlickerProps {
  opacity: number
  children: ReactNode
}

// 2.4초 주기로 일렁이는 빛, 진하기는 바깥 묶음 몫, 어두운 판에서는 정지
export const Flicker = ({ opacity, children }: FlickerProps) => {
  const dark = useContext(Dark)
  const loop = useLoop(FLICKER, FLICKER_MS, 0, !dark)

  return (
    <g opacity={opacity}>
      <g ref={loop}>{children}</g>
    </g>
  )
}

interface PoolProps {
  x: number
  y: number
  scale: number
  opacity: number
  core?: boolean
}

export const Pool = ({ x, y, scale, opacity, core = false }: PoolProps) => (
  <g opacity={opacity}>
    {POOL.map(([k, a]) => (
      <polygon key={k} points={plate(x, y, scale * k)} opacity={a} style={core ? CORE : HOT} />
    ))}
  </g>
)

interface BoardFireProps extends Omit<FireLook, 'kind'> {
  part: 'floor' | 'pile' // 땅 높이의 그림, 칸 위에 선 숯 벽
  kind: NonNullable<FireLook['kind']>
  x: number
  y: number // 칸 윗면 중심
  parity: boolean
  tier: number
  markShaded?: boolean // 어둠 칸은 재 자국을 칸 쪽에서 빛 조각대로 칠함
  shade?: ShadePath[] | null // 어둠 칸 숯 다리 판의 빛 조각
}

// 큐브가 오갈 때 불씨가 켜지고 꺼지는 빠르기
const SPARK_GLIDE_MS = 750

// 불씨 켜짐을 천천히 바꿈, CSS 전환은 큐브가 좌우로 갈 때 그리는 순서가 바뀌어 칸이 다시 붙으면 취소돼 Web Animation으로
const useGlide = (lit: number, glide: boolean) => {
  const ref = useRef<SVGGElement>(null)
  const shown = useRef(lit)
  // 이 훅이 건 전환, getAnimations는 부를 때마다 판 전체 스타일 계산을 강제해 어둠 판에서 느림
  const running = useRef<Animation | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const last = running.current
    const live = last !== null && last.playState !== 'finished' && last.playState !== 'idle'
    const from = live ? Number(getComputedStyle(el).opacity) : shown.current
    last?.cancel()
    running.current = null
    shown.current = lit
    // 켜질 땐 바로(큐브 밑이라 안 보임), 꺼질 때만 천천히. 번갈아 밟아도 떠날 때마다 다 켜진 채로 식어 감
    if (!glide || lit >= from) return
    running.current = el.animate([{ opacity: from }, { opacity: lit }], {
      duration: SPARK_GLIDE_MS,
      easing: 'ease-in-out',
    })
  }, [lit, glide])
  return ref
}

// 꺼지는 동안에도 일렁임과 불티를 남겨 둠
const useLitTail = (lit: number) => {
  const [tail, setTail] = useState(lit > 0)
  if (lit > 0 && !tail) setTail(true)
  useEffect(() => {
    if (lit > 0) return
    const id = setTimeout(() => setTail(false), SPARK_GLIDE_MS)
    return () => clearTimeout(id)
  }, [lit])
  return lit > 0 || tail
}

const BoardFire = ({
  part,
  kind,
  x,
  y,
  parity,
  tier,
  heat,
  lit,
  glide,
  stand,
  crumble,
  mark,
  boss,
  markShaded = false,
  shade = null,
}: BoardFireProps) => {
  const sparkShown = useLitTail(kind === 'spark' ? lit : 0)
  const glideRef = useGlide(kind === 'spark' ? lit : 0, glide)
  const tone = charTone(heat)
  const glow = glowOf(heat)
  const style = fireStyle(boss)
  const inner = Math.min(1, style.inner)
  const burning = glow * (1 - crumble)
  const wall = wallCrumble(crumble)
  const bridge = bridgePieces(crumble)
  const lumps = lumpTops(x, y, pileLumps(parity))
  const ashLumps = lumpTops(
    x,
    y,
    ASH_LUMPS.map((l) => ({ ...l, height: l.height * (1 - 0.6 * wall.sink) })),
  )
  const pieces = lumpTops(x, y + bridge.drop, bridge.pieces)
  // 옆 칸과 닿는 테두리 픽셀을 까맣게 덮지 않게 안으로 줄인 판
  const slab = blockFaces(x, y, TILE.width - 3, TILE.lip - 1)
  const logs = logQuads(x, y, parity)
  const floorTop = floorFaces(tier, parity).top
  const pileTop = y - CHAR_WALL.height

  return part === 'pile' ? (
    <g>
      {stand > 0 && wall.pile > 0 && (
        <g opacity={stand * wall.pile}>
          {lumps.map((l, i) => (
            <BoardBlock
              key={i}
              x={l.top.x}
              y={l.top.y}
              width={TILE.width * l.scale}
              depth={l.height}
              top={i > 0 ? tone.hi : tone.top}
              left={tone.left}
              right={tone.right}
            />
          ))}
          {glow > 0 && (
            <Flicker opacity={glow}>
              {lumps.map((l, i) => (
                <g key={i}>
                  <polygon
                    points={plate(l.top.x, l.top.y, l.scale * 0.62)}
                    opacity={0.75 * inner}
                    style={HOT}
                  />
                  <polygon
                    points={plate(l.top.x, l.top.y, l.scale * 0.34)}
                    opacity={0.85 * inner}
                    style={CORE}
                  />
                </g>
              ))}
              {boss && <Pool x={x} y={pileTop} scale={0.7} opacity={0.35} core />}
            </Flicker>
          )}
        </g>
      )}
      {wall.lumps > 0 && (
        <g opacity={wall.lumps}>
          {ashLumps.map((l, i) => (
            <g key={i}>
              <BoardBlock
                x={l.top.x}
                y={l.top.y}
                width={TILE.width * l.scale}
                depth={l.height}
                {...ashFaces(l.ember)}
              />
              {l.ember && (
                <polygon
                  points={plate(l.top.x, l.top.y, l.scale * 0.42)}
                  opacity={0.55 * (1 - wall.sink)}
                  style={HOT}
                />
              )}
            </g>
          ))}
        </g>
      )}
      {burning > 0 && stand > 0 && (
        <Embers
          x={x}
          y={pileTop}
          count={style.count}
          top={style.rise}
          every={style.every}
          opacity={burning * stand}
        />
      )}
    </g>
  ) : kind === 'spark' ? (
    <g>
      <polygon points={plate(x, y, SPARK.rim)} style={{ fill: 'var(--color-stove-top)' }} />
      <polygon points={plate(x, y, SPARK.bed)} style={{ fill: 'var(--color-stove-bed)' }} />
      <BoardBlock
        x={x}
        y={y - SPARK.coalHeight}
        width={TILE.width * SPARK.coal}
        depth={SPARK.coalHeight}
        top="var(--color-char-top)"
        left="var(--color-char-left)"
        right="var(--color-char-right)"
      />
      {/* 켜진 모습을 위에 겹쳐 투명도로 켜고 끔, 큐브가 오가며 바뀔 땐 천천히. 어둠에 덮이지 않아 어둠 속에서도 혼자 식어 감 */}
      <g ref={glideRef} className="deco-glow" opacity={lit}>
        <polygon points={plate(x, y, SPARK.bed)} style={{ fill: 'var(--color-heat-crack)' }} />
        <polygon points={plate(x, y, SPARK.glow)} style={HOT} />
        <BoardBlock
          x={x}
          y={y - SPARK.coalHeight}
          width={TILE.width * SPARK.coal}
          depth={SPARK.coalHeight}
          top="var(--color-heat-core)"
          left="var(--color-heat-crack)"
          right="var(--color-heat-hot)"
        />
        {sparkShown && (
          <Flicker opacity={1}>
            <Pool x={x} y={y} scale={SPARK.pool} opacity={0.1} />
            <polygon points={plate(x, y - SPARK.coalHeight, 0.12)} opacity={0.9} style={CORE} />
          </Flicker>
        )}
        {sparkShown && (
          <Embers
            x={x}
            y={y - SPARK.coalHeight}
            count={1}
            top={SPARK.rise}
            every={fireStyle(false).every}
            opacity={1}
          />
        )}
      </g>
    </g>
  ) : kind === 'wall' ? (
    <g>
      {mark > 0 && !markShaded && (
        <polygon
          points={plate(x, y, crumble > 0 ? wall.smudge : ASH_MARK)}
          opacity={mark}
          style={{ fill: blend(floorTop, 'var(--color-ash-top)', wallAshTone(crumble)) }}
        />
      )}
      {burning > 0 && (
        <Flicker opacity={burning * stand}>
          <Pool x={x} y={y} scale={style.pool} opacity={style.poolOpacity * style.inner} />
        </Flicker>
      )}
    </g>
  ) : (
    <g>
      {burning > 0 && stand > 0 && (
        <Flicker opacity={burning * stand}>
          <Pool x={x} y={y} scale={style.pool} opacity={style.poolOpacity * style.inner} />
        </Flicker>
      )}
      {stand > 0 && bridge.slab > 0 && (
        <g opacity={stand * bridge.slab}>
          {shade && (
            // 어둠 칸 판은 까만 판 위에 빛 조각 마스크로 비친 밝은 판, 테두리 밝은 선 방지
            <g style={{ fill: 'var(--color-night)' }}>
              <polygon points={slab.top} />
              <polygon points={slab.left} />
              <polygon points={slab.right} />
            </g>
          )}
          <g
            className={shade ? 'deco-night' : undefined}
            style={shade ? ({ '--deco-veil': 0 } as CSSProperties) : undefined}
            mask={shade ? `url(#bridge-shade-${x}-${y})` : undefined}
          >
            {shade && (
              <mask id={`bridge-shade-${x}-${y}`}>
                {topLast(shade).map((piece, i) => (
                  <path
                    key={i}
                    d={piece.d}
                    strokeWidth={2}
                    style={{
                      fill: maskTone(piece.value),
                      stroke: maskTone(piece.value),
                    }}
                  />
                ))}
              </mask>
            )}
            <BoardBlock
              x={x}
              y={y}
              width={TILE.width}
              depth={TILE.lip}
              top={tone.lo}
              left={tone.left}
              right={tone.right}
            />
            {logs.map((log, i) => (
              <g key={i}>
                <polygon points={log.body} style={{ fill: tone.top }} />
                <polygon
                  points={log.grain}
                  style={{ fill: log.bright ? tone.hi : blend(tone.top, tone.hi, 0.5) }}
                />
              </g>
            ))}
          </g>
          {glow > 0 && (
            <Flicker opacity={glow}>
              {logs.map((log, i) => (
                <g key={i}>
                  <polygon points={log.hot} opacity={0.7 * inner} style={HOT} />
                  <polygon points={log.core} opacity={0.8 * inner} style={CORE} />
                </g>
              ))}
              {boss && <Pool x={x} y={y} scale={0.7} opacity={0.35} core />}
            </Flicker>
          )}
        </g>
      )}
      {bridge.opacity > 0 && (
        <g opacity={bridge.opacity}>
          {pieces.map((piece, i) => (
            <BoardBlock
              key={i}
              x={piece.top.x}
              y={piece.top.y}
              width={TILE.width * piece.scale}
              depth={piece.height}
              {...ashFaces(piece.ember)}
            />
          ))}
        </g>
      )}
      {burning > 0 && stand > 0 && (
        <Embers
          x={x}
          y={y}
          count={style.count}
          top={style.rise}
          every={style.every}
          opacity={burning * stand}
        />
      )}
    </g>
  )
}

export default BoardFire
