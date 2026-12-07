import { setupServer } from 'msw/node'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createHttpApi } from './client'
import { createMockApi, MOCK_INVALID_TOKEN, mockCorrectAnswer } from './mock'
import { createMockHandlers } from './msw'

const BASE_URL = 'http://api.test'
const server = setupServer(...createMockHandlers(BASE_URL, createMockApi()))
const api = createHttpApi({ baseUrl: BASE_URL })

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
afterAll(() => server.close())

describe('MSW : le vrai client HTTP contre le faux serveur', () => {
  it('écran-titre : démarre une partie (201)', async () => {
    const start = await api.startGame({ fsq_token: 'test' })
    expect(start.gameState.gameStatus).toBe('IN_PROGRESS')
    expect(start.currentQuestion.choices).toHaveLength(4)
  })

  it('écran-titre, erreur : jeton refusé → 401 INVALID_TOKEN', async () => {
    await expect(api.startGame({ fsq_token: MOCK_INVALID_TOKEN })).rejects.toMatchObject({
      status: 401,
      code: 'INVALID_TOKEN',
    })
  })

  it('panneau : répond et reçoit la question suivante', async () => {
    const start = await api.startGame({ fsq_token: 'test' })
    const question = start.currentQuestion
    const result = await api.submitAnswer({
      sessionId: start.sessionId,
      questionId: question.id,
      answer: mockCorrectAnswer(question.id) ?? 0,
      chosenDirection: 'LEFT',
    })
    expect(result.isCorrect).toBe(true)
    expect(result.nextQuestion).not.toBeNull()
  })

  it('panneau, erreur : session inconnue → 404 SESSION_NOT_FOUND', async () => {
    await expect(api.getCurrentQuestion('inconnue')).rejects.toMatchObject({ status: 404, code: 'SESSION_NOT_FOUND' })
  })

  it('fin de partie, erreur : répondre après la défaite → 409 SESSION_ALREADY_ENDED', async () => {
    const start = await api.startGame({ fsq_token: 'test' })
    let state = await api.getGameStatus(start.sessionId)
    while (state.gameStatus === 'IN_PROGRESS') {
      const { question } = await api.getCurrentQuestion(start.sessionId)
      const wrong = ((mockCorrectAnswer(question.id) ?? 0) + 1) % 4
      await api.submitAnswer({ sessionId: start.sessionId, questionId: question.id, answer: wrong, chosenDirection: 'RIGHT' })
      state = await api.getGameStatus(start.sessionId)
    }
    expect(state.gameStatus).toBe('GAME_OVER_HACK')

    await expect(
      api.submitAnswer({ sessionId: start.sessionId, questionId: 'x', answer: 0, chosenDirection: 'LEFT' }),
    ).rejects.toMatchObject({ status: 409, code: 'SESSION_ALREADY_ENDED' })
  })
})
