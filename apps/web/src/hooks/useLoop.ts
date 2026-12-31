import { useCallback } from 'react'

// 문서 시계에 맞춘 무한 반복 연출, 그리는 순서가 바뀌어 요소가 옮겨져도 이어지는 위상, delay는 위상을 늦추는 ms, on이 거짓인 동안 정지
// settle은 멈출 때 제자리로 돌아가는 ms, 다시 돌 때는 제자리 출발
export const useLoop = (
  keyframes: Keyframe[],
  duration: number,
  delay = 0,
  on = true,
  settle = 0,
) =>
  useCallback(
    (element: Element | null) => {
      if (!element || !on || matchMedia('(prefers-reduced-motion: reduce)').matches) return
      const loop = element.animate(keyframes, { duration, delay, iterations: Infinity })
      if (settle === 0) loop.startTime = 0
      return () => {
        const { transform } = getComputedStyle(element)
        loop.cancel()
        if (settle > 0) element.animate([{ transform }, { transform: 'none' }], settle)
      }
    },
    [keyframes, duration, delay, on, settle],
  )
