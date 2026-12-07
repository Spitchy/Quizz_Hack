import { setupServer } from 'msw/node'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { schemaErrors } from '../test/contract'
import { createHttpApi, type GameApi } from './client'
import { createMockApi, mockCorrectAnswer, parisDate } from './mock'
import { createMockHandlers } from './msw'

// Défi du jour : le mock (servi par MSW) suit le contrat, et le client HTTP
// construit les bonnes requêtes.

const NOW = new Date('2026-12-07T13:30:00.000Z')

async function finishWithErrors(api: GameApi, sessionId: string) {
  let status = await api.getGameStatus(sessionId)
  while (status.gameStatus === 'IN_PROGRESS') {
    const { question } = await api.getCurrentQuestion(sessionId)
    const wrong = ((mockCorrectAnswer(question.id) ?? 0) + 1) % 4
    await api.submitAnswer({ sessionId, questionId: question.id, answer: wrong, chosenDirection: 'LEFT' })
    status = await api.getGameStatus(sessionId)
  }
  return status
}

describe('parisDate', () => {
  it('change de jour à minuit, heure de Paris', () => {
    expect(parisDate(new Date('2026-12-07T22:59:00.000Z'))).toBe('2026-12-07')
    expect(parisDate(new Date('2026-12-07T23:00:00.000Z'))).toBe('2026-12-08')
  })
})

describe('mock : défi du jour', () => {
  it('le défi du jour respecte le contrat et finit à minuit à Paris', async () => {
    const challenge = await createMockApi({ now: () => NOW }).getDailyChallenge()
    expect(schemaErrors('DailyChallenge', challenge)).toEqual([])
    expect(challenge).toMatchObject({
      challengeId: 'daily-2026-12-07',
      date: '2026-12-07',
      mazeSeed: 'guess-or-die-2026-12-07',
      endsAt: '2026-12-07T23:00:00.000Z',
    })
  })

  it('partie libre par défaut, sans graine imposée', async () => {
    const start = await createMockApi({ now: () => NOW }).startGame({ fsq_token: 'tok' })
    expect(start).toMatchObject({ mode: 'FREE', ranked: false, challengeDate: null })
    expect(start.mazeSeed).toBeUndefined()
    expect(schemaErrors('StartGameResponse', start)).toEqual([])
  })

  it('une seule tentative classée par jour, la même graine pour chaque tentative', async () => {
    const api = createMockApi({ now: () => NOW })
    const first = await api.startGame({ fsq_token: 'tok', mode: 'DAILY' })
    const second = await api.startGame({ fsq_token: 'tok', mode: 'DAILY' })
    expect(first).toMatchObject({ mode: 'DAILY', ranked: true, challengeDate: '2026-12-07', mazeSeed: 'guess-or-die-2026-12-07' })
    expect(second).toMatchObject({ mode: 'DAILY', ranked: false, mazeSeed: 'guess-or-die-2026-12-07' })
    expect(schemaErrors('StartGameResponse', first)).toEqual([])
    expect(await api.getGameStatus(first.sessionId)).toMatchObject({ mode: 'DAILY', ranked: true })
  })

  it('le classement ne garde que la partie classée, une fois terminée', async () => {
    const api = createMockApi({ now: () => NOW })
    expect((await api.getDailyLeaderboard()).entries).toEqual([])

    const ranked = await api.startGame({ fsq_token: 'tok', mode: 'DAILY' })
    const replay = await api.startGame({ fsq_token: 'tok', mode: 'DAILY' })
    await finishWithErrors(api, ranked.sessionId)
    await finishWithErrors(api, replay.sessionId)

    const board = await api.getDailyLeaderboard()
    expect(schemaErrors('DailyLeaderboard', board)).toEqual([])
    expect(board.totalPlayers).toBe(1)
    expect(board.entries).toEqual([
      { rank: 1, playerId: 'p_1', pseudo: 'ShadowRunner', score: 0, errors: 6, finishedAt: NOW.toISOString() },
    ])
  })

  it('refuse une date future ou une limite hors bornes (400)', async () => {
    const api = createMockApi({ now: () => NOW })
    await expect(api.getDailyLeaderboard({ date: '2026-12-08' })).rejects.toMatchObject({ status: 400 })
    await expect(api.getDailyLeaderboard({ limit: 0 })).rejects.toMatchObject({ status: 400 })
    await expect(api.getDailyLeaderboard({ limit: 51 })).rejects.toMatchObject({ status: 400 })
  })
})

describe('client HTTP : défi du jour', () => {
  it('appelle les routes du contrat', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response('{}', { status: 200 }))
    const api = createHttpApi({ baseUrl: 'http://api.test', fetch })
    await api.getDailyChallenge()
    await api.getDailyLeaderboard()
    await api.getDailyLeaderboard({ date: '2026-12-07', limit: 5 })
    expect(fetch.mock.calls.map(([url]) => String(url))).toEqual([
      'http://api.test/api/game/daily-challenge',
      'http://api.test/api/game/leaderboard/daily',
      'http://api.test/api/game/leaderboard/daily?date=2026-12-07&limit=5',
    ])
  })
})

describe('MSW : défi du jour de bout en bout', () => {
  const server = setupServer(...createMockHandlers('http://api.test', createMockApi({ now: () => NOW })))
  const api = createHttpApi({ baseUrl: 'http://api.test' })
  beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
  afterAll(() => server.close())

  it('défi, partie classée, puis classement', async () => {
    const challenge = await api.getDailyChallenge()
    const start = await api.startGame({ fsq_token: 'tok', mode: 'DAILY' })
    expect(start.mazeSeed).toBe(challenge.mazeSeed)
    await finishWithErrors(api, start.sessionId)
    const board = await api.getDailyLeaderboard({ limit: 3 })
    expect(board.entries[0]).toMatchObject({ rank: 1, playerId: 'p_1' })
  })

  it('limite invalide → 400 VALIDATION_ERROR', async () => {
    await expect(api.getDailyLeaderboard({ limit: 99 })).rejects.toMatchObject({ status: 400, code: 'VALIDATION_ERROR' })
  })
})
