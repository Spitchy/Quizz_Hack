import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { startMockServer } from './api'

// En mode mock (VITE_API_MOCK=true), MSW doit écouter avant le premier appel à l'API.
// S'il ne démarre pas, le jeu s'affiche quand même : l'écran d'erreur dira que le serveur est injoignable.
startMockServer()
  .catch((error: unknown) => console.error('[MSW] Mode mock indisponible :', error))
  .finally(() => {
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <App />
      </StrictMode>,
    )
  })
