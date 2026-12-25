import { inZone } from '@/game/camera'
import { TILE, toScreen } from '@/game/iso'
import type { Point, Zone } from '@/game/types'

const HEADROOM = TILE.layer // 칸 위에 선 큐브와 든 사다리 몫으로 위아래에 두는 여유
const PAD = 0.04 // 필드 한 변에서 여백이 차지하는 비율
const BASE_MAX_TILE = 145 // 작은 화면에서 쓰는 칸 폭 상한 px
const MIN_TILE = 48 // 칸 폭 하한 px
const VIEW_PER_TILE = 6 // 상한이 화면 짧은 변의 몇 분의 1인지 나타내는 값
const SMALL_VIEW_WIDTH = 600 // 폰 세로만 드는 필드 폭 px
const SHORT_VIEW_HEIGHT = 400 // 폰 가로만 드는 필드 높이 px
const SHORT_MIN_TILE = 48 // 폰 가로 칸 폭 하한 px
const WHOLE_TILE = 88 // 처음부터 판 전체를 보여 주는 판 전체 칸 폭 하한 px

export type ViewBox = [number, number, number, number]

export interface Box {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export interface ViewSize {
  width: number
  height: number
}

// 작은 구역의 과한 확대를 막는 칸 폭 상한, 큰 화면에서는 함께 커지는 값
export const maxTile = (view: ViewSize) =>
  Math.max(BASE_MAX_TILE, Math.min(view.width, view.height) / VIEW_PER_TILE)

const isShortView = (view: ViewSize) => view.height > 0 && view.height < SHORT_VIEW_HEIGHT

export const isSmallView = (view: ViewSize) =>
  (view.width > 0 && view.width < SMALL_VIEW_WIDTH) || isShortView(view)

const MIDDLE_MIN_TILE = 28 // 폰 세로 중간 보기 칸 폭 하한 px

// 폰 세로 중간 보기 칸 폭, 확대와 판 전체 칸 폭의 곱의 제곱근
export const middleTileFor = (zoomTile: number, wholeTile: number) =>
  Math.min(zoomTile, Math.max(MIDDLE_MIN_TILE, Math.sqrt(zoomTile * wholeTile)))

export const ZOOM_GAIN = 1.3 // 보기 한 단계가 칸 폭을 키우는 배율 하한, 확대 버튼과 중간 보기의 기준

// 폰 세로 중간 보기를 두는 판, 확대와 판 전체 칸 폭이 한 단계 1.3배씩 두 단계 넘게 차이 나는 경우
export const hasMiddleStep = (zoomTile: number, wholeTile: number) =>
  zoomTile >= wholeTile * ZOOM_GAIN ** 2

// 작은 화면에서 확대해 보이는 칸 폭 하한
export const minTileFor = (view: ViewSize, zoomTile: number) =>
  view.width > 0 && view.width < SMALL_VIEW_WIDTH
    ? zoomTile
    : isShortView(view)
      ? SHORT_MIN_TILE
      : MIN_TILE

// 무너진 칸도 처음 높이로, 덩굴이 자랄 길도 처음부터 바닥으로 센 높이
// 칸이 사라지거나 덩굴이 자랄 때 화면이 따라 움직이지 않는 이유
export const cameraHeights = (stage: number[][], heights: number[][], vinePath: Point[] = []) =>
  heights.map((row, y) =>
    row.map((h, x) =>
      Math.max(h, stage[y][x], vinePath.some((p) => p.x === x && p.y === y) ? 0 : -1),
    ),
  )

// 구역 칸이 그려지는 범위, 구역이 없으면 맵 전체
export const zoneBox = (heights: number[][], zone?: Zone): Box => {
  const blocks = heights.flatMap((row, y) =>
    row.flatMap((h, x) =>
      h >= 0 && (!zone || inZone(zone, { x, y })) ? [{ h, screen: toScreen({ x, y }, h) }] : [],
    ),
  )

  return {
    minX: Math.min(...blocks.map((b) => b.screen.x - TILE.width / 2)),
    maxX: Math.max(...blocks.map((b) => b.screen.x + TILE.width / 2)),
    minY: Math.min(...blocks.map((b) => b.screen.y - TILE.height / 2)) - HEADROOM,
    maxY:
      Math.max(...blocks.map((b) => b.screen.y + TILE.height / 2 + b.h * TILE.layer + TILE.lip)) +
      HEADROOM,
  }
}

// 구역이 담기면 가운데, 넘치면 비출 자리를 따라가다 구역 가장자리에서 멈추는 자리
const place = (min: number, max: number, size: number, look: number) =>
  size >= max - min ? (min + max - size) / 2 : Math.min(Math.max(look - size / 2, min), max - size)

// 구역을 화면 한가운데에 놓고 화면과 같은 비율로 만든 viewBox, look은 구역이 화면보다 클 때 비출 화면 좌표
// tile은 구역 크기와 무관하게 쓰는 칸 폭 px
export const viewBoxFor = (
  box: Box,
  view: ViewSize,
  look?: Point,
  minTile = MIN_TILE,
  tile?: number,
): ViewBox => {
  const width = box.maxX - box.minX
  const height = box.maxY - box.minY
  // 화면 크기를 아직 재지 못했을 때의 구역 범위
  if (view.width === 0 || view.height === 0) return [box.minX, box.minY, width, height]

  // 확대만 막는 상한, 구역이 화면보다 커서 배율이 이미 작을 때는 무관
  const fit = Math.min(
    (view.width * (1 - PAD * 2)) / width,
    (view.height * (1 - PAD * 2)) / height,
    maxTile(view) / TILE.width,
  )
  // 화면 크기를 따라 키우지 않는 하한, 넓은 화면은 칸이 이미 커서 무관
  const scale = tile ? tile / TILE.width : Math.max(fit, minTile / TILE.width)
  const vw = view.width / scale
  const vh = view.height / scale
  const at = look ?? { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 }

  return [place(box.minX, box.maxX, vw, at.x), place(box.minY, box.maxY, vh, at.y), vw, vh]
}

// 화면 가운데와 배율, 판 크기가 바뀌어도 보이는 자리와 크기가 이어지는 보간 단위
export interface Cam {
  x: number
  y: number
  scale: number
}

export const camOf = ([vx, vy, vw, vh]: ViewBox, view: ViewSize): Cam => ({
  x: vx + vw / 2,
  y: vy + vh / 2,
  scale: view.width / vw,
})

export const viewBoxOfCam = ({ x, y, scale }: Cam, view: ViewSize): ViewBox => {
  const vw = view.width / scale
  const vh = view.height / scale
  return [x - vw / 2, y - vh / 2, vw, vh]
}

export const lerpCam = (a: Cam, b: Cam, p: number): Cam => ({
  x: a.x + (b.x - a.x) * p,
  y: a.y + (b.y - a.y) * p,
  scale: a.scale + (b.scale - a.scale) * p,
})

// viewBox 안에 범위가 다 들어오는 경우, 판 전체가 이미 보여 전체 보기가 필요 없는 화면
export const coversBox = ([vx, vy, vw, vh]: ViewBox, box: Box) =>
  box.minX >= vx - 1 && box.maxX <= vx + vw + 1 && box.minY >= vy - 1 && box.maxY <= vy + vh + 1

const tileFor = (box: Box, view: ViewSize, minTile: number) =>
  (TILE.width * view.width) / viewBoxFor(box, view, undefined, minTile)[2]

// 구역 화면에서 판 내내 쓰는 칸 폭, 가장 작은 구역 기준이라 구역이 바뀌어도 배율 유지
// 작은 화면이나 판 전체 칸이 충분히 크거나 그 칸 폭보다 작아지지 않으면 판 전체라서 없음
// 판정 기준은 플레이 중 변하지 않는 처음 판 높이 base
export const zoneTile = (base: number[][], zones: Zone[], view: ViewSize, minTile: number) => {
  if (zones.length === 0 || isSmallView(view) || view.width === 0 || view.height === 0) return

  const whole = tileFor(zoneBox(base), view, 0)
  const tile = Math.min(...zones.map((zone) => tileFor(zoneBox(base, zone), view, minTile)))
  return whole >= Math.max(WHOLE_TILE, minTile) || whole >= tile ? undefined : tile
}

// 평소 화면의 범위와 칸 폭, 구역 화면 칸 폭이 없으면 판 전체
export const homeBox = (
  base: number[][],
  heights: number[][],
  zones: Zone[],
  index: number,
  view: ViewSize,
  minTile: number,
): { box: Box; tile?: number } => {
  if (zones.length > 0 && (view.width === 0 || view.height === 0))
    return { box: zoneBox(heights, zones[index]) }
  const tile = zoneTile(base, zones, view, minTile)
  return { box: tile ? zoneBox(heights, zones[index]) : zoneBox(heights), tile }
}

// 가이드 칸으로 카메라를 옮기는 초, 멀수록 길게
export const panSeconds = (distance: number) => Math.min(0.8, 0.45 + (distance / TILE.width) * 0.03)
