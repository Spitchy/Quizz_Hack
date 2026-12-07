import { lazy, Suspense, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { createGameApi, readApiConfig, type DailyChallenge, type GameMode } from './api'
import { preloadSounds, recordingReady } from './audio/bank'
import { audioDebug, stopSounds, unlockAudio } from './audio/engine'
import './app/app.css'
import { DEV_TOKEN, TIMING } from './app/config'
import { DefeatOverlay, GameOverOverlay, VictoryOverlay, VictoryScreen } from './app/endings'
import { SoundControl } from './app/SoundControl'
import { beatSchedule, DEFEAT_TIMELINE, DOOR_TIMELINE, INTRO_TIMELINE, useTimeline, VICTORY_TIMELINE, type DefeatStage, type IntroStage } from './app/sequence'
import { DailyBriefing, ErrorScreen, LeaderboardScreen, LoadingScreen, QuitConfirm, TitleScreen } from './app/screens'
import {
  browserStore,
  clearSessionId,
  enterGame,
  introSeen,
  markIntroSeen,
  NO_TOKEN_ERROR,
  readLaunch,
  saveSessionId,
  wantsIntro,
} from './app/session'
import { createGameController } from './game/controller'
import { toScreen, upsetEntities } from './game/render'
import type { GameError } from './game/types'

// La vue 3D (Three.js) est chargée à part : l'écran-titre s'affiche tout de suite.
const loadGameView = () => import('./app/GameView')
const GameView = lazy(loadGameView)
// L'intro aussi : elle ne pèse rien sur l'écran-titre.
const loadIntro = () => import('./scene/intro/IntroScene')
const IntroScene = lazy(loadIntro)

const apiConfig = readApiConfig()
// Lu une seule fois au chargement ; le jeton est retiré de la barre d'adresse.
const launch = readLaunch(window.location.href, apiConfig.mock ? DEV_TOKEN : null)
if (launch.cleanUrl) window.history.replaceState(window.history.state, '', launch.cleanUrl)
const store = browserStore()
const api = createGameApi(apiConfig)
/** Jour (AAAA-MM-JJ) de la dernière tentative classée jouée dans ce navigateur. */
const RANKED_DAY_KEY = 'qh-daily-ranked'

function readRankedDay(): string | null {
  try {
    return store?.getItem(RANKED_DAY_KEY) ?? null
  } catch {
    return null
  }
}

function saveRankedDay(day: string) {
  try {
    store?.setItem(RANKED_DAY_KEY, day)
  } catch {
    // Stockage refusé (navigation privée) : le briefing dira simplement « disponible ».
  }
}

function requestFullscreen() {
  document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {
    // Refusé (iframe, navigateur) : on joue en fenêtre.
  })
}

export default function App() {
  const [game] = useState(() => createGameController(api))
  const snapshot = useSyncExternalStore(game.subscribe, game.getSnapshot)
  const [entered, setEntered] = useState(false)
  // Défi du jour : absent si le back ne le propose pas encore, l'écran-titre reste alors comme avant.
  const [challenge, setChallenge] = useState<DailyChallenge | null>(null)
  const [leaderboardOpen, setLeaderboardOpen] = useState(false)
  const [briefing, setBriefing] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  // Tentative classée en cours, ou déjà jouée dans ce navigateur (relue à chaque
  // rendu : elle a pu être enregistrée pendant la partie qu'on vient de quitter).
  const rankedDay = snapshot.mode === 'DAILY' && snapshot.ranked ? snapshot.challengeDate : readRankedDay()
  const [launchError, setLaunchError] = useState<GameError | null>(null)
  const screen = toScreen(snapshot)

  // Mises en scène des fins, rejouées à chaque nouvelle partie terminée.
  const defeat = useTimeline(DEFEAT_TIMELINE, snapshot.phase === 'gameOver' ? `${snapshot.sessionId}:over` : null)
  const defeatStage = defeat.stage
  const hits = useMemo(() => beatSchedule(upsetEntities(snapshot).length).map((h) => h.at), [snapshot])
  const victoryKey = snapshot.phase === 'victory' ? `${snapshot.sessionId}:win` : null
  const victory = useTimeline(VICTORY_TIMELINE, victoryKey)
  // La porte : déclenchée quand le joueur l'atteint.
  const [doorKey, setDoorKey] = useState<string | null>(null)
  const door = useTimeline(DOOR_TIMELINE, doorKey !== null && doorKey === victoryKey ? doorKey : null)
  const [skippedVictory, setSkippedVictory] = useState<string | null>(null)
  const victoryStage = victoryKey && skippedVictory === victoryKey ? 'screen' : (door.stage ?? victory.stage)

  const reachDoor = useCallback(() => {
    if (victoryKey && victory.stage === 'room' && doorKey !== victoryKey) setDoorKey(victoryKey)
  }, [victoryKey, victory.stage, doorKey])

  // L'intro : voulue dès le clic, lancée quand sa scène et sa voix sont prêtes.
  const [introWanted, setIntroWanted] = useState(false)
  const [introKey, setIntroKey] = useState<string | null>(null)
  const intro = useTimeline(INTRO_TIMELINE, introKey)
  const introStage = intro.stage
  const introPlaying = introWanted && introStage !== 'done'
  useEffect(() => {
    if (!introWanted) return
    let live = true
    Promise.all([loadIntro(), recordingReady('news-broadcast', 2500)])
      .then(() => {
        if (live) setIntroKey('intro')
      })
      .catch(() => {
        // Scène introuvable (réseau) : on va directement au jeu.
        if (live) setIntroWanted(false)
      })
    return () => {
      live = false
    }
  }, [introWanted])

  // [ESPACE] / [ENTRÉE] : passer l'intro, ou aller directement à l'écran final.
  const skippable = (introPlaying && introStage !== null) || (defeatStage !== null && defeatStage !== 'over') || (victoryStage !== null && victoryStage !== 'screen')
  useEffect(() => {
    if (!skippable) return
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' && e.code !== 'Enter') return
      e.preventDefault()
      // La touche encore enfoncée depuis [ ENTRER ] ne passe pas l'intro.
      if (e.repeat) return
      stopSounds()
      if (introPlaying) intro.skip()
      else if (defeatStage) defeat.skip()
      else if (victoryKey) setSkippedVictory(victoryKey)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [skippable, defeatStage, defeat, victoryKey, introPlaying, intro])

  useEffect(() => {
    void loadGameView()
    void loadIntro()
    preloadSounds()
  }, [])

  useEffect(() => {
    let live = true
    api
      .getDailyChallenge()
      .then((daily) => live && setChallenge(daily))
      .catch(() => live && setChallenge(null))
    return () => {
      live = false
    }
  }, [])

  // La tentative classée du jour est utilisée dès qu'elle commence.
  useEffect(() => {
    if (snapshot.mode !== 'DAILY' || !snapshot.ranked || !snapshot.challengeDate) return
    saveRankedDay(snapshot.challengeDate)
  }, [snapshot.mode, snapshot.ranked, snapshot.challengeDate])

  // Le classement du défi joué, ou celui du jour depuis l'écran-titre.
  const challengeDate = snapshot.challengeDate
  const loadLeaderboard = useCallback(() => api.getDailyLeaderboard({ date: challengeDate ?? undefined }), [challengeDate])
  const closeLeaderboard = useCallback(() => setLeaderboardOpen(false), [])
  const openLeaderboard = () => setLeaderboardOpen(true)

  // Outil de test, absent du build de production : rejouer l'intro, depuis une étape.
  const jumpIntro = intro.jump
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const debug = window as unknown as { __qhIntro?: (stage?: string) => void }
    debug.__qhIntro = (stage = 'news') => {
      stopSounds()
      setIntroWanted(true)
      setIntroKey('intro')
      jumpIntro(stage as IntroStage)
    }
    return () => {
      delete debug.__qhIntro
    }
  }, [jumpIntro])

  // Outil de test, absent du build de production : rejouer une étape de la défaite.
  const jumpDefeat = defeat.jump
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const debug = window as unknown as { __qhDefeat?: (stage: string) => void }
    debug.__qhDefeat = (stage) => {
      stopSounds()
      jumpDefeat(stage as DefeatStage)
    }
    return () => {
      delete debug.__qhDefeat
    }
  }, [jumpDefeat])

  // Outil de test, absent du build de production : l'état du son, sans pouvoir l'écouter.
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const debug = window as unknown as { __qhAudio?: typeof audioDebug }
    debug.__qhAudio = audioDebug
    return () => {
      delete debug.__qhAudio
    }
  }, [])

  // Mémorise la session en cours pour la reprendre après un rechargement.
  useEffect(() => {
    if (!snapshot.sessionId || !snapshot.gameStatus) return
    if (snapshot.gameStatus === 'IN_PROGRESS') saveSessionId(store, snapshot.sessionId)
    else clearSessionId(store)
  }, [snapshot.sessionId, snapshot.gameStatus])

  // L'entité réagit un instant, puis le joueur reprend l'exploration.
  useEffect(() => {
    if (snapshot.phase !== 'feedback') return
    const ms = snapshot.lastAnswer?.isCorrect ? TIMING.feedbackCorrectMs : TIMING.feedbackWrongMs
    const id = setTimeout(game.continueExploring, ms)
    return () => clearTimeout(id)
  }, [game, snapshot.phase, snapshot.lastAnswer])

  const enter = async (mode: GameMode = 'FREE') => {
    setBriefing(false)
    // Dans le clic : les navigateurs n'autorisent le son qu'après un geste du joueur.
    unlockAudio()
    requestFullscreen()
    setEntered(true)
    setLaunchError(null)
    // Pas de session à reprendre : l'intro part sans attendre le serveur, le jeu se prépare derrière.
    if (wantsIntro(store)) {
      markIntroSeen(store)
      setIntroWanted(true)
    }
    const result = await enterGame(game, launch.token, store, mode)
    if (result === 'no-token') {
      setLaunchError(NO_TOKEN_ERROR)
    } else if (result === 'started' && !introSeen(store)) {
      // La session mémorisée n'existait plus : c'est bien une première entrée.
      markIntroSeen(store)
      setIntroWanted(true)
    }
  }

  const replay = () => {
    if (!launch.token) {
      setLaunchError(NO_TOKEN_ERROR)
      return
    }
    stopSounds()
    setLeaderboardOpen(false)
    // Rejouer le défi reste possible, mais la nouvelle tentative n'est pas classée.
    void game.start(launch.token, snapshot.mode)
  }

  const openMenu = useCallback(() => {
    document.exitPointerLock?.()
    setMenuOpen(true)
  }, [])
  const closeMenu = useCallback(() => setMenuOpen(false), [])

  // Retour au menu principal : la partie est abandonnée, rien n'est repris au prochain [ ENTRER ].
  const quitToMenu = useCallback(() => {
    stopSounds()
    document.exitPointerLock?.()
    clearSessionId(store)
    game.quit()
    setMenuOpen(false)
    setLeaderboardOpen(false)
    setIntroWanted(false)
    setEntered(false)
  }, [game])

  const retry = () => {
    const { sessionId, error } = snapshot
    if (sessionId && error?.code !== 'SESSION_NOT_FOUND') void game.resume(sessionId)
    else if (sessionId) replay()
    else void enter()
  }

  const inGame = screen === 'explore' || screen === 'question' || screen === 'victory' || screen === 'defeat'
  // Curseur visible pour viser le panneau et sur les écrans 2D ; caché en exploration
  // (réticule) et pendant les fins (les écrans finaux le rétablissent).
  const cursorHidden = entered && !launchError && (introPlaying || (inGame && snapshot.phase !== 'question'))

  let content
  if (!entered && briefing && challenge) {
    content = (
      <DailyBriefing
        challenge={challenge}
        rankedUsed={rankedDay === challenge.date}
        onStart={() => void enter('DAILY')}
        onBack={() => setBriefing(false)}
      />
    )
  } else if (!entered) {
    content = (
      <TitleScreen
        onEnter={() => void enter()}
        challenge={challenge}
        onDaily={() => setBriefing(true)}
        onLeaderboard={openLeaderboard}
      />
    )
  } else if (launchError) {
    content = <ErrorScreen error={launchError} />
  } else if (screen === 'error' && snapshot.error) {
    content = <ErrorScreen error={snapshot.error} onRetry={snapshot.error.code === 'NO_TOKEN' ? undefined : retry} />
  } else if (introPlaying) {
    content = (
      <Suspense fallback={<LoadingScreen />}>
        {introStage ? <IntroScene stage={introStage} /> : <LoadingScreen />}
        {skippable && <div className="skip-hint">[ESPACE] PASSER</div>}
      </Suspense>
    )
  } else if (!inGame) {
    content = <LoadingScreen />
  } else {
    content = (
      <Suspense fallback={<LoadingScreen />}>
        <GameView
          game={game}
          snapshot={snapshot}
          defeatStage={defeatStage}
          victoryStage={victoryStage}
          onReachDoor={reachDoor}
          onMenu={openMenu}
          paused={menuOpen}
        />
        {defeatStage && <DefeatOverlay stage={defeatStage} hits={hits} />}
        {defeatStage === 'over' && (
          <GameOverOverlay
            key={snapshot.sessionId}
            snapshot={snapshot}
            onReplay={replay}
            onLeaderboard={snapshot.mode === 'DAILY' ? openLeaderboard : undefined}
            onMenu={quitToMenu}
          />
        )}
        {victoryStage && <VictoryOverlay stage={victoryStage} />}
        {victoryStage === 'screen' && (
          <VictoryScreen
            key={snapshot.sessionId}
            snapshot={snapshot}
            onReplay={replay}
            onLeaderboard={snapshot.mode === 'DAILY' ? openLeaderboard : undefined}
            onMenu={quitToMenu}
          />
        )}
        {menuOpen && (
          <QuitConfirm
            losesRankedAttempt={snapshot.mode === 'DAILY' && snapshot.ranked && snapshot.gameStatus === 'IN_PROGRESS'}
            onQuit={quitToMenu}
            onResume={closeMenu}
          />
        )}
        {skippable && <div className="skip-hint">[ESPACE] PASSER</div>}
        {introWanted && <div className="intro-wake" aria-hidden onAnimationEnd={() => setIntroWanted(false)} />}
      </Suspense>
    )
  }

  return (
    <div
      className={[
        'app',
        cursorHidden && 'app--no-cursor',
        defeatStage === 'freeze' && 'app--dread',
        defeatStage === 'wake' && 'app--waking',
      ]
        .filter(Boolean)
        .join(' ')}
      onContextMenu={(e) => e.preventDefault()}
    >
      {content}
      {leaderboardOpen && <LeaderboardScreen load={loadLeaderboard} playerId={snapshot.playerId} onClose={closeLeaderboard} />}
      <SoundControl />
    </div>
  )
}
