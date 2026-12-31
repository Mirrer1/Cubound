import { motion } from 'motion/react'
import { type CSSProperties, useId } from 'react'

import BoardSlot, { type SlotScene } from './BoardSlot'
import type { Slot } from './frame'
import { TILE } from '@/game/iso'

const GLOW = { opacity: 'calc(var(--veil) * 0.75)' }
const LIT = { '--veil': 0 } as CSSProperties

interface BoardGlimpseProps {
  slot: Slot
  frame: SlotScene
}

// 어둠에 묻힌 가이드 대상, 칸 옆면을 뺀 윗면과 그 위만 희미하게
const BoardGlimpse = ({ slot, frame }: BoardGlimpseProps) => {
  const clipId = useId()
  const { x, y } = slot.look
  const half = TILE.width / 2

  return (
    <motion.g
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
    >
      <clipPath id={clipId}>
        <path
          d={`M${x - half},${y}l${half},${TILE.height / 2}l${half},${-TILE.height / 2}v-200h${-TILE.width}Z`}
        />
      </clipPath>
      <g clipPath={`url(#${clipId})`} style={GLOW}>
        <g style={LIT}>
          <BoardSlot slot={slot} frame={frame} />
        </g>
      </g>
    </motion.g>
  )
}

export default BoardGlimpse
