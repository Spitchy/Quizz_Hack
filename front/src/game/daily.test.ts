import { describe, expect, it, vi } from 'vitest'
import type { GameApi, StartGameResponse } from '../api/client'
import { responseExample } from '../test/contract'
import { createGameController } from './controller'
import { initialSnapshot, reduce } from './reducer'

// Défi du jour côté jeu : le mode part au serveur seulement pour le défi, et
// les champs facultatifs du contrat retombent sur une partie libre.

const startExample = () => responseExample<StartGameResponse>('/api/game/start', 'post', 201)

function fakeApi(startGame: GameApi['startGame']): GameApi {
  const fail = () => Promise.reject(new Error('non prévu par le test'))
  return {
    getHealth: fail,
    startGame,
    getCurrentQuestion: fail,
    submitAnswer: fail,
    getGameStatus: fail,
    getDailyChallenge: fail,
    getDailyLeaderboard: fail,
  }
}

describe('reducer : champs du défi', () => {
  it('back sans défi : partie libre, labyrinthe tiré du sessionId', () => {
    const starting = reduce(initialSnapshot, { type: 'START' })
    const state = reduce(starting, { type: 'STARTED', response: startExample() })
    expect(state).toMatchObject({ mode: 'FREE', ranked: false, challengeDate: null, mazeSeed: null })
  })

  it('défi : recopie le mode, la tentative classée et la graine', () => {
    const starting = reduce(initialSnapshot, { type: 'START' })
    const response = {
      ...startExample(),
      mode: 'DAILY',
      ranked: true,
      challengeDate: '2026-12-07',
      mazeSeed: 'guess-or-die-2026-12-07',
    } as const
    const state = reduce(starting, { type: 'STARTED', response })
    expect(state).toMatchObject({ mode: 'DAILY', ranked: true, challengeDate: '2026-12-07', mazeSeed: 'guess-or-die-2026-12-07' })
  })
})

describe('controller : start', () => {
  it("partie libre : n'envoie pas de mode (un back pas encore migré l'accepte)", async () => {
    const startGame = vi.fn<GameApi['startGame']>().mockResolvedValue(startExample())
    await createGameController(fakeApi(startGame)).start('tok')
    expect(startGame).toHaveBeenCalledWith({ fsq_token: 'tok' })
  })

  it('défi du jour : envoie mode DAILY', async () => {
    const startGame = vi.fn<GameApi['startGame']>().mockResolvedValue(startExample())
    await createGameController(fakeApi(startGame)).start('tok', 'DAILY')
    expect(startGame).toHaveBeenCalledWith({ fsq_token: 'tok', mode: 'DAILY' })
  })
})
