import { describe, expect, it } from 'vitest'
import { ARCHETYPES, entityLook } from './entities/archetypes'
import { emergencyPulse, sceneTheme } from './theme'

describe('ambiance du défi du jour', () => {
  it('quarantaine pour le défi, ambiance habituelle sinon', () => {
    expect(sceneTheme('DAILY')).toBe('quarantine')
    expect(sceneTheme('FREE')).toBe('standard')
  })

  it('le gyrophare reste entre 0,35 et 1', () => {
    for (let t = 0; t < 10; t += 0.07) {
      const k = emergencyPulse(t, 3)
      expect(k).toBeGreaterThanOrEqual(0.35)
      expect(k).toBeLessThanOrEqual(1)
    }
  })
})

describe('monstres en quarantaine', () => {
  const seed = 123456789

  it('défi du jour : uniquement des Confinés, en trois tenues', () => {
    const looks = Array.from({ length: 10 }, (_, id) => entityLook(seed, id, true))
    expect(new Set(looks.map((l) => l.archetype))).toEqual(new Set(['hazmat']))
    expect(new Set(looks.map((l) => l.palette.body)).size).toBeGreaterThan(1)
  })

  it('même graine, mêmes Confinés pour tous', () => {
    expect(entityLook(seed, 4, true)).toEqual(entityLook(seed, 4, true))
  })

  it("parties libres : jamais de Confiné, les six monstres habituels", () => {
    const looks = Array.from({ length: 10 }, (_, id) => entityLook(seed, id))
    expect(looks.some((l) => l.archetype === 'hazmat')).toBe(false)
    expect(new Set(looks.map((l) => l.archetype)).size).toBe(ARCHETYPES.length)
  })
})
