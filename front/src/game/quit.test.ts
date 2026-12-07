import { describe, expect, it } from 'vitest'
import { createMockApi } from '../api/mock'
import { readTestMap } from '../app/config'
import { createGameController } from './controller'
import { initialSnapshot } from './reducer'

// Retour au menu : la partie est abandonnée, et une nouvelle peut commencer tout de suite.

describe('quit', () => {
  it('remet le jeu à zéro, puis une nouvelle partie démarre', async () => {
    const game = createGameController(createMockApi())
    await game.start('tok', 'DAILY')
    expect(game.getSnapshot().phase).toBe('exploring')

    game.quit()
    expect(game.getSnapshot()).toBe(initialSnapshot)

    await game.start('tok')
    expect(game.getSnapshot()).toMatchObject({ phase: 'exploring', mode: 'FREE' })
  })

  it('ignore la réponse du serveur arrivée après avoir quitté', async () => {
    const game = createGameController(createMockApi({ latencyMs: 20 }))
    const starting = game.start('tok')
    game.quit()
    await starting
    expect(game.getSnapshot()).toBe(initialSnapshot)
  })
})

describe('readTestMap', () => {
  it('seulement en dev, via VITE_TEST_MAP=true ou ?map', () => {
    expect(readTestMap(true, 'true', '')).toBe(true)
    expect(readTestMap(true, undefined, '?map')).toBe(true)
    expect(readTestMap(true, 'false', '')).toBe(false)
    expect(readTestMap(false, 'true', '?map')).toBe(false)
  })
})
