import type { GameMode } from '../api/client'
import { PALETTE } from './layout'

// Ambiance du labyrinthe. Le défi du jour se joue en quarantaine : néons rouges
// d'urgence qui pulsent, brouillard plus dense, murs balisés, monstres en tenue
// de confinement. Les parties libres gardent l'ambiance habituelle.

export type SceneTheme = 'standard' | 'quarantine'

export function sceneTheme(mode: GameMode): SceneTheme {
  return mode === 'DAILY' ? 'quarantine' : 'standard'
}

export interface ThemeLook {
  /** Couleur des néons au plafond (la flaque au sol en dérive). */
  panel: string
  /** Fond et brouillard. */
  fog: string
  fogDensity: number
  baseboard: string
  ambient: string
}

export const THEME_LOOK: Record<SceneTheme, ThemeLook> = {
  standard: { panel: PALETTE.halo, fog: PALETTE.void, fogDensity: 0.12, baseboard: '#3a2f17', ambient: '#4a4026' },
  quarantine: { panel: '#ff3a24', fog: '#120405', fogDensity: 0.16, baseboard: '#2a1010', ambient: '#4a1a14' },
}

/** Gyrophare d'urgence : chaque néon pulse entre 0,35 et 1, décalé de ses voisins. */
export function emergencyPulse(t: number, index: number): number {
  return 0.35 + 0.65 * Math.max(0, Math.sin(t * 2.4 + index * 0.9)) ** 2
}
