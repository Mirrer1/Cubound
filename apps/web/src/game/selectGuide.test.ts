import { describe, expect, it } from 'vitest'

import { guideRun, selectGuides } from './selectGuide'
import type { Guide } from './types'

const targets = (hasOpen: boolean, hasLocked: boolean) =>
  selectGuides(hasOpen, hasLocked).map((guide) => guide.target)

describe('selectGuides', () => {
  it('열린 카드와 잠긴 카드가 다 있으면 여섯 단계를 차례대로 비춘다', () => {
    expect(targets(true, true)).toEqual([
      'stage',
      'locked',
      'stars',
      'worlds',
      'chapter',
      'chapterCard',
    ])
  })

  it('잠긴 카드가 없으면 잠긴 카드 단계를 건너뛴다', () => {
    expect(targets(true, false)).toEqual(['stage', 'stars', 'worlds', 'chapter', 'chapterCard'])
  })

  it('월드가 잠겨 열린 카드가 없으면 판 카드 단계를 건너뛴다', () => {
    expect(targets(false, true)).toEqual(['locked', 'stars', 'worlds', 'chapter', 'chapterCard'])
  })

  it('단계마다 다른 문구를 쓴다', () => {
    const ids = selectGuides(true, true).map((guide) => guide.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('guideRun', () => {
  const guides: Guide[] = [
    { id: 'a', target: { x: 1, y: 2 } },
    { id: 'b', target: { x: 1, y: 2 } },
    { id: 'c', target: 'night' },
    { id: 'd', target: 'night' },
    { id: 'e', target: { x: 2, y: 2 } },
  ]

  it('앞 단계와 같은 칸이나 같은 요소를 비추면 그 묶음의 첫 단계를 준다', () => {
    expect([0, 1, 2, 3, 4].map((step) => guideRun(guides, step))).toEqual([0, 0, 2, 2, 4])
  })
})
