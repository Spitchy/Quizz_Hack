import { createRandom, hashSeed, pick } from '../../maze/random'

// Six monstres réellement différents (silhouette, matières, couleurs, gestuelle,
// colère, démarche, attaque). Les dix entités d'une partie se les partagent,
// jamais deux fois le même à la suite. Pur : testable sans Three.js.

export type Archetype = 'tall' | 'mannequin' | 'crawler' | 'child' | 'crt' | 'cluster' | 'hazmat'

/** Les monstres des parties libres. Le Confiné n'apparaît qu'au défi du jour. */
export const ARCHETYPES: readonly Archetype[] = ['tall', 'mannequin', 'crawler', 'child', 'crt', 'cluster']

export const ARCHETYPE_NAMES: Record<Archetype, string> = {
  tall: 'Le Long',
  mannequin: 'Le Mannequin',
  crawler: 'La Rampante',
  child: "L'Enfant",
  crt: "L'Employé",
  cluster: "L'Amas",
  hazmat: 'Le Confiné',
}

export interface Palette {
  /** Matière principale (peau, plastique, ciré, costume…). */
  body: string
  /** Matière secondaire (articulations, bottes, écran, chair interne…). */
  secondary: string
  /** Yeux / lueur au repos (jamais le rouge, réservé à la colère). */
  glow: string
}

const PALETTES: Record<Archetype, readonly Palette[]> = {
  tall: [
    { body: '#06070b', secondary: '#141018', glow: '#e8e4d8' },
    { body: '#0b0507', secondary: '#1d0d10', glow: '#f0e6c8' },
  ],
  mannequin: [
    { body: '#cdb8a2', secondary: '#9c8774', glow: '#2a2622' },
    { body: '#c9c4bd', secondary: '#8f8a84', glow: '#24242a' },
    { body: '#c99d97', secondary: '#9a6f69', glow: '#2b1d1b' },
  ],
  crawler: [
    { body: '#4c5a46', secondary: '#2b3326', glow: '#d6e36a' },
    { body: '#7d776b', secondary: '#4a463e', glow: '#e8d9a0' },
    { body: '#5a4a5e', secondary: '#33283a', glow: '#c9c2f0' },
  ],
  child: [
    { body: '#b8972e', secondary: '#2a2620', glow: '#f2efe4' },
    { body: '#2f5f63', secondary: '#1b2224', glow: '#f2efe4' },
    { body: '#6e2e5a', secondary: '#1f1a1f', glow: '#f2efe4' },
  ],
  crt: [
    { body: '#3a3d42', secondary: '#9bdc8a', glow: '#9bdc8a' },
    { body: '#4a3b2c', secondary: '#e3b55a', glow: '#e3b55a' },
    { body: '#22293a', secondary: '#8fc7e8', glow: '#8fc7e8' },
  ],
  cluster: [
    { body: '#4a1520', secondary: '#7a3340', glow: '#f2e8d0' },
    { body: '#3a1d3a', secondary: '#6b3a6b', glow: '#e8f0d0' },
    { body: '#5c4a22', secondary: '#8a7238', glow: '#f2f2e0' },
  ],
  // Combinaisons jaune, orange et blanche ; caoutchouc sombre ; yeux pâles derrière la visière.
  hazmat: [
    { body: '#d1b62c', secondary: '#1f211d', glow: '#eaf2d6' },
    { body: '#c9692a', secondary: '#23201c', glow: '#f2ead0' },
    { body: '#cfd2cb', secondary: '#273434', glow: '#cfe6f2' },
  ],
}

/**
 * Distance au mur du fond (m) : ce que chaque monstre occupe derrière lui, gestes
 * de colère compris (cambré, cabré, gonflé). Sans elle, il entre dans le mur.
 */
export const WALL_CLEARANCE: Record<Archetype, number> = {
  tall: 0.55,
  mannequin: 0.75,
  crawler: 1.05,
  child: 0.55,
  crt: 0.7,
  cluster: 0.8,
  hazmat: 0.8,
}

/** Hauteur du centre du panneau tenu par chaque monstre (m). */
export const SIGN_HEIGHT: Record<Archetype, number> = {
  tall: 1.42,
  mannequin: 1.36,
  crawler: 1.5,
  child: 1.72,
  crt: 1.38,
  cluster: 1.48,
  hazmat: 1.38,
}

export interface EntityLook {
  archetype: Archetype
  palette: Palette
  /** Décalage de phase : les entités ne bougent pas à l'unisson. */
  phase: number
  /** Petite variation de taille (0,94–1,06). */
  scale: number
  /** Suit le joueur du regard quand il passe. */
  watches: boolean
}

export function entityLook(seed: number, id: number, quarantine = false): EntityLook {
  const random = createRandom(hashSeed(`${seed}:${id}`))
  // Parties libres : rotation des archétypes avec un décalage propre à la partie,
  // tous représentés sur dix entités, jamais deux identiques de suite.
  // Défi du jour (quarantaine) : uniquement des Confinés, la même équipe pour tous.
  const offset = hashSeed(String(seed)) % ARCHETYPES.length
  const archetype: Archetype = quarantine ? 'hazmat' : ARCHETYPES[(id + offset) % ARCHETYPES.length]
  return {
    archetype,
    palette: pick(random, PALETTES[archetype]),
    phase: random() * Math.PI * 2,
    // Le Long touche déjà le plafond (2,70 m) : il ne grandit jamais au-delà de sa taille.
    scale: archetype === 'tall' ? 0.94 + random() * 0.06 : 0.94 + random() * 0.12,
    watches: random() < 0.6,
  }
}
