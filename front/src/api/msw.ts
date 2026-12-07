import { http, HttpResponse, type JsonBodyType, type RequestHandler } from 'msw'
import { ApiError, type GameApi, type StartGameRequest, type SubmitAnswerRequest } from './client'
import { createMockApi } from './mock'

// Handlers MSW : ils interceptent les requêtes du vrai client HTTP et répondent
// avec le faux serveur en mémoire (mock.ts). En mode mock, le front passe donc
// par le même code qu'avec le vrai back : fetch, statuts HTTP et corps d'erreur.

export function createMockHandlers(baseUrl: string, api: GameApi = createMockApi({ latencyMs: 200 })): RequestHandler[] {
  const root = baseUrl.replace(/\/+$/, '')

  async function respond(compute: () => Promise<JsonBodyType>, status = 200) {
    try {
      return HttpResponse.json(await compute(), { status })
    } catch (error) {
      if (error instanceof ApiError) {
        return HttpResponse.json({ error: error.code, message: error.message }, { status: error.status })
      }
      throw error
    }
  }

  async function readJson<T>(request: Request): Promise<T> {
    // Corps absent ou non-JSON : le mock renvoie alors sa propre erreur 400.
    return (await request.json().catch(() => ({}))) as T
  }

  return [
    http.get(`${root}/health`, () => respond(() => api.getHealth())),

    http.post(`${root}/api/game/start`, async ({ request }) =>
      respond(async () => api.startGame(await readJson<StartGameRequest>(request)), 201),
    ),

    http.get(`${root}/api/game/question`, ({ request }) =>
      respond(() => api.getCurrentQuestion(new URL(request.url).searchParams.get('sessionId') ?? '')),
    ),

    http.post(`${root}/api/game/answer`, async ({ request }) =>
      respond(async () => api.submitAnswer(await readJson<SubmitAnswerRequest>(request))),
    ),

    http.get(`${root}/api/game/status/:sessionId`, ({ params }) =>
      respond(() => api.getGameStatus(String(params.sessionId))),
    ),

    http.get(`${root}/api/game/daily-challenge`, () => respond(() => api.getDailyChallenge())),

    http.get(`${root}/api/game/leaderboard/daily`, ({ request }) => {
      const params = new URL(request.url).searchParams
      const limit = params.get('limit')
      return respond(() =>
        api.getDailyLeaderboard({ date: params.get('date') ?? undefined, limit: limit === null ? undefined : Number(limit) }),
      )
    }),
  ]
}
