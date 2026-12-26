import { useCallback, useEffect, useState } from 'react'

import { type NightBeat, guideNightOf } from '@/components/board/frame'
import type { GameState } from '@/game/types'

// 같은 수의 첫 전환, 판 바탕 CSS 전환처럼 그 화면이 그려지는 프레임에 시작
// 뒤에 생긴 요소는 그 시작 시각을 따라 진행도에서 이어짐
const leaders = new WeakMap<NightBeat, Animation>()
// 그 수의 전환이 처음 시작한 때, 전환이 끝난 뒤 생긴 요소는 처음부터 다시 틀지 않고 끝 값으로
const began = new WeakMap<NightBeat, number>()

// 어둠 세기 --veil을 판 바탕 전환과 같은 시간과 곡선으로, 막 조각 진하기는 --veil × 빛 지도 값
// 투명도를 움직이면 브라우저가 칸 막을 따로 떼어 그려 경계에 흰 선, 값만 움직여 함께 그림
export const useNightFade = (beat: NightBeat | null) =>
  useCallback(
    (element: Element | null) => {
      if (!element || !beat) return
      const target = element as SVGElement | HTMLElement
      // 값이 같으면 다시 쓰지 않음, 지웠다 같은 값을 다시 써도 판 전체 스타일을 다시 셈
      const put = (value: number) => {
        if (target.style.getPropertyValue('--veil') !== String(value))
          target.style.setProperty('--veil', String(value))
      }
      const settle = () => put(beat.to)
      const now = performance.now()
      if (!began.has(beat)) began.set(beat, now)
      const over = now - (began.get(beat) ?? now) > (beat.seconds + beat.delay) * 1000 + 30
      if (beat.from === beat.to || over) {
        settle()
        // 다음 박자가 값을 덮어씀, 지우면 수마다 판 전체 스타일을 다시 셈
        return undefined
      }
      // 기다리는 동안은 처음 값만 두고 전환은 기다림이 끝난 때 검
      // 기다림까지 실은 전환을 바로 걸면 거는 순간 판 전체 스타일을 다시 셈, 큐브가 구르는 도중이라 폰에서 구르기가 끊겼음(21-3 24수)
      let fade: Animation | null = null
      // past는 전환이 시작할 때부터 지난 ms
      const start = (past: number) => {
        fade = element.animate([{ '--veil': beat.from }, { '--veil': beat.to }], {
          duration: beat.seconds * 1000,
          easing: beat.ease,
          fill: 'both',
        })
        const leader = leaders.get(beat)
        // 진행 위치를 바로 맞춤, 시작 시각만 맞추면 폰 브라우저는 첫 화면을 처음 값으로 그려 새 그림이 번쩍임
        // 기준 그림이 떼어졌으면 전환이 처음 시작한 시각으로 맞춤, 처음부터 다시 틀면 밝은 값으로 번쩍임
        fade.currentTime = leader?.currentTime ?? Math.max(0, past)
        if (!leader || leader.playState === 'idle') leaders.set(beat, fade)
        const own = fade
        own.finished
          .then(() => {
            settle()
            own.cancel()
          })
          .catch(() => {})
      }
      const wait = beat.delay * 1000 - (now - (began.get(beat) ?? now))
      let clock: Animation | null = null
      if (wait > 0) {
        put(beat.from)
        // 기다림을 재는 빈 전환, 타이머로 재면 바탕 CSS 전환보다 두세 프레임 늦어 판만 까맣게 비침
        clock = element.animate(null, wait)
        clock.finished.then(
          ({ startTime }) =>
            start(Number(document.timeline.currentTime) - Number(startTime) - wait),
          () => {},
        )
      } else start(-wait)
      return () => {
        clock?.cancel()
        // 떼어진 첫 전환은 다음 요소가 이어받음, 개발 모드는 붙였다 떼었다 다시 붙임
        if (fade && leaders.get(beat) === fade) leaders.delete(beat)
        fade?.cancel()
      }
    },
    [beat],
  )

// 이 수의 어둠 세기가 아직 바뀌는 중인지, 첫 전환이 끝나면 false
export const useNightTurning = (beat: NightBeat | null) => {
  const [settled, setSettled] = useState<NightBeat | null>(null)
  const turning = beat !== null && beat.from !== beat.to
  useEffect(() => {
    if (!beat || !turning) return
    let live = true
    let wait = 0
    const done = () => live && setSettled(beat)
    // 첫 전환이 끝나는 때, 첫 전환이 떼어지면 이어받은 전환, 없으면 시간으로
    const watch = () => {
      const leader = leaders.get(beat)
      if (leader) leader.finished.then(done, () => live && watch())
      else wait = window.setTimeout(done, (beat.seconds + beat.delay) * 1000 + 30)
    }
    watch()
    return () => {
      live = false
      window.clearTimeout(wait)
    }
  }, [beat, turning])
  return turning && settled !== beat
}

const steady = (beat: NightBeat | null): beat is NightBeat => beat !== null && beat.from === beat.to

// 어둠 세기가 그대로인 수는 같은 값에 닿는 앞 수 박자를 이어 씀
// 새 박자면 판 전체 --veil을 지웠다 다시 써 수 처음마다 판 전체 스타일을 다시 계산함
// 앞 수 전환이 아직 도는 중에 다음 수를 눌러도 끝 값으로 튀지 않고 이어 감
export const useSteadyBeat = (beat: NightBeat | null) => {
  const [kept, setKept] = useState(beat)
  const same = kept !== null && kept !== beat && steady(beat) && kept.to === beat.to
  if (kept !== beat && !same) setKept(beat)
  return same ? kept : beat
}

// 가이드가 지금 박자 대신 보여 주는 장면과 그 전 장면, 그 전 장면은 어둠이 바뀌는 연출의 출발점이고 수를 두면 null
// 단계를 넘겨도 같은 박자면 앞 장면 객체 유지, 새 객체는 밝아지던 연출이 끊기는 원인
export const useGuideNight = (game: GameState | null, guideId: string | undefined) => {
  const next = game && guideNightOf(game, guideId)
  const [shift, setShift] = useState({ game, shown: next, from: null as GameState | null })
  let { shown, from } = shift
  if (shift.game !== game || shift.shown?.moves !== next?.moves) {
    from = shift.game === game ? (shift.shown ?? game) : null
    shown = next
    setShift({ game, shown, from })
  }
  return { shown, from }
}
