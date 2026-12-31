import { animate, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'

// 목표가 바뀌면 지금 값에서 seconds 동안 옮겨 가는 값, 판 연출이 먼저 끝나도 이어지는 시계
export const useGlide = (target: number, seconds: number) => {
  const [value, setValue] = useState(target)
  const last = useRef(target)
  const duration = seconds * (useReducedMotion() ? 0.35 : 1)

  useEffect(() => {
    if (last.current === target) return
    const glide = animate(last.current, target, {
      duration,
      ease: 'easeInOut',
      onUpdate: (now) => {
        last.current = now
        setValue(now)
      },
    })
    return () => glide.stop()
  }, [target, duration])

  return value
}
