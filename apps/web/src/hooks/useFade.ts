import { useCallback, useLayoutEffect, useRef } from 'react'

const EASE_SOFT = 'cubic-bezier(0.37, 0, 0.63, 1)'

// 투명도가 바뀔 때 서서히 옮겨 가는 Web Animations, 그리는 순서가 바뀌어 요소가 옮겨져도 이어지는 전환, from은 처음 그려질 때 시작 투명도
// grow는 옅을 때의 크기 비, 진해지며 커지고 옅어지며 줄어드는 전환
// late는 옮겨 가기 시작할 때까지 기다리는 ms, property는 판 여러 곳을 한꺼번에 바꿀 때 덜 무거운 칠 투명도
export const useFade = (
  opacity: number,
  duration = 320,
  from = opacity,
  grow = 1,
  late = 0,
  property: 'opacity' | 'fillOpacity' = 'opacity',
) => {
  const elements = useRef(new Set<Element>())
  // 요소마다 이 훅이 건 전환, getAnimations는 매번 스타일 계산을 강제하는 탓
  const fades = useRef(new WeakMap<Element, Animation>())
  const last = useRef(from)

  useLayoutEffect(() => {
    const from = last.current
    last.current = opacity
    if (from === opacity || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const rising = opacity > from
    for (const element of elements.current) {
      const fade = fades.current.get(element)
      const running = fade !== undefined && fade.playState === 'running'
      const style = running ? getComputedStyle(element) : null
      const start = style ? Number(style[property]) : from
      const scaled = style ? style.transform : `scale(${rising ? grow : 1})`
      fade?.cancel()
      const frames =
        grow === 1
          ? [{ [property]: start }, { [property]: opacity }]
          : [
              { [property]: start, transform: scaled },
              { [property]: opacity, transform: `scale(${rising ? 1 : grow})` },
            ]
      const timing = { duration, easing: EASE_SOFT, delay: late, fill: 'backwards' as const }
      fades.current.set(element, element.animate(frames, timing))
    }
  }, [opacity, duration, grow, late, property])

  return useCallback((element: Element | null) => {
    if (!element) return
    elements.current.add(element)
    return () => {
      elements.current.delete(element)
    }
  }, [])
}
