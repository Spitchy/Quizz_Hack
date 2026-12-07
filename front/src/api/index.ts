import { createHttpApi, type GameApi } from './client'

export * from './client'
export { createMockApi, MOCK_INVALID_TOKEN, MOCK_QUESTIONS, type MockApiOptions, type MockQuestion } from './mock'

export interface ApiConfig {
  /** `true` : MSW intercepte les requêtes et répond avec le faux serveur en mémoire. */
  mock: boolean
  baseUrl: string
}

const DEFAULT_BASE_URL = 'http://localhost:3000'

export function readApiConfig(env: Pick<ImportMetaEnv, 'VITE_API_MOCK' | 'VITE_API_BASE_URL'> = import.meta.env): ApiConfig {
  return {
    mock: env.VITE_API_MOCK === 'true',
    baseUrl: env.VITE_API_BASE_URL || DEFAULT_BASE_URL,
  }
}

/** Toujours le client HTTP : en mode mock, c'est MSW qui répond (voir `startMockServer`). */
export function createGameApi(config: ApiConfig = readApiConfig()): GameApi {
  return createHttpApi({ baseUrl: config.baseUrl })
}

/** Démarre MSW dans le navigateur si le mode mock est actif. À attendre avant le premier appel. */
export async function startMockServer(config: ApiConfig = readApiConfig()): Promise<void> {
  if (!config.mock) return
  const [{ setupWorker }, { createMockHandlers }] = await Promise.all([import('msw/browser'), import('./msw')])
  await setupWorker(...createMockHandlers(config.baseUrl)).start({ onUnhandledRequest: 'bypass', quiet: true })
}
