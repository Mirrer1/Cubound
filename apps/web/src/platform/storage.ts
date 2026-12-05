import { EMPTY_PROGRESS, type Progress, migrateProgress } from '@/game/progress'
import type { Session } from '@/game/session'
import { type Language, isLanguage, languageFrom } from '@/i18n'

const KEY = 'cubound:progress'
const LANGUAGE_KEY = 'cubound:language'
const SESSION_KEY = 'cubound:session'
const WORLD_KEY = 'cubound:world'
const OVERVIEW_KEY = 'cubound:overview'
const SELECT_GUIDE_KEY = 'cubound:selectGuide'

export interface ProgressStorage {
  load: () => Progress
  save: (progress: Progress) => void
}

export interface LanguageStorage {
  load: () => Language
  save: (language: Language) => void
}

// 목록에서 마지막으로 보던 월드, 시작과 스테이지 선택이 따로 기억하는 자리
export interface WorldStorage {
  load: (all: boolean) => number | undefined
  save: (all: boolean, world: number) => void
}

// 판 보기 단계, zoom은 큐브를 따라가는 확대, middle은 폰 세로 중간, whole은 판 전체
export type ViewLevel = 'zoom' | 'middle' | 'whole'

export interface OverviewStorage {
  load: (stageId: string) => ViewLevel
  save: (stageId: string, level: ViewLevel) => void
}

export interface SelectGuideStorage {
  load: () => boolean
  save: () => void
}

export interface SessionStorage {
  load: () => unknown // 지금 스테이지와 맞는지는 game/session.ts의 restoreSession 몫
  save: (session: Session) => void
  clear: () => void
}

// 저장이 막힌 브라우저에서도 게임이 계속되는 실패 무시
export const localProgressStorage: ProgressStorage = {
  load: () => {
    try {
      const saved = localStorage.getItem(KEY)
      return saved ? migrateProgress(JSON.parse(saved)) : EMPTY_PROGRESS
    } catch {
      return EMPTY_PROGRESS
    }
  },
  save: (progress) => {
    try {
      localStorage.setItem(KEY, JSON.stringify(progress))
    } catch {
      // 이번 세션 진행과 무관한 저장 실패
    }
  },
}

// 고른 적이 없으면 기기 언어
export const localLanguageStorage: LanguageStorage = {
  load: () => {
    try {
      const saved = localStorage.getItem(LANGUAGE_KEY)
      if (isLanguage(saved)) return saved
    } catch {
      // 저장을 못 읽어도 기기 언어로 시작
    }
    return languageFrom(navigator.languages)
  },
  save: (language) => {
    try {
      localStorage.setItem(LANGUAGE_KEY, language)
    } catch {
      // 이번 세션 진행과 무관한 저장 실패
    }
  },
}

// 한 칸에 담은 두 자리, 시작은 순서대로 푸는 자리, 스테이지 선택은 구경하는 자리
const readWorlds = (): Record<string, unknown> => {
  try {
    const saved = localStorage.getItem(WORLD_KEY)
    const parsed: unknown = saved ? JSON.parse(saved) : null
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

export const localWorldStorage: WorldStorage = {
  load: (all) => {
    const world = readWorlds()[all ? 'all' : 'play']
    return Number.isInteger(world) ? (world as number) : undefined
  },
  save: (all, world) => {
    try {
      localStorage.setItem(
        WORLD_KEY,
        JSON.stringify({ ...readWorlds(), [all ? 'all' : 'play']: world }),
      )
    } catch {
      // 이번 세션 진행과 무관한 저장 실패
    }
  },
}

// 진행 중인 스테이지 하나의 중간 상태, 진행 기록과 다른 키
export const localSessionStorage: SessionStorage = {
  load: () => {
    try {
      const saved = localStorage.getItem(SESSION_KEY)
      return saved ? JSON.parse(saved) : null
    } catch {
      return null
    }
  },
  save: (session) => {
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session))
    } catch {
      // 이번 세션 진행과 무관한 저장 실패
    }
  },
  clear: () => {
    try {
      localStorage.removeItem(SESSION_KEY)
    } catch {
      // 지우지 못해도 다음 저장이 덮어쓰는 값
    }
  },
}

// 스테이지마다 고른 보기, 스테이지 id에 켠 상태, 처음 들어간 스테이지는 기본 보기
// 맵 크기마다 맞는 보기가 달라 한 값으로 나누어 쓰지 않음, 나중에 보기 단계가 늘어도 스테이지마다 기억
const readOverview = (): Record<string, unknown> => {
  const saved = localStorage.getItem(OVERVIEW_KEY)
  if (!saved) return {}
  try {
    const parsed: unknown = JSON.parse(saved)
    // 예전 한 값 저장('true', 'false')은 스테이지 기록이 아니라 버림
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

// 스테이지마다 고른 보기 단계, 두 단계 때 저장한 true는 판 전체
export const localOverviewStorage: OverviewStorage = {
  load: (stageId) => {
    try {
      const saved = readOverview()[stageId]
      return saved === true || saved === 'whole' ? 'whole' : saved === 'middle' ? 'middle' : 'zoom'
    } catch {
      return 'zoom'
    }
  },
  save: (stageId, level) => {
    try {
      const all = readOverview()
      if (level === 'zoom') delete all[stageId]
      else all[stageId] = level
      localStorage.setItem(OVERVIEW_KEY, JSON.stringify(all))
    } catch {
      // 이번 세션 진행과 무관한 저장 실패
    }
  },
}

// 스테이지 선택 가이드를 처음 한 번 띄운 기록, 저장소가 막히면 띄우지 않음
export const localSelectGuideStorage: SelectGuideStorage = {
  load: () => {
    try {
      return localStorage.getItem(SELECT_GUIDE_KEY) === 'seen'
    } catch {
      return true
    }
  },
  save: () => {
    try {
      localStorage.setItem(SELECT_GUIDE_KEY, 'seen')
    } catch {
      // 이번 세션 진행과 무관한 저장 실패
    }
  },
}
