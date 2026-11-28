import type { GameState, Stage } from '../types'

// 밝은 네 수와 어두운 네 수의 한 바퀴
export const NIGHT_CYCLE = 8
// 어둠이 시작되는 박자 자리, 그 앞 자리는 어둠 1수 전
export const DARK_FROM = 4

// 박자 자리 3은 어둠 1수 전, 4~7은 어둠
export const nightBeat = (state: GameState) => state.moves % NIGHT_CYCLE

export const isNightStage = (stage: Stage) => Number(stage.id.split('-')[0]) >= 21

export const isDark = (state: GameState) =>
  isNightStage(state.stage) && nightBeat(state) >= DARK_FROM
