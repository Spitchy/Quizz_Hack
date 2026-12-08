const path = require('path');
const fs = require('fs');
const config = require('../config/env');
const sessionStore = require('../models/sessionStore');
const dailyLeaderboardStore = require('../models/dailyLeaderboardStore');
const hubService = require('./hubService');

// Chargement du fichier data/questions.json
const questionsPath = path.resolve(__dirname, '../data/questions.json');
let rawQuestions = [];

try {
  const data = fs.readFileSync(questionsPath, 'utf-8');
  rawQuestions = JSON.parse(data);
} catch (error) {
  console.error(`[GameService] Impossible de charger questions.json: ${error.message}`);
  rawQuestions = [];
}

const PARIS_TIMEZONE = 'Europe/Paris';

const parisDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: PARIS_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const parisDateTimeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: PARIS_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function getPartsMap(formatter, date) {
  const parts = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') {
      parts[part.type] = Number(part.value);
    }
  }
  return parts;
}

function getParisDateString(now = new Date()) {
  const { year, month, day } = getPartsMap(parisDateFormatter, now);
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function getNextParisMidnightIso(parisDateStr) {
  const [year, month, day] = parisDateStr.split('-').map(Number);
  const targetAsUtcMs = Date.UTC(year, month - 1, day + 1, 0, 0, 0);

  let candidateMs = targetAsUtcMs;
  for (let i = 0; i < 2; i++) {
    const p = getPartsMap(parisDateTimeFormatter, new Date(candidateMs));
    const parisWallAsUtcMs = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const offsetMs = parisWallAsUtcMs - candidateMs;
    candidateMs = targetAsUtcMs - offsetMs;
  }

  return new Date(candidateMs).toISOString();
}

/**
 * Service gérant la logique métier du jeu, du labyrinthe, des scores et des erreurs
 */
class GameService {
  constructor() {
    this.questionsPool = rawQuestions;
  }

  /**
   * Retourne les informations du défi du jour (fuseau Europe/Paris)
   * @param {Date} [now]
   * @returns {Object}
   */
  getDailyChallenge(now = new Date()) {
    const date = getParisDateString(now);
    const mazeQuestions = this.buildMazeQuestions();

    return {
      challengeId: `daily-${date}`,
      date,
      mazeSeed: `guess-or-die-${date}`,
      totalIntersections: mazeQuestions.length,
      scoreMax: config.scoreMax,
      endsAt: getNextParisMidnightIso(date),
    };
  }

  /**
   * Nettoie une question pour ne jamais exposer la bonne réponse ni l'explication au client
   * @param {Object} q
   * @returns {Object|null}
   */
  sanitizeQuestion(q) {
    if (!q) return null;
    return {
      id: q.id,
      level: q.level,
      text: q.text,
      choices: q.choices,
    };
  }

  /**
   * Prépare une séquence de questions ordonnées par niveau croissant (1 à 5)
   * Sélectionne les questions disponibles dans le pool pour former le labyrinthe
   * @returns {Array<Object>}
   */
  buildMazeQuestions() {
    // Trier et organiser par niveau croissant de 1 à 5
    const questionsByLevel = {};
    for (let lvl = 1; lvl <= 5; lvl++) {
      questionsByLevel[lvl] = this.questionsPool.filter((q) => q.level === lvl);
    }

    const mazeQuestions = [];
    for (let lvl = 1; lvl <= 5; lvl++) {
      const pool = questionsByLevel[lvl];
      if (pool && pool.length > 0) {
        // Ajoute toutes les questions du niveau pour un parcours immersif complet
        mazeQuestions.push(...pool);
      }
    }

    // Si aucune question n'est trouvée (sécurité fallback)
    if (mazeQuestions.length === 0) {
      mazeQuestions.push({
        id: 'fallback_q1',
        level: 1,
        text: 'Un piège binaire se dresse devant toi. Que fais-tu ?',
        choices: ['Avancer prudemment', 'Fuir en arrière', 'Débrancher le câble', 'Crier'],
        correctAnswer: 0,
        points: 100,
      });
    }

    return mazeQuestions;
  }

  /**
   * Initialise une nouvelle partie pour un joueur authentifié via le Hub
   * @param {string} fsqToken
   * @param {'FREE'|'DAILY'} [mode='FREE']
   * @param {Date} [now]
   * @returns {Promise<Object>}
   */
  async startGame(fsqToken, mode = 'FREE', now = new Date()) {
    const normalizedMode = mode || 'FREE';
    if (normalizedMode !== 'FREE' && normalizedMode !== 'DAILY') {
      const err = new Error("Le champ 'mode' doit valoir 'FREE' ou 'DAILY'.");
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }

    // 1. Appel du Hub pour identifier le joueur
    const playerInfo = await hubService.getPlayerInfo(fsqToken);

    // 2. Génération de la séquence de questions du labyrinthe
    const mazeQuestions = this.buildMazeQuestions();

    // 3. Détermination des paramètres de mode (FREE ou DAILY) juste avant l'insertion
    let ranked = false;
    let challengeDate = null;
    let mazeSeed;

    if (normalizedMode === 'DAILY') {
      const daily = this.getDailyChallenge(now);
      challengeDate = daily.date;
      mazeSeed = daily.mazeSeed;
      ranked = !sessionStore.hasRankedSessionForDate(playerInfo.playerId, challengeDate);
    }

    // 4. Création de la session en mémoire
    const session = sessionStore.createSession({
      fsqToken,
      playerId: playerInfo.playerId,
      pseudo: playerInfo.pseudo,
      level: playerInfo.level,
      scoreMax: config.scoreMax,
      maxErrors: config.maxErrors,
      questions: mazeQuestions,
      mode: normalizedMode,
      ranked,
      challengeDate,
      mazeSeed,
    });

    // 5. Première question sans la réponse secrète
    const firstQuestion = this.sanitizeQuestion(mazeQuestions[0]);

    return {
      sessionId: session.sessionId,
      player: {
        playerId: session.playerId,
        pseudo: session.pseudo,
        level: session.playerHubLevel,
      },
      gameState: {
        gameStatus: session.gameStatus,
        currentLevel: mazeQuestions[0]?.level || 1,
        intersectionIndex: 0,
        totalIntersections: mazeQuestions.length,
        score: session.score,
        scoreMax: session.scoreMax,
        errors: session.errors,
        maxErrors: session.maxErrors,
        visualFeedback: session.visualFeedback,
      },
      currentQuestion: firstQuestion,
      mode: session.mode,
      ranked: session.ranked,
      challengeDate: session.challengeDate,
      mazeSeed: session.mazeSeed,
    };
  }

  /**
   * Retourne la question de l'intersection courante pour une session
   * @param {string} sessionId
   * @returns {Object}
   */
  getCurrentQuestion(sessionId) {
    const session = sessionStore.getSession(sessionId);
    if (!session) {
      const err = new Error(`Aucune session ne correspond à l'identifiant '${sessionId}'.`);
      err.statusCode = 404;
      err.code = 'SESSION_NOT_FOUND';
      throw err;
    }

    if (session.gameStatus !== 'IN_PROGRESS') {
      const err = new Error(`La partie est terminée (${session.gameStatus}).`);
      err.statusCode = 400;
      err.code = 'SESSION_ALREADY_ENDED';
      throw err;
    }

    const currentRaw = session.questions[session.intersectionIndex];
    if (!currentRaw) {
      const err = new Error('Aucune question disponible à cette intersection.');
      err.statusCode = 404;
      err.code = 'QUESTION_NOT_FOUND';
      throw err;
    }

    return {
      sessionId: session.sessionId,
      intersectionIndex: session.intersectionIndex,
      totalIntersections: session.questions.length,
      currentLevel: currentRaw.level,
      question: this.sanitizeQuestion(currentRaw),
    };
  }

  /**
   * Valide la réponse soumise à une intersection et fait évoluer l'état de la partie
   * @param {Object} params
   * @param {string} params.sessionId
   * @param {string} params.questionId
   * @param {number|string} params.answer
   * @param {string} params.chosenDirection - 'LEFT' ou 'RIGHT'
   * @returns {Promise<Object>}
   */
  async processAnswer({ sessionId, questionId, answer, chosenDirection }) {
    const session = sessionStore.getSession(sessionId);
    if (!session) {
      const err = new Error(`Aucune session ne correspond à l'identifiant '${sessionId}'.`);
      err.statusCode = 404;
      err.code = 'SESSION_NOT_FOUND';
      throw err;
    }

    if (session.gameStatus !== 'IN_PROGRESS') {
      const err = new Error('Cette session est terminée ; aucune réponse ne peut être soumise.');
      err.statusCode = 409;
      err.code = 'SESSION_ALREADY_ENDED';
      throw err;
    }

    const currentIndex = session.intersectionIndex;
    const currentQuestion = session.questions[currentIndex];

    if (!currentQuestion) {
      const err = new Error('Aucune question active à cette intersection.');
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }

    // Vérification de cohérence questionId
    // Requête bien formée mais qui ne correspond plus à l'état de la partie : conflit.
    if (currentQuestion.id !== questionId) {
      const err = new Error(
        `Le questionId fourni (${questionId}) ne correspond pas à l'intersection active (${currentQuestion.id}).`,
      );
      err.statusCode = 409;
      err.code = 'QUESTION_MISMATCH';
      throw err;
    }

    // 1. Détection de la validité de la réponse
    let isCorrect = false;

    if (typeof answer === 'number') {
      isCorrect = answer === currentQuestion.correctAnswer;
    } else if (typeof answer === 'string') {
      const expectedChoice = currentQuestion.choices[currentQuestion.correctAnswer];
      isCorrect = Boolean(
        expectedChoice && expectedChoice.trim().toLowerCase() === answer.trim().toLowerCase(),
      );
    }

    // 2. Calcul du score et conséquences
    let newScore = session.score;
    let newErrors = session.errors;
    let pointsAwarded = 0;

    const visualFeedback = {
      signBroken: false,
      entityState: 'CALM',
      lightsOff: false,
    };

    if (isCorrect) {
      // Bonne réponse : calcul des points basé sur le niveau
      pointsAwarded = currentQuestion.points || (currentQuestion.level * 20 + 40);
      newScore = Math.min(session.scoreMax, session.score + pointsAwarded);
      visualFeedback.signBroken = false;
      visualFeedback.entityState = 'CALM';
      visualFeedback.lightsOff = false;
    } else {
      // Mauvaise réponse : compteur d'erreurs incrémenté, panneau brisé, entité énervée
      newErrors = session.errors + 1;
      visualFeedback.signBroken = true;
      visualFeedback.entityState = 'ANGRY';
      visualFeedback.lightsOff = false;
    }

    // 3. Enregistrement dans l'historique du chemin (pathHistory)
    const pathEntry = {
      intersectionIndex: currentIndex,
      questionId: currentQuestion.id,
      chosenDirection,
      isCorrect,
      level: currentQuestion.level,
      pointsEarned: pointsAwarded,
      timestamp: new Date().toISOString(),
    };
    const updatedPathHistory = [...session.pathHistory, pathEntry];

    // 4. Évaluation des conditions de fin de partie
    let nextGameStatus = 'IN_PROGRESS';
    let nextIntersectionIndex = currentIndex + 1;
    let nextQuestion = null;
    let nextDirection = chosenDirection;
    let hubSyncResult = null;

    // Défaite immédiate : 6 erreurs atteintes
    if (newErrors >= session.maxErrors) {
      nextGameStatus = 'GAME_OVER_HACK';
      visualFeedback.signBroken = true;
      visualFeedback.entityState = 'SMILING_IN_DARK';
      visualFeedback.lightsOff = true;
      nextQuestion = null;
      nextDirection = null;

      this.recordDailyResultIfRanked(session, { score: newScore, errors: newErrors });

      // Synchronisation automatique de fin de partie avec le Hub
      hubSyncResult = await hubService.sendScore({
        fsqToken: session.fsqToken,
        score: newScore,
        level: currentQuestion.level,
        durationMs: Date.now() - Date.parse(session.createdAt),
        gameStatus: nextGameStatus,
      });
    }
    // Victoire : Toutes les questions complétées avec moins de 6 erreurs
    else if (nextIntersectionIndex >= session.questions.length) {
      nextGameStatus = 'VICTORY';
      visualFeedback.signBroken = false;
      visualFeedback.entityState = 'VANISHED';
      visualFeedback.lightsOff = false;
      nextQuestion = null;
      nextDirection = null;

      this.recordDailyResultIfRanked(session, { score: newScore, errors: newErrors });

      // Synchronisation automatique de fin de partie avec le Hub
      hubSyncResult = await hubService.sendScore({
        fsqToken: session.fsqToken,
        score: newScore,
        level: currentQuestion.level,
        durationMs: Date.now() - Date.parse(session.createdAt),
        gameStatus: nextGameStatus,
      });
    }
    // Continuation du jeu
    else {
      const nextRaw = session.questions[nextIntersectionIndex];
      nextQuestion = this.sanitizeQuestion(nextRaw);
    }

    const currentLevel = nextQuestion ? nextQuestion.level : currentQuestion.level;

    // 5. Mise à jour de la session dans le store
    sessionStore.updateSession(sessionId, {
      score: newScore,
      errors: newErrors,
      intersectionIndex: nextIntersectionIndex,
      currentLevel,
      pathHistory: updatedPathHistory,
      gameStatus: nextGameStatus,
      visualFeedback,
      hubSyncResult,
    });

    // 6. Retour conforme à la spécification attendue pour le moteur graphique Python
    return {
      isCorrect,
      gameStatus: nextGameStatus,
      score: newScore,
      scoreMax: session.scoreMax,
      currentLevel,
      errors: newErrors,
      maxErrors: session.maxErrors,
      visualFeedback,
      nextDirection,
      nextQuestion,
      hubSyncResult,
    };
  }

  /**
   * Retourne l'état complet d'une session de jeu
   * @param {string} sessionId
   * @returns {Object}
   */
  getGameStatus(sessionId) {
    const session = sessionStore.getSession(sessionId);
    if (!session) {
      const err = new Error(`Aucune session ne correspond à l'identifiant '${sessionId}'.`);
      err.statusCode = 404;
      err.code = 'SESSION_NOT_FOUND';
      throw err;
    }

    return {
      sessionId: session.sessionId,
      playerId: session.playerId,
      pseudo: session.pseudo,
      gameStatus: session.gameStatus,
      currentLevel: session.currentLevel,
      intersectionIndex: session.intersectionIndex,
      totalIntersections: session.questions.length,
      score: session.score,
      scoreMax: session.scoreMax,
      errors: session.errors,
      maxErrors: session.maxErrors,
      pathHistory: session.pathHistory,
      visualFeedback: session.visualFeedback,
      hubSyncResult: session.hubSyncResult,
      mode: session.mode,
      ranked: session.ranked,
      challengeDate: session.challengeDate,
      mazeSeed: session.mazeSeed,
    };
  }

  /**
   * Enregistre le résultat au classement du jour si la session est une partie DAILY classée
   * et que le joueur n'a pas encore de résultat classé ce jour-là.
   * @param {Object} session
   * @param {{ score: number, errors: number }} finalStats
   */
  recordDailyResultIfRanked(session, { score, errors }) {
    if (session.mode !== 'DAILY' || session.ranked !== true) {
      return;
    }

    const now = new Date();
    const challengeDate = session.challengeDate || dailyLeaderboardStore.getParisDateString(now);

    dailyLeaderboardStore.recordResult(challengeDate, {
      playerId: session.playerId,
      pseudo: session.pseudo,
      score,
      errors,
      finishedAt: now.toISOString(),
    });
  }

  /**
   * Retourne le classement du défi du jour pour une date et une limite données.
   * @param {{ date: string, limit: number }} params
   * @returns {Object}
   */
  getDailyLeaderboard({ date, limit }) {
    return dailyLeaderboardStore.getLeaderboard(date, limit);
  }
}

module.exports = new GameService();
