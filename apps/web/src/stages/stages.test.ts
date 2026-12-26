import { describe, expect, it } from 'vitest'

import {
  CHAPTER_SLOTS,
  STAGES_PER_WORLD,
  WORLDS,
  chapterStageIds,
  chapterStateOf,
  chapterUnlockStageId,
  currentWorldOf,
  cycleOf,
  isBossStage,
  isChapterReady,
  nextStageId,
  parseStageId,
  previousWorld,
  stageIdsOf,
  worldUnlockStageId,
  worldsOf,
} from '.'
import { followGuide, has, same, stepRects } from '@/components/board/frame'
import { toScreen } from '@/game/iso'
import { EMPTY_PROGRESS, type Progress } from '@/game/progress'
import { barCells, createState, move, rawHeight } from '@/game/rules'
import { solve } from '@/game/solver'
import type { Direction, GameState, Guide, Point, Stage } from '@/game/types'
import { validateStage } from '@/game/validate'
import { stageTextKey, worldTextKey } from '@/i18n'
import { en } from '@/i18n/en'

const STAGES = Object.entries(
  import.meta.glob<Stage>('./world-*/*.json', { eager: true, import: 'default' }),
)

const MADE_IDS = new Set(STAGES.map(([, stage]) => stage.id))

// 5장부터 묶음3 판, 풀이 검사는 CUBOUND_HEAVY=1 때만
const isHeavy = (stage: Stage) => cycleOf(parseStageId(stage.id).world) >= 5
const LIGHT_STAGES = STAGES.filter(([, stage]) => !isHeavy(stage))
const HEAVY_STAGES = process.env.CUBOUND_HEAVY ? STAGES.filter(([, stage]) => isHeavy(stage)) : []

type Spot = Point & { fuse?: boolean; boss?: boolean }

const isSpot = (value: unknown): value is Spot =>
  typeof value === 'object' && value !== null && 'x' in value && 'y' in value

// 판 상태의 그 이름에 든 자리, 새 요소 목록도 저절로 포함
const spotsIn = (game: GameState, key: keyof GameState): Spot[] =>
  key === 'bars' ? game.bars.flatMap(barCells) : [game[key]].flat().filter(isSpot)

// 놓으면 다른 목록이나 솟은 땅이 되는 것
const PLACED = new Set<keyof GameState>(['ladders', 'seeds'])

// 다시 연 가이드가 처음 그 칸에 있던 종류가 남았는데 다른 칸을 비추거나, 사각형이 그 칸 윗면을 벗어난 경우
const isLost = (start: GameState, game: GameState, guide: Guide) => {
  const { target } = guide
  if (typeof target !== 'object') return false
  const left = (Object.keys(start) as (keyof GameState)[]).flatMap((key) => {
    const first = PLACED.has(key) ? undefined : spotsIn(start, key).find((q) => same(q, target))
    const now = first
      ? spotsIn(game, key).filter((q) => q.fuse === first.fuse && q.boss === first.boss)
      : []
    return now.length > 0 ? [now] : []
  })
  const cell = followGuide(game, guide)!
  if (left.length === 0) return false
  if (!left.some((spots) => has(spots, cell))) return true
  const height = rawHeight(game, cell) ?? -1
  const top = toScreen(cell, height)
  return (
    height >= 0 &&
    !stepRects(game, guide, cell, top).some(
      (r) => top.x > r.x && top.x < r.x + r.width && top.y > r.y && top.y < r.y + r.height,
    )
  )
}

const lostGuides = (stage: Stage, path: Direction[]) => {
  const states = [createState(stage)]
  for (const direction of path) states.push(move(states[states.length - 1], direction).state)
  return (stage.guides ?? []).flatMap((guide) =>
    states.flatMap((game, moves) =>
      isLost(states[0], game, guide) ? [`${guide.id} ${moves}수`] : [],
    ),
  )
}

const expectSolved = (stage: Stage) => {
  const result = solve(stage)

  expect(result.status).toBe('solved')
  expect(stage.best).toBe(result.status === 'solved' ? result.moves : undefined)
  expect(lostGuides(stage, result.status === 'solved' ? result.path : [])).toEqual([])
}

describe('스테이지 데이터', () => {
  it.each(STAGES)('%s는 형식 검사를 통과한다', (_, stage) => {
    const result = validateStage(stage)

    expect(result.ok ? [] : result.errors).toEqual([])
  })

  // 혼자 35초, 전체 테스트 안에서 45초 안팎인 190에 맞춘 넉넉한 시간 제한
  it.each(LIGHT_STAGES)(
    '%s는 풀 수 있고 best가 최소 이동 수와 같고 다시 연 가이드가 맞는 곳을 비춘다',
    (_, stage) => expectSolved(stage),
    60000,
  )

  it.each(HEAVY_STAGES)(
    '%s는 풀 수 있고 best가 최소 이동 수와 같고 다시 연 가이드가 맞는 곳을 비춘다 (묶음3)',
    (_, stage) => expectSolved(stage),
    600000,
  )

  it.each(STAGES)('%s의 id가 파일 경로와 맞다', (path, stage) => {
    const [, world, file] = path.match(/world-(\d+)\/(\d+)\.json$/) ?? []

    expect(stage.id).toBe(`${Number(world)}-${Number(file)}`)
  })

  it.each(STAGES)('%s의 이름과 가이드 문구가 사전에 있다', (_, stage) => {
    const keys = [stageTextKey(stage.id), ...(stage.guides ?? []).map((g) => `guide.${g.id}`)]

    expect(keys.filter((key) => !(key in en))).toEqual([])
  })

  it.each(STAGES)('%s의 월드가 월드 목록에 있다', (_, stage) => {
    expect(WORLDS).toContain(parseStageId(stage.id).world)
  })

  it('모든 월드 이름이 사전에 있다', () => {
    expect(WORLDS.filter((world) => !(worldTextKey(world) in en))).toEqual([])
  })
})

describe('stageIdsOf', () => {
  it('만들어 둔 스테이지만 돌려준다', () => {
    const ids = WORLDS.flatMap((world) => stageIdsOf(world))

    expect(ids.filter((id) => !MADE_IDS.has(id))).toEqual([])
  })

  it('월드의 스테이지를 하나도 빠뜨리지 않는다', () => {
    const count = WORLDS.reduce((sum, world) => sum + stageIdsOf(world).length, 0)

    expect(count).toBe(MADE_IDS.size)
  })

  it.each(WORLDS)('%i월드는 번호순으로 돌려준다', (world) => {
    const numbers = stageIdsOf(world).map((id) => parseStageId(id).stage)

    expect(numbers).toEqual([...numbers].sort((a, b) => a - b))
  })

  it('열 판을 다 만든 월드는 열 판을 모두 돌려준다', () => {
    expect(stageIdsOf(1)).toHaveLength(STAGES_PER_WORLD)
  })

  it('없는 월드는 비어 있다', () => {
    expect(stageIdsOf(99)).toEqual([])
  })
})

describe('nextStageId', () => {
  it('월드 안에서는 다음 번호로 간다', () => {
    expect(nextStageId('1-3')).toBe('1-4')
  })

  it('월드 마지막 스테이지 다음은 다음 월드의 첫 스테이지다', () => {
    expect(nextStageId('1-10')).toBe('2-1')
  })

  it('다음은 언제나 만들어 둔 스테이지다', () => {
    const nextIds = WORLDS.flatMap((world) => stageIdsOf(world)).map((id) => nextStageId(id))

    expect(nextIds.filter((id) => id !== undefined && !MADE_IDS.has(id))).toEqual([])
  })

  it('마지막 월드의 마지막 스테이지 다음은 없다', () => {
    const ids = stageIdsOf(WORLDS[WORLDS.length - 1])

    expect(nextStageId(ids[ids.length - 1])).toBeUndefined()
  })

  it('만들지 않은 스테이지에서는 다음이 없다', () => {
    expect(nextStageId('99-1')).toBeUndefined()
  })
})

const cleared = (...ids: string[]): Progress => ({
  ...EMPTY_PROGRESS,
  stages: Object.fromEntries(ids.map((id) => [id, { bestMoves: 1, stars: 3 }])),
})

describe('cycleOf', () => {
  it('월드 다섯이 한 장이다', () => {
    expect([1, 5, 6, 10, 11].map(cycleOf)).toEqual([1, 1, 2, 2, 3])
  })
})

describe('worldsOf', () => {
  it('그 장에 든 월드를 번호순으로 돌려준다', () => {
    expect(worldsOf(1)).toEqual([1, 2, 3, 4, 5])
    expect(worldsOf(2)).toEqual([6, 7, 8, 9, 10])
  })

  it('만들지 않은 장은 비어 있다', () => {
    expect(worldsOf(99)).toEqual([])
  })
})

describe('chapterStageIds', () => {
  it('그 장의 스테이지를 월드 순서대로 이어 돌려준다', () => {
    const ids = chapterStageIds(1)

    expect(ids).toHaveLength(50)
    expect(ids[0]).toBe('1-1')
    expect(ids[10]).toBe('2-1')
    expect(ids[49]).toBe('5-10')
  })
})

describe('previousWorld', () => {
  it('목록에서 한 칸 앞 월드를 돌려준다', () => {
    expect(previousWorld(6)).toBe(5)
  })

  it('첫 월드는 앞이 없다', () => {
    expect(previousWorld(1)).toBeUndefined()
  })
})

describe('worldUnlockStageId', () => {
  it('앞 월드의 보스 스테이지를 클리어해야 열린다', () => {
    expect(worldUnlockStageId(2)).toBe('1-10')
    expect(worldUnlockStageId(6)).toBe('5-10')
  })

  it('첫 월드는 처음부터 열려 있다', () => {
    expect(worldUnlockStageId(1)).toBeUndefined()
  })
})

describe('chapterUnlockStageId', () => {
  it('장의 첫 월드를 여는 스테이지와 같다', () => {
    expect(chapterUnlockStageId(2)).toBe('5-10')
  })

  it('첫 장은 처음부터 열려 있다', () => {
    expect(chapterUnlockStageId(1)).toBeUndefined()
  })
})

describe('chapterStateOf', () => {
  it('판이 없는 장은 진행 기록과 상관없이 준비 중이다', () => {
    expect(isChapterReady(CHAPTER_SLOTS)).toBe(false)
    expect(chapterStateOf(EMPTY_PROGRESS, CHAPTER_SLOTS, 1, false)).toBe('soon')
    expect(chapterStateOf(EMPTY_PROGRESS, CHAPTER_SLOTS, 1, true)).toBe('soon')
  })

  it('판이 있는 장은 열림 조건과 지금 장으로 가른다', () => {
    expect(chapterStateOf(EMPTY_PROGRESS, 1, 1, false)).toBe('now')
    expect(chapterStateOf(EMPTY_PROGRESS, 2, 1, false)).toBe('locked')
    expect(chapterStateOf(cleared('5-10'), 2, 1, false)).toBe('open')
    expect(chapterStateOf(EMPTY_PROGRESS, 2, 1, true)).toBe('open')
  })
})

describe('currentWorldOf', () => {
  it('그 장에서 마지막으로 열린 월드를 돌려준다', () => {
    expect(currentWorldOf(cleared('1-10', '2-10'), 1)).toBe(3)
    expect(currentWorldOf(cleared('5-10', '6-10'), 2)).toBe(7)
  })

  it('장의 월드가 하나도 안 열렸으면 그 장의 첫 월드를 돌려준다', () => {
    expect(currentWorldOf(EMPTY_PROGRESS, 2)).toBe(6)
  })
})

describe('isBossStage', () => {
  it('월드의 열 번째 스테이지만 보스다', () => {
    expect(isBossStage('1-10')).toBe(true)
    expect(isBossStage('10-10')).toBe(true)
    expect(isBossStage('1-9')).toBe(false)
    expect(isBossStage('10-1')).toBe(false)
  })
})
