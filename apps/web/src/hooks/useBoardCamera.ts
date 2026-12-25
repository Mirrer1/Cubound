import { animate, useMotionValue, useReducedMotion } from 'motion/react'
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

import { lerp } from '@/components/board/frame'
import {
  type Box,
  type Cam,
  type ViewBox,
  type ViewSize,
  ZOOM_GAIN,
  camOf,
  cameraHeights,
  coversBox,
  hasMiddleStep,
  homeBox,
  lerpCam,
  middleTileFor,
  minTileFor,
  panSeconds,
  viewBoxFor,
  viewBoxOfCam,
  zoneBox,
} from '@/components/board/view'
import { zoneIndexAt } from '@/game/camera'
import { TILE, toScreen } from '@/game/iso'
import type { GameState, Point } from '@/game/types'

const ZONE_SECONDS = 0.6
// 순간이동처럼 비출 자리가 멀리 건너뛸 때만 쓰는 옮겨 가기, 튕김 없음
const LOOK_SPRING = { type: 'spring', duration: 0.45, bounce: 0 } as const
const LEAP = TILE.width * 1.5 // 큐브에 붙여 따라가지 않고 옮겨 가는 거리
const CAUGHT = 2 // 옮겨 가다 다시 붙는 남은 거리
const REDUCED_OVERVIEW_SECONDS = 0.2
const RESIZE_SECONDS = 0.3
const ZOOM_TILE = 61 // 폰 세로에서 확대해 보이는 칸 폭 px

interface ZoneMove {
  from: ViewBox // 구역이 바뀔 때 보이던 화면
  to: Box
  p: number
  overview: boolean // to에 맞춘 보기, 보간 도중 단계를 또 바꿔도 다음 보간 전까지 이 값
  zoom: number // to에 맞춘 칸 폭 하한
}

// focus가 있으면 큐브 대신 비추는 그 칸의 구역, picked면 판 전체, cube는 구르는 중인 큐브 자리
// middle이면 폰 세로 중간 보기 칸 폭으로 큐브를 따라감
export const useBoardCamera = (
  game: GameState,
  focus?: Point,
  picked = false,
  cube?: Point & { level: number },
  middle = false,
) => {
  const zones = game.stage.zones ?? []
  const [zoneIndex, setZoneIndex] = useState(0)
  const nextIndex = zones.length > 0 ? zoneIndexAt(zones, focus ?? game.player, zoneIndex) : 0
  if (nextIndex !== zoneIndex) setZoneIndex(nextIndex)

  // 판 높이가 바뀌는 수에만 다시 재는 판 범위, 한 수 연출 동안 같은 값
  const heights = useMemo(
    () =>
      cameraHeights(
        game.stage.heights,
        game.heights,
        game.stage.entities.flatMap((e) => (e.type === 'vine' ? e.cells : [])),
      ),
    [game.stage, game.heights],
  )
  const [view, setView] = useState<ViewSize>({ width: 0, height: 0 })
  const whole = useMemo(() => zoneBox(heights), [heights])
  const wholeWidth = view.width > 0 ? viewBoxFor(whole, view, undefined, 0)[2] : 0
  const wholeTile = wholeWidth > 0 ? (TILE.width * view.width) / wholeWidth : ZOOM_TILE
  const middleTile = middleTileFor(ZOOM_TILE, wholeTile)
  // 중간 보기가 확대와 전체 사이에 따로 있는 경우, 폰 세로에서 한 단계마다 칸이 1.3배 넘게 커지는 판
  // 재기 전은 있음 취급, 없음으로 알리면 저장된 중간 보기 판이 확대로 시작해 물러나는 문제
  const hasMiddle =
    view.width === 0 ||
    (minTileFor(view, middleTile) !== minTileFor(view, ZOOM_TILE) &&
      hasMiddleStep(ZOOM_TILE, wholeTile))
  const zoomTile = middle && hasMiddle ? middleTile : ZOOM_TILE
  const minTile = minTileFor(view, zoomTile)
  const { box: home, tile } = useMemo(
    () => homeBox(game.stage.heights, heights, game.stage.zones ?? [], nextIndex, view, minTile),
    [game.stage, heights, nextIndex, view, minTile],
  )
  // 확대해도 칸이 1.3배 안 되게 커지는 화면은 늘 전체 보기, 중간 보기에서도 확대 보기 칸 폭 기준
  // 중간 칸 폭으로 재면 중간 보기와 확대 보기를 프레임마다 오가며 버튼이 깜빡이는 문제
  const zoomFloor = minTileFor(view, ZOOM_TILE)
  const zoomHome =
    zoomFloor === minTile
      ? { box: home, tile }
      : homeBox(game.stage.heights, heights, zones, nextIndex, view, zoomFloor)
  const flat =
    view.width > 0 &&
    viewBoxFor(whole, view, undefined, 0)[2] /
      viewBoxFor(zoomHome.box, view, undefined, zoomFloor, zoomHome.tile)[2] <
      ZOOM_GAIN
  const overview = picked || flat
  const target = overview ? whole : home
  const targetKey = `${target.minX} ${target.minY} ${target.maxX} ${target.maxY} ${overview} ${zoomTile}`
  const [box, setBox] = useState<Box>(target)
  const [boxOverview, setBoxOverview] = useState(overview) // box에 맞춘 보기, 전환 보간 시작 전 화면 기준
  const [boxZoom, setBoxZoom] = useState(zoomTile) // box에 맞춘 칸 폭 하한, 보간 전 한 프레임 튐 방지
  const [zoneMove, setZoneMove] = useState<ZoneMove | null>(null)
  const shown = useRef<ViewBox | null>(null)
  const shownMeasured = useRef(false) // shown이 화면 크기를 잰 뒤의 화면인 경우
  const shownOverview = useRef(overview)
  const boxKey = useRef<string | null>(targetKey) // box에 담긴 목표, 같은 목표로 다시 불린 effect의 보간 생략
  const leaping = useRef(false)
  // 큐브 대신 가이드 칸을 비추는 때, 열고 닫을 때는 가까워도 옮겨 가기
  const guiding = cube === undefined
  const wasGuiding = useRef(guiding)
  const reduced = useReducedMotion()

  const cell = focus ?? game.player
  const rawLook = cube ? toScreen(cube, cube.level) : toScreen(cell, heights[cell.y][cell.x])
  // 판 가장자리에 묶인 뒤의 비출 자리, 묶기 전 자리로 옮겨 가면 경계에서 툭 멈추는 탓
  // 보기 단계를 바꾼 직후에는 보간이 시작될 때까지 앞 단계 기준, 먼저 옮기면 한 프레임 튐
  const lookFloor = minTileFor(view, zoneMove ? zoneMove.zoom : boxZoom)
  const lookHome =
    lookFloor === minTile
      ? { box: home, tile }
      : homeBox(game.stage.heights, heights, zones, nextIndex, view, lookFloor)
  const [vx, vy, vw, vh] = viewBoxFor(lookHome.box, view, rawLook, lookFloor, lookHome.tile)
  const lookAt = view.width > 0 ? { x: vx + vw / 2, y: vy + vh / 2 } : rawLook
  const lookKey = `${lookAt.x} ${lookAt.y}`
  const [look, setLook] = useState<Point>(lookAt)
  const lookX = useMotionValue(lookAt.x)
  const lookY = useMotionValue(lookAt.y)

  const ref = useRef<SVGSVGElement>(null)

  // 구역이 바뀌면 보이던 화면에서 새 구역 화면으로 곧게 옮기는 보간
  // 구역 범위 보간은 큐브 따라가기에서 가운데 놓기로 바뀌는 순간 화면이 튀는 탓에 제외
  useEffect(() => {
    const from = shown.current
    if (!from || boxKey.current === targetKey) return
    // 처음 잰 크기로 정해진 목표는 렌더 중에 바로 맞춘 범위
    if (!shownMeasured.current) {
      boxKey.current = targetKey
      return
    }
    const [minX, minY, maxX, maxY, toggled, zoom] = targetKey.split(' ')
    const to = { minX: +minX, minY: +minY, maxX: +maxX, maxY: +maxY }
    const toggle = String(shownOverview.current) !== toggled
    shownOverview.current = toggled === 'true'
    boxKey.current = null
    const controls = animate(0, 1, {
      duration: toggle && reduced ? REDUCED_OVERVIEW_SECONDS : ZONE_SECONDS,
      ease: 'easeInOut',
      onUpdate: (p) => setZoneMove({ from, to, p, overview: toggled === 'true', zoom: +zoom }),
      onComplete: () => {
        boxKey.current = targetKey
        setBox(to)
        setBoxOverview(toggled === 'true')
        setBoxZoom(+zoom)
        setZoneMove(null)
      },
    })
    return () => controls.stop()
  }, [targetKey, reduced])

  // 구르는 큐브에 붙여 같이 움직이는 비출 자리, 멀리 건너뛸 때는 따라잡을 때까지 옮겨 가기
  useEffect(() => {
    const [x, y] = lookKey.split(' ').map(Number)
    const far = Math.hypot(x - lookX.get(), y - lookY.get())
    const toggled = wasGuiding.current !== guiding
    wasGuiding.current = guiding
    if (far > LEAP || (toggled && far >= CAUGHT)) leaping.current = true
    else if (far < CAUGHT) leaping.current = false
    // 가이드 카드가 카메라가 멈출 때까지 기다리는 표시
    const svg = ref.current
    svg?.toggleAttribute('data-panning', leaping.current)
    if (!leaping.current) {
      lookX.jump(x)
      lookY.jump(y)
      return
    }
    const move =
      guiding || toggled
        ? ({ type: 'tween', duration: panSeconds(far), ease: 'easeInOut' } as const)
        : LOOK_SPRING
    const onComplete = () => {
      leaping.current = false
      svg?.removeAttribute('data-panning')
    }
    const wide = Math.abs(x - lookX.get()) >= Math.abs(y - lookY.get())
    const controls = [
      animate(lookX, x, wide ? { ...move, onComplete } : move),
      animate(lookY, y, wide ? move : { ...move, onComplete }),
    ]
    return () => controls.forEach((c) => c.stop())
  }, [lookKey, lookX, lookY, guiding])

  useEffect(() => {
    const update = () => setLook({ x: lookX.get(), y: lookY.get() })
    const stops = [lookX.on('change', update), lookY.on('change', update)]
    return () => stops.forEach((stop) => stop())
  }, [lookX, lookY])

  // 재고 난 뒤 화면 크기가 바뀌면 보이던 화면에서 옮겨 가는 보간, 폰 주소창이 접히고 펴지는 경우
  const [fitted, setFitted] = useState<ViewSize>(view) // 화면이 맞춰진 크기
  if (fitted.width === 0 && view.width > 0) {
    setFitted(view)
    setBox(target)
    setBoxOverview(overview)
    setBoxZoom(zoomTile)
  }
  const resizing = fitted.width > 0 && view !== fitted
  const [resize, setResize] = useState<{ from: Cam; view: ViewSize; p: number } | null>(null)

  // 첫 화면을 그리기 전에 재는 크기, 재기 전 화면이 한 번 비쳤다 확대되는 것 방지
  useLayoutEffect(() => {
    const svg = ref.current
    if (!svg) return

    const measure = ({ width, height }: { width: number; height: number }) =>
      setView((previous) =>
        previous.width === width && previous.height === height ? previous : { width, height },
      )
    measure(svg.getBoundingClientRect())
    // 바뀐 크기를 그리기 전에 반영, 늦으면 옛 viewBox가 새 크기로 늘어난 한 프레임
    const observer = new ResizeObserver(([entry]) => flushSync(() => measure(entry.contentRect)))
    observer.observe(svg)
    return () => observer.disconnect()
  }, [])

  const at = (size: ViewSize) => {
    if (zoneMove ? zoneMove.overview : boxOverview)
      return viewBoxFor(zoneMove?.to ?? box, size, look, 0)
    const zoom = zoneMove ? zoneMove.zoom : boxZoom
    const floor = minTileFor(size, zoom)
    const fixed =
      size === view && zoom === zoomTile
        ? tile
        : homeBox(game.stage.heights, heights, zones, nextIndex, size, floor).tile
    return viewBoxFor(zoneMove?.to ?? box, size, look, floor, fixed)
  }
  const settled = at(view)
  const moved = zoneMove
    ? (zoneMove.from.map((v, i) => lerp(v, settled[i], zoneMove.p)) as ViewBox)
    : settled
  // 크기가 바뀌기 직전에 보이던 가운데와 배율, 앞 보간 도중이면 그 순간 값
  const shownCam = resize
    ? lerpCam(resize.from, camOf(at(resize.view), resize.view), resize.p)
    : camOf(at(fitted), fitted)
  const viewBox =
    resize && resize.view === view
      ? viewBoxOfCam(lerpCam(resize.from, camOf(moved, view), resize.p), view)
      : resizing
        ? viewBoxOfCam(shownCam, view)
        : moved

  const shownFrom = useEffectEvent(() => shownCam)
  useEffect(() => {
    if (!resizing) return
    const from = shownFrom()
    const controls = animate(0, 1, {
      duration: RESIZE_SECONDS,
      ease: 'easeInOut',
      onUpdate: (p) => setResize({ from, view, p }),
      onComplete: () => {
        setFitted(view)
        setResize(null)
      },
    })
    return () => controls.stop()
  }, [resizing, view])

  useEffect(() => {
    shown.current = viewBox
    shownMeasured.current = view.width > 0
  })

  // 보기마다 판 전체가 이미 들어오는지, showsAll은 확대 보기 기준
  const coversAt = (zoom: number) => {
    const floor = minTileFor(view, zoom)
    const shown =
      floor === minTile
        ? { box: home, tile }
        : homeBox(game.stage.heights, heights, zones, nextIndex, view, floor)
    return view.width > 0 && coversBox(viewBoxFor(shown.box, view, look, floor, shown.tile), whole)
  }
  const showsAll = coversAt(ZOOM_TILE) || flat

  return { ref, viewBox: viewBox.join(' '), showsAll, hasMiddle }
}
