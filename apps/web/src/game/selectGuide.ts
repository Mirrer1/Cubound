import type { Guide } from './types'

export type SelectGuideTarget = 'stage' | 'locked' | 'stars' | 'worlds' | 'chapter' | 'chapterCard'

export interface SelectGuide {
  id: string // 문구 사전의 guide 키
  target: SelectGuideTarget
}

const STEPS: SelectGuide[] = [
  { id: 'selectStage', target: 'stage' },
  { id: 'selectLocked', target: 'locked' },
  { id: 'selectStars', target: 'stars' },
  { id: 'selectWorld', target: 'worlds' },
  { id: 'selectChapter', target: 'chapter' },
  { id: 'selectChapterCard', target: 'chapterCard' },
]

// 스테이지 선택 가이드 단계, 비출 카드가 없는 단계 제외
export const selectGuides = (hasOpen: boolean, hasLocked: boolean) =>
  STEPS.filter(
    ({ target }) => (target !== 'stage' || hasOpen) && (target !== 'locked' || hasLocked),
  )

const sameTarget = (
  a: Guide['target'] | SelectGuideTarget,
  b: Guide['target'] | SelectGuideTarget,
) => (typeof a === 'string' || typeof b === 'string' ? a === b : a.x === b.x && a.y === b.y)

// 같은 대상을 잇달아 비추는 단계 묶음의 첫 단계, 묶음 안에서는 영역 유지
export const guideRun = (guides: (Guide | SelectGuide)[], step: number) => {
  let first = step
  while (first > 0 && sameTarget(guides[first - 1].target, guides[step].target)) first--
  return first
}
