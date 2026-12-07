import { useEffect, useRef, useState } from 'react'
import type { DailyChallenge, DailyLeaderboard } from '../api/client'
import type { GameError } from '../game/types'
import { frenchDate, pad } from './hudText'

// Écrans 2D légers (titre, chargement, erreur) : aucun import de Three.js,
// pour qu'ils s'affichent avant le chargement de la scène 3D.

interface TitleScreenProps {
  onEnter: () => void
  /** Défi du jour, `null` tant qu'il n'est pas chargé ou si le serveur ne le propose pas. */
  challenge?: DailyChallenge | null
  onDaily?: () => void
  onLeaderboard?: () => void
}

export function TitleScreen({ onEnter, challenge = null, onDaily, onLeaderboard }: TitleScreenProps) {
  const prompt = useRef<HTMLButtonElement>(null)
  useEffect(() => prompt.current?.focus(), [])

  return (
    <div className="screen fx">
      <h1 className="title">GUESS OR DIE</h1>
      <p className="subtitle">QUIZZ_HACK</p>
      <button ref={prompt} type="button" className="prompt" onClick={onEnter}>
        [ ENTRER ]
      </button>
      {challenge && onDaily && (
        <div className="daily">
          <p className="terminal">{`DÉFI DU JOUR · ${frenchDate(challenge.date)}`}</p>
          <p className="terminal dim">
            {`${challenge.totalIntersections} ENTITÉS · MÊME LABYRINTHE POUR TOUS · 1 TENTATIVE CLASSÉE`}
          </p>
          <div className="daily__actions">
            <button type="button" className="prompt prompt--small" onClick={onDaily}>
              [ RELEVER LE DÉFI ]
            </button>
            {onLeaderboard && (
              <button type="button" className="prompt prompt--small" onClick={onLeaderboard}>
                [ CLASSEMENT ]
              </button>
            )}
          </div>
        </div>
      )}
      <p className="terminal dim">plein écran · [souris] viser · [1-4] répondre · [M] son · [M] son</p>
    </div>
  )
}

interface LeaderboardScreenProps {
  load: () => Promise<DailyLeaderboard>
  /** Joueur courant, mis en évidence s'il est classé. */
  playerId: string | null
  onClose: () => void
}

/** Classement du défi du jour, rechargé à chaque ouverture. */
export function LeaderboardScreen({ load, playerId, onClose }: LeaderboardScreenProps) {
  const [board, setBoard] = useState<DailyLeaderboard | null>(null)
  const [error, setError] = useState<string | null>(null)
  const back = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    let live = true
    load()
      .then((result) => live && setBoard(result))
      .catch((e: unknown) => live && setError(e instanceof Error ? e.message : String(e)))
    return () => {
      live = false
    }
  }, [load])

  useEffect(() => {
    back.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  let body
  if (error) body = <p className="terminal terminal--danger">{error}</p>
  else if (!board) body = <p className="terminal caret">&gt; CHARGEMENT</p>
  else if (board.entries.length === 0) body = <p className="terminal dim">PERSONNE N'EST ENCORE SORTI DU DÉFI AUJOURD'HUI</p>
  else
    body = (
      <ol className="leaderboard__list">
        {board.entries.map((entry) => (
          <li
            key={entry.playerId}
            className={entry.playerId === playerId ? 'leaderboard__row leaderboard__row--me' : 'leaderboard__row'}
          >
            <span>{pad(entry.rank, 2)}</span>
            <span className="leaderboard__pseudo">{entry.playerId === playerId ? `${entry.pseudo} ◄` : entry.pseudo}</span>
            <span>{pad(entry.score, 4)}</span>
            <span className="dim">{`ERR ${entry.errors}`}</span>
          </li>
        ))}
      </ol>
    )

  return (
    <div className="screen fx leaderboard cursor-on" role="dialog" aria-label="Classement du jour">
      <p className="terminal">{board ? `CLASSEMENT DU JOUR · ${frenchDate(board.date)}` : 'CLASSEMENT DU JOUR'}</p>
      {body}
      {board && board.totalPlayers > board.entries.length && (
        <p className="terminal dim">{`${board.totalPlayers} JOUEURS CLASSÉS`}</p>
      )}
      <button ref={back} type="button" className="prompt" onClick={onClose}>
        [ RETOUR ]
      </button>
    </div>
  )
}

export function LoadingScreen({ label = 'CONNEXION AU LABYRINTHE' }: { label?: string }) {
  return (
    <div className="screen fx">
      <p className="terminal caret">&gt; {label}</p>
    </div>
  )
}

const ERROR_TITLES: Record<string, string> = {
  NETWORK_ERROR: 'SIGNAL PERDU',
  NO_TOKEN: 'IDENTITÉ INCONNUE',
  INVALID_TOKEN: 'IDENTITÉ REJETÉE',
  SESSION_NOT_FOUND: 'SESSION ÉVAPORÉE',
}

interface ErrorScreenProps {
  error: GameError
  onRetry?: () => void
}

export function ErrorScreen({ error, onRetry }: ErrorScreenProps) {
  return (
    <div className="screen fx">
      <p className="terminal terminal--danger">&gt; {ERROR_TITLES[error.code] ?? 'ERREUR SYSTÈME'}</p>
      <p className="terminal">{error.message}</p>
      <p className="terminal dim">
        code {error.code}
        {error.status ? ` · HTTP ${error.status}` : ''}
      </p>
      {onRetry && (
        <button type="button" className="prompt" onClick={onRetry}>
          [ RÉESSAYER ]
        </button>
      )}
    </div>
  )
}
