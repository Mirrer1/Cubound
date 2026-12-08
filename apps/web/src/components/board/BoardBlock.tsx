import { blockFaces } from '@/game/iso'

interface BoardBlockProps {
  x: number
  y: number
  width: number
  depth: number
  top: string
  left: string
  right: string
  sealed?: boolean // 다 어두운 칸에서 윗면 이음매를 메우는 옆면 제 색 테두리, 어둠 세기 0.1에서 다 차는 진하기
}

const BoardBlock = ({ x, y, width, depth, top, left, right, sealed = false }: BoardBlockProps) => {
  const faces = blockFaces(x, y, width, depth)
  const side = (fill: string) =>
    sealed
      ? { fill, stroke: fill, strokeWidth: 0.6, strokeOpacity: 'min(1, var(--veil) * 10)' }
      : { fill }

  return (
    <g>
      <polygon points={faces.left} style={side(left)} />
      <polygon points={faces.right} style={side(right)} />
      <polygon points={faces.top} style={{ fill: top }} />
    </g>
  )
}

export default BoardBlock
