import { useEffect, useRef, useState, type RefObject } from 'react'
import { toEntityState } from '../game/render'
import type { GameSnapshot } from '../game/types'
import { WALL, tileIndex, type Maze, type Tile } from '../maze/generate'

// Outil de test (dev seulement) : plan du labyrinthe vu de dessus, monstres en
// points rouges (gris une fois franchis), joueur en flèche jaune. Un clic ou
// [TAB] l'agrandit au centre de l'écran.

/** Petit plan : 180 px, moins sur un écran étroit pour ne pas couvrir le HUD. */
const SMALL = () => Math.min(180, window.innerWidth * 0.3)
const LARGE = () => Math.min(window.innerWidth, window.innerHeight) * 0.8

interface TestMapProps {
  maze: Maze
  snapshot: GameSnapshot
  tile: Tile | null
  /** Orientation du joueur (rad), lue à chaque image. */
  yaw: RefObject<number>
}

export function TestMap({ maze, snapshot, tile, yaw }: TestMapProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [big, setBig] = useState(false)
  const size = big ? LARGE() : SMALL()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Tab') return
      e.preventDefault()
      setBig((b) => !b)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    const el = canvas.current
    const ctx = el?.getContext('2d')
    if (!el || !ctx) return
    const ratio = window.devicePixelRatio || 1
    el.width = size * ratio
    el.height = size * ratio
    const cell = size / Math.max(maze.width, maze.height)
    let frame = 0

    const draw = () => {
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      ctx.fillStyle = 'rgba(10,10,12,0.85)'
      ctx.fillRect(0, 0, size, size)
      for (let y = 0; y < maze.height; y++) {
        for (let x = 0; x < maze.width; x++) {
          if (maze.tiles[tileIndex(maze, x, y)] === WALL) continue
          ctx.fillStyle = 'rgba(232,228,216,0.22)'
          ctx.fillRect(x * cell, y * cell, cell + 0.5, cell + 0.5)
        }
      }
      for (const entity of maze.entities) {
        const resolved = toEntityState(snapshot, entity.id).resolved
        ctx.fillStyle = resolved ? 'rgba(160,160,160,0.6)' : '#ff2d2d'
        ctx.beginPath()
        ctx.arc((entity.x + 0.5) * cell, (entity.y + 0.5) * cell, Math.max(2.5, cell * 0.32), 0, Math.PI * 2)
        ctx.fill()
      }
      if (tile) {
        // Même repère que la caméra : on avance vers (-sin yaw, -cos yaw).
        const a = yaw.current ?? 0
        const cx = (tile.x + 0.5) * cell
        const cy = (tile.y + 0.5) * cell
        const r = Math.max(4, cell * 0.45)
        const fx = -Math.sin(a)
        const fy = -Math.cos(a)
        ctx.fillStyle = '#ffd84a'
        ctx.beginPath()
        ctx.moveTo(cx + fx * r, cy + fy * r)
        ctx.lineTo(cx - fx * r * 0.6 - fy * r * 0.6, cy - fy * r * 0.6 + fx * r * 0.6)
        ctx.lineTo(cx - fx * r * 0.6 + fy * r * 0.6, cy - fy * r * 0.6 - fx * r * 0.6)
        ctx.closePath()
        ctx.fill()
      }
      frame = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [maze, snapshot, tile, yaw, size])

  return (
    <button
      type="button"
      className={`test-map cursor-on${big ? ' test-map--big' : ''}`}
      onClick={() => setBig((b) => !b)}
      aria-label={big ? 'Réduire le plan de test' : 'Agrandir le plan de test'}
    >
      <canvas ref={canvas} style={{ width: size, height: size }} />
      <span className="test-map__label">{big ? 'PLAN DE TEST · [TAB] RÉDUIRE' : 'PLAN · [TAB]'}</span>
    </button>
  )
}
