import { type CSSProperties, Fragment, memo } from 'react'

import BoardBar from './BoardBar'
import BoardBox from './BoardBox'
import BoardBrazier from './BoardBrazier'
import BoardCell from './BoardCell'
import BoardClear from './BoardClear'
import BoardCube from './BoardCube'
import BoardHook from './BoardHook'
import BoardIceStone from './BoardIceStone'
import BoardKeg from './BoardKeg'
import BoardLadder from './BoardLadder'
import BoardNight from './BoardNight'
import BoardShadow from './BoardShadow'
import BoardSight from './BoardSight'
import BoardSkull from './BoardSkull'
import BoardSluice from './BoardSluice'
import BoardTram from './BoardTram'
import BoardWater from './BoardWater'
import BoardWhirlpool from './BoardWhirlpool'
import {
  type HookPart,
  type Slot,
  type SlotFrame,
  barVeils,
  hookLit,
  ladderLit,
  litAt,
  same,
  sameSlot,
} from './frame'
import { HOOK_POST, WATER, hookPaint, leanShift, leaningOf } from './view'
import { TILE } from '@/game/iso'
import type { Point } from '@/game/types'

// 가이드로 어둠이 바뀌는 동안 그림자 다리는 칸 어둠 세기만큼 보임, 지금 박자의 진하기가 최소
const bridgeFade = (floor: number | null) =>
  floor === null ? undefined : { opacity: `max(${floor}, var(--veil))` }

// 다시 그리는 칸에만 넘기는 그 순간 판 전체 값
export interface SlotScene extends SlotFrame {
  leanLoop: (element: Element | null) => void
  turning: boolean // 이 수의 어둠 세기가 아직 바뀌는 중
}

// base: 평소 칸 그림, bridge: 그림자 다리만, top: 다리 위로 올라와야 하는 것(다리 위 상자, 큐브)만
// 예고와 어둠 동안 그림자 다리는 땅과 상자보다 위에 그려 옆 물건이 보였다 사라져도 다리 모양이 그대로
export type SlotLayer = 'all' | 'base' | 'bridge' | 'top'

interface BoardSlotProps {
  slot: Slot
  frame: SlotScene
  layer?: SlotLayer
  lifted?: boolean // 위 칸 내용을 top 층에서 그림
  under?: string // 그림자 다리 밑면을 그리지 않을 옆 칸 윗면 경로
  cut?: string // 그림자 다리를 통째로 비울 큐브 모양 경로
  bridgesAbove?: boolean // 그림자 다리를 bridge 층에서 따로 그림
}

const BoardSlot = ({
  slot,
  frame,
  layer = 'all',
  lifted = false,
  under = '',
  cut = '',
  bridgesAbove = false,
}: BoardSlotProps) => {
  const { cell, look, sinkingBox, bridge, shownBridge, bridgeBox, bareSkull, veil } = slot
  const dark = frame.night !== null
  const showBridge = layer === 'all' || layer === 'bridge' || (layer === 'base' && !bridgesAbove)
  const showTop = layer === 'all' || layer === 'top' || (layer === 'base' && !lifted)
  const content = slot.content && showTop ? <SlotContent slot={slot} frame={frame} /> : undefined

  if (layer === 'top' && !cell.bare) return content ?? null
  if (layer === 'bridge' && !cell.bare && !sinkingBox) return null

  return cell.bare ? (
    <g>
      {showBridge && bridge && shownBridge > 0 && (
        <g style={bridgeFade(slot.bridgeFloor)}>
          <BoardShadow
            x={cell.x}
            y={cell.y - bridge.level * TILE.layer}
            axis={bridge.axis}
            parity={bridge.parity}
            shown={shownBridge}
            lit={slot.bridgeLit}
            seen={slot.bridgeSeen}
            under={layer === 'bridge' ? under : ''}
            cut={layer === 'bridge' ? cut : ''}
            id={cell.key}
          />
        </g>
      )}
      {showTop && bridgeBox && (
        <>
          {/* 다리 위 상자도 덮개 대신 색을 직접 어둡게, 덮개는 테두리가 반쯤 덮여 밝게 샘 */}
          <g>
            <BoardBox x={cell.x} y={bridgeBox.top} dim={dark ? bridgeBox.opacity : null} />
          </g>
        </>
      )}
      {content}
      {showTop && bareSkull && (
        <g opacity={look.skull.opacity}>
          <BoardSkull
            x={cell.x}
            y={bareSkull.y}
            pose={look.skull}
            boss={look.skull.boss}
            glow={look.skull.glow}
            hop={look.skull.hop}
            ground={bareSkull.ground}
            night={bareSkull.opacity}
          />
        </g>
      )}
    </g>
  ) : (
    <Fragment>
      {(showBridge || !sinkingBox) && bridge && shownBridge > 0 && (
        <g style={bridgeFade(slot.bridgeFloor)}>
          <BoardShadow
            x={cell.x}
            y={cell.y - bridge.level * TILE.layer}
            axis={bridge.axis}
            parity={bridge.parity}
            shown={shownBridge}
            lit={slot.bridgeLit}
            seen={slot.bridgeSeen}
            under={layer === 'bridge' ? under : ''}
            cut={layer === 'bridge' ? cut : ''}
            id={cell.key}
          />
        </g>
      )}
      {layer === 'bridge' ? null : (
        <BoardCell
          {...look}
          hidden={look.hidden || sinkingBox}
          behindGoal={slot.behindGoal}
          shade={dark ? slot.shade : null}
        >
          {content}
        </BoardCell>
      )}
      {layer !== 'bridge' && veil && dark && (
        <BoardNight x={look.x} y={look.y} {...veil} edged={frame.turning} floor={!slot.shade} />
      )}
    </Fragment>
  )
}

// 막대 어둠, 받침 끝마다 그 자리 빛으로 꼬리에서 머리까지 이어 칠함
const barFade = (
  night: NonNullable<SlotFrame['night']>,
  ends: { from: Point[]; to: Point[] },
  tips: [Point, Point],
  level: number,
  fall: { level: number; p: number } | null,
) => {
  const [near, far] = barVeils(night, ends, level, fall)
  return { from: tips[0], to: tips[1], near, far }
}

const SlotContent = ({ slot, frame }: { slot: Slot; frame: SlotScene }) => {
  const { cell, cellY, look, over, taps, sinkingBox } = slot
  const { scene, night, sinkCovers, boxCover, kegCover, playerCover, leanLoop } = frame
  const dark = frame.night !== null
  const cubeLean = scene.cubeLean
    ? (leanShift(scene.cubeLean.toward, scene.cubeLean.amp) as CSSProperties)
    : undefined
  const rowLean = scene.rowLean
    ? (leanShift(scene.rowLean.toward, scene.rowLean.amp) as CSSProperties)
    : undefined
  const { brazier } = scene
  const burnOf = (to: Point) =>
    brazier.burning && same(brazier.burning.at, to) ? brazier.burning.q : -1
  const draggedDim = (to: Point) =>
    frame.dragCovers.find((cover) => same(cover.to, to))?.opacity ?? null
  const { hook } = scene
  const bars = over.bars.map(({ ends, tips, level, fall, ...bar }) => ({
    bar,
    y: cell.y - level * TILE.layer,
    dim: night ? Math.min(...barVeils(night, ends, Math.round(level), fall)) : null,
    fade: night ? barFade(night, ends, tips, Math.round(level), fall) : null,
  }))
  const drawHook = (parts: HookPart[] = []) =>
    hook &&
    parts.map((piece, i) =>
      piece.kind === 'ladder' ? (
        <BoardLadder
          key={i}
          x={piece.x}
          y={piece.y}
          direction={piece.direction}
          fallen={piece.fallen}
          dim={night && ladderLit(night, piece)}
        />
      ) : (
        <BoardHook
          key={i}
          x={hook.x}
          y={hook.y}
          paints={hookPaint(piece)}
          dim={night && hookLit(night.veilOf, hook, piece)}
          opacity={'opacity' in piece ? piece.opacity : 1}
        />
      ),
    )

  const cube = (
    <>
      <BoardCube scene={scene} drawCube={over.drawCube} lean={cubeLean} leanRef={leanLoop} />
      {dark && !scene.dropping && over.drawCube && playerCover && (
        // 내려앉은 칸에 걸친 큐브처럼 큐브 그림이 잘리면 덮개도 같은 선에서 자름
        // 안 자르면 앞 칸에 가려진 큐브 아랫부분 모양대로 앞 칸 위에 어두운 조각이 보였음(21-1 22수)
        <g clipPath={scene.cubeClip ? 'url(#crack-cube-clip)' : undefined}>
          <g transform={scene.cubeSquash || undefined}>
            <path
              // 점에 맞춰 자르면 움직이는 동안 큐브 테두리가 새었다 말았다 번쩍임
              d={playerCover.d}
              style={{
                fill: 'var(--color-night)',
                fillOpacity: `calc(var(--veil) * ${playerCover.opacity})`,
              }}
            />
          </g>
        </g>
      )}
    </>
  )

  return (
    <>
      {scene.cube.under && cube}
      {sinkingBox && (
        // 떨어지는 상자도 다리 위에 있던 때처럼 덮개 대신 색을 직접 어둡게, 바뀌는 순간 모양이 이어짐
        <g>
          <BoardBox
            x={cell.x}
            y={cellY - TILE.layer + (night?.sink ?? 0) * TILE.layer}
            dim={
              dark ? (sinkCovers.find((cover) => same(cover.to, cell.p))?.opacity ?? null) : null
            }
          />
        </g>
      )}
      {hook && look.hook.out && (
        <BoardHook
          x={hook.x}
          y={hook.y}
          paints={HOOK_POST}
          dim={night && litAt(night.veilOf, hook.at, hook.level)}
        />
      )}
      {drawHook(over.hook?.under)}
      {over.barClip && (
        <clipPath id={`crack-bar-clip-${cell.p.x}-${cell.p.y}`}>
          <polygon points={over.barClip} />
        </clipPath>
      )}
      <g clipPath={over.barClip ? `url(#crack-bar-clip-${cell.p.x}-${cell.p.y})` : undefined}>
        {bars.map(({ bar, y, dim, fade }, i) => (
          <g key={i}>
            <BoardBar {...bar} dim={dim} fade={fade}>
              {cell.bare && look.eye.floor && (
                <BoardSight x={cell.x} y={y} dim={dim} {...look.eye} />
              )}
            </BoardBar>
          </g>
        ))}
      </g>
      {over.tram && (
        // 어둠에서 발판은 상자처럼 한 색, 지나는 칸 막은 발판 모양만큼 비움(tramCover)
        <g opacity={over.tram.opacity}>
          <BoardTram
            x={over.tram.x}
            y={over.tram.y}
            depth={over.tram.depth}
            dx={over.tram.dx}
            dy={over.tram.dy}
            dim={
              dark
                ? (frame.tramCovers.find((cover) => same(cover.to, cell.p))?.opacity ?? null)
                : null
            }
          />
        </g>
      )}
      {over.drawBoxes.map((box) => (
        <g
          key={`${box.to.x}-${box.to.y}`}
          clipPath={box.clip ? `url(#crack-box-clip-${box.to.x}-${box.to.y})` : undefined}
        >
          {box.clip && (
            <clipPath id={`crack-box-clip-${box.to.x}-${box.to.y}`}>
              <polygon points={box.clip} />
            </clipPath>
          )}
          {scene.box && same(box.to, scene.box.to) && scene.boxShown !== null ? (
            <g
              ref={scene.rowLean ? leanLoop : undefined}
              className={scene.rowLean ? 'whirl-lean' : undefined}
              style={rowLean}
            >
              <BoardWater part="box" x={box.x} y={box.y} shown={scene.boxShown} />
            </g>
          ) : brazier.boss ? (
            <BoardBrazier
              part="box"
              x={box.x}
              y={box.y}
              hint={burnOf(box.to) >= 0 ? 1 : 0}
              burn={burnOf(box.to)}
            />
          ) : dark && boxCover && same(box.to, boxCover.to) ? (
            // 어둠에 밀리는 상자는 덮개 대신 색을 직접 어둡게, 덮개는 상자와 어긋나 윗면이 찌그러져 보임
            <g>
              <BoardBox x={box.x} y={box.y} dim={boxCover.opacity} />
            </g>
          ) : (
            <BoardBox x={box.x} y={box.y} dim={draggedDim(box.to)} />
          )}
          {dark && boxCover && same(box.to, boxCover.to) && brazier.boss && (
            <path
              // 점에 맞춰 자르면 움직이는 동안 상자 테두리가 새었다 말았다 번쩍임
              d={boxCover.d}
              style={{
                fill: 'var(--color-night)',
                fillOpacity: `calc(var(--veil) * ${boxCover.opacity})`,
              }}
            />
          )}
        </g>
      ))}
      {over.kegs.map((keg) => (
        <g
          key={`${keg.to.x}-${keg.to.y}`}
          clipPath={keg.clip ? `url(#crack-keg-clip-${keg.to.x}-${keg.to.y})` : undefined}
        >
          {keg.clip && (
            <clipPath id={`crack-keg-clip-${keg.to.x}-${keg.to.y}`}>
              <polygon points={keg.clip} />
            </clipPath>
          )}
          {/* 어둠에 밀리는 화약통은 상자처럼 지금 자리 빛으로 제 색을 직접 어둡게, 어둠 세기는 판 전체 값(Board) */}
          <g>
            <BoardKeg
              part="keg"
              x={keg.x}
              y={keg.y}
              swell={keg.look.swell}
              heat={keg.look.heat}
              cords={keg.look.cords}
              ember={keg.look.ember}
              ashTo={keg.look.ashTo}
              ash={keg.look.ash}
              trailU={keg.look.trail.u}
              trailV={keg.look.trail.v}
              night={
                dark && kegCover && same(keg.to, kegCover.to)
                  ? kegCover.opacity
                  : draggedDim(keg.to)
              }
            />
          </g>
        </g>
      ))}
      {over.skulls.map((skull) => (
        <g
          key={`${skull.to.x}-${skull.to.y}`}
          clipPath={skull.clip ? `url(#crack-skull-clip-${skull.to.x}-${skull.to.y})` : undefined}
        >
          {skull.clip && (
            <clipPath id={`crack-skull-clip-${skull.to.x}-${skull.to.y}`}>
              <polygon points={skull.clip} />
            </clipPath>
          )}
          <BoardSkull
            x={skull.x}
            y={skull.y}
            pose={skull.look}
            boss={skull.boss}
            glow={skull.look.glow}
            hop={skull.look.hop}
            ground={skull.ground}
            night={
              dark
                ? (frame.skullCovers.find((cover) => same(cover.to, skull.to))?.opacity ??
                  draggedDim(skull.to))
                : null
            }
          />
        </g>
      ))}
      {over.whirlBoxes.map((boat) => (
        <BoardWhirlpool key={`${boat.to.x}-${boat.to.y}`} part="boat" {...boat} />
      ))}
      {over.thawBoxes.map((thaw) => (
        <BoardWater
          key={`${thaw.to.x}-${thaw.to.y}`}
          part="box"
          x={cell.x}
          y={thaw.y}
          shown={thaw.shown}
        />
      ))}
      {over.stones.map((stone) => (
        <g
          key={`${stone.to.x}-${stone.to.y}`}
          clipPath={stone.clip ? `url(#crack-stone-clip-${stone.to.x}-${stone.to.y})` : undefined}
        >
          {stone.clip && (
            <clipPath id={`crack-stone-clip-${stone.to.x}-${stone.to.y}`}>
              <polygon points={stone.clip} />
            </clipPath>
          )}
          <BoardIceStone part="stone" {...stone} tier={look.tier} />
        </g>
      ))}
      {over.boxDrop && (
        <g opacity={over.boxDrop.opacity}>
          {over.waterDepth > 0 ? (
            <BoardWater
              part="box"
              x={cell.x}
              y={cellY - (over.waterDepth + over.boxDrop.lift) * TILE.layer}
              shown={Math.min(TILE.layer, WATER.lip + over.boxDrop.lift * TILE.layer)}
            />
          ) : (
            <>
              <BoardBrazier
                part="box"
                x={cell.x}
                y={cellY - TILE.layer - over.boxDrop.lift * TILE.layer - look.brazier.lift}
                hint={0}
                burn={-1}
              />
            </>
          )}
        </g>
      )}
      {!scene.cube.under && cube}
      {drawHook(over.hook?.over)}
      {leaningOf(slot.ladderOver).map(({ direction, opacity }) => (
        <g key={`ladder-${direction}`} opacity={opacity}>
          <BoardLadder x={look.x} y={look.y} direction={direction} dim={slot.ladderDim} />
        </g>
      ))}
      {taps.map((tap) => (
        <BoardSluice
          key={`${tap.device.x}-${tap.device.y}`}
          part="tap"
          x={tap.look.x}
          y={tap.look.y}
          open={tap.look.sluice.open}
          turn={tap.look.sluice.turn}
        />
      ))}
      {over.goalEffect && (
        <BoardClear x={cell.x} y={cell.y}>
          {scene.cubeHeat.length > 0 && (
            <BoardBrazier
              part="cubeGlow"
              x={scene.cubeScreen.x}
              y={scene.cubeScreen.y - TILE.layer}
              bands={scene.cubeHeat}
              strength={brazier.glow.strength}
              dip={brazier.glow.dip}
              spark={brazier.glow.spark}
              last={brazier.glow.last}
            />
          )}
        </BoardClear>
      )}
    </>
  )
}

// 칸 그림만 그리는 칸은 그릴 값이 같으면 다시 안 그림, 판 값(scene)을 쓰는 칸 위 물건은 늘 다시 그림
const sameSlotView = (a: BoardSlotProps, b: BoardSlotProps) =>
  a.layer === b.layer &&
  a.lifted === b.lifted &&
  a.under === b.under &&
  a.cut === b.cut &&
  a.bridgesAbove === b.bridgesAbove &&
  (a.frame.night === null) === (b.frame.night === null) &&
  a.frame.turning === b.frame.turning &&
  sameSlot(a.slot, b.slot)

export default memo(BoardSlot, sameSlotView)
