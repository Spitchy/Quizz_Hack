const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const Ajv = require('ajv');
const addFormats = require('ajv-formats');
const YAML = require('yaml');

// Hub simulé pour les tests, avec ou sans fichier .env (comme en CI)
process.env.MOCK_HUB = 'true';
const app = require('../app');
const gameService = require('../services/gameService');
const sessionStore = require('../models/sessionStore');

const openapiContract = YAML.parse(
  fs.readFileSync(path.resolve(__dirname, '../../contracts/openapi.yaml'), 'utf8'),
);
const ajv = new Ajv({ strict: false, allErrors: true });
addFormats(ajv);
ajv.addSchema(openapiContract, 'openapi');

function assertMatchesContract(schemaName, payload) {
  const validate = ajv.getSchema(`openapi#/components/schemas/${schemaName}`);
  assert.ok(validate, `Schéma introuvable dans contracts/openapi.yaml: ${schemaName}`);
  const valid = validate(payload);
  assert.ok(valid, `${schemaName} invalide: ${JSON.stringify(validate.errors)}`);
}

let server;
let baseUrl;

describe('Quizz_Hack API Back-end Tests', () => {
  before(async () => {
    // Démarrage sur un port dynamique pour les tests
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        const port = server.address().port;
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  test('GET /health retourne 200 et statut OK', async () => {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'OK');
    assert.ok(body.service);
  });

  test('POST /api/game/start refuse sans fsq_token (400 VALIDATION_ERROR)', async () => {
    const res = await fetch(`${baseUrl}/api/game/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.error, 'VALIDATION_ERROR');
    assert.equal(typeof body.message, 'string');
    assert.deepEqual(Object.keys(body).sort(), ['error', 'message']);
  });

  test('POST /api/game/start initialise une session complète', async () => {
    const res = await fetch(`${baseUrl}/api/game/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fsq_token: 'valid_test_token_123' }),
    });
    assert.equal(res.status, 201);
    const body = await res.json();

    assert.ok(body.sessionId);
    assert.equal(body.player.pseudo, 'ShadowRunner');
    assert.equal(body.gameState.gameStatus, 'IN_PROGRESS');
    assert.equal(body.gameState.score, 0);
    assert.equal(body.gameState.errors, 0);
    assert.equal(body.gameState.maxErrors, 6);
    assert.equal(body.gameState.scoreMax, 1000);

    // Vérifie que la réponse secrète n'est PAS exposée
    assert.ok(body.currentQuestion);
    assert.ok(body.currentQuestion.id);
    assert.ok(body.currentQuestion.text);
    assert.ok(Array.isArray(body.currentQuestion.choices));
    assert.equal(body.currentQuestion.correctAnswer, undefined);
    assert.equal(body.currentQuestion.explanation, undefined);
  });

  test('GET /api/game/question retourne la question courante', async () => {
    // 1. Start game
    const startRes = await fetch(`${baseUrl}/api/game/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fsq_token: 'tok_test_q' }),
    });
    const session = await startRes.json();

    // 2. Get current question
    const res = await fetch(`${baseUrl}/api/game/question?sessionId=${session.sessionId}`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.sessionId, session.sessionId);
    assert.equal(body.intersectionIndex, 0);
    assert.ok(body.question);
    assert.equal(body.question.correctAnswer, undefined);
  });

  test('POST /api/game/answer gère une BONNE réponse (points, direction, CALM)', async () => {
    const startRes = await fetch(`${baseUrl}/api/game/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fsq_token: 'tok_test_good_answer' }),
    });
    const session = await startRes.json();
    const q1 = session.currentQuestion;

    // Réponse correcte à la question 1 (index 1)
    const ansRes = await fetch(`${baseUrl}/api/game/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: session.sessionId,
        questionId: q1.id,
        answer: 1,
        chosenDirection: 'LEFT',
      }),
    });

    assert.equal(ansRes.status, 200);
    const result = await ansRes.json();

    assert.equal(result.isCorrect, true);
    assert.ok(result.score > 0);
    assert.equal(result.errors, 0);
    assert.equal(result.visualFeedback.signBroken, false);
    assert.equal(result.visualFeedback.entityState, 'CALM');
    assert.equal(result.visualFeedback.lightsOff, false);
    assert.equal(result.nextDirection, 'LEFT');
    assert.ok(result.nextQuestion);
  });

  test('POST /api/game/answer gère une MAUVAISE réponse (signBroken, ANGRY, errors++)', async () => {
    const startRes = await fetch(`${baseUrl}/api/game/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fsq_token: 'tok_test_wrong_answer' }),
    });
    const session = await startRes.json();
    const q1 = session.currentQuestion;

    // Mauvaise réponse (index 0 au lieu de 1)
    const ansRes = await fetch(`${baseUrl}/api/game/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: session.sessionId,
        questionId: q1.id,
        answer: 0,
        chosenDirection: 'RIGHT',
      }),
    });

    assert.equal(ansRes.status, 200);
    const result = await ansRes.json();

    assert.equal(result.isCorrect, false);
    assert.equal(result.score, 0);
    assert.equal(result.errors, 1);
    assert.equal(result.visualFeedback.signBroken, true);
    assert.equal(result.visualFeedback.entityState, 'ANGRY');
    assert.equal(result.visualFeedback.lightsOff, false);
    assert.equal(result.nextDirection, 'RIGHT');
  });

  test('Défaite : 6 mauvaises réponses déclenchent GAME_OVER_HACK et lightsOff', async () => {
    const startRes = await fetch(`${baseUrl}/api/game/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fsq_token: 'tok_test_game_over' }),
    });
    const session = await startRes.json();

    let lastResult = null;
    let currentQ = session.currentQuestion;

    // Faire 6 mauvaises réponses consécutives (index 3 est toujours faux sur les 6 premières questions)
    for (let i = 0; i < 6; i++) {
      const ansRes = await fetch(`${baseUrl}/api/game/answer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: session.sessionId,
          questionId: currentQ.id,
          answer: 3,
          chosenDirection: i % 2 === 0 ? 'LEFT' : 'RIGHT',
        }),
      });
      assert.equal(ansRes.status, 200);
      lastResult = await ansRes.json();
      currentQ = lastResult.nextQuestion;
    }

    assert.equal(lastResult.isCorrect, false);
    assert.equal(lastResult.errors, 6);
    assert.equal(lastResult.gameStatus, 'GAME_OVER_HACK');
    assert.equal(lastResult.visualFeedback.lightsOff, true);
    assert.equal(lastResult.visualFeedback.entityState, 'SMILING_IN_DARK');
    assert.equal(lastResult.visualFeedback.signBroken, true);
    assert.equal(lastResult.nextQuestion, null);
    // Vérification de la synchronisation Hub automatique
    assert.ok(lastResult.hubSyncResult);
    assert.equal(lastResult.hubSyncResult.accepted, true);
  });

  test('Victoire : Répondre à toutes les questions déclenche VICTORY et sync Hub', async () => {
    const startRes = await fetch(`${baseUrl}/api/game/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fsq_token: 'tok_test_victory' }),
    });
    const session = await startRes.json();

    // Bonnes réponses pour le dataset questions.json
    // q1: 1, q2: 1, q3: 1, q4: 1, q5: 1, q6: 1, q7: 1, q8: 0, q9: 0, q10: 2
    const correctAnswers = [1, 1, 1, 1, 1, 1, 1, 0, 0, 2];

    let lastResult = null;
    let currentQ = session.currentQuestion;

    for (let i = 0; i < 10; i++) {
      const ansRes = await fetch(`${baseUrl}/api/game/answer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: session.sessionId,
          questionId: currentQ.id,
          answer: correctAnswers[i],
          chosenDirection: 'RIGHT',
        }),
      });
      lastResult = await ansRes.json();
      currentQ = lastResult.nextQuestion;
    }

    assert.equal(lastResult.isCorrect, true);
    assert.equal(lastResult.errors, 0);
    assert.equal(lastResult.gameStatus, 'VICTORY');
    assert.equal(lastResult.score, 1000);
    assert.equal(lastResult.visualFeedback.signBroken, false);
    assert.equal(lastResult.visualFeedback.entityState, 'VANISHED');
    assert.equal(lastResult.visualFeedback.lightsOff, false);
    assert.equal(lastResult.nextQuestion, null);
    assert.ok(lastResult.hubSyncResult);
    assert.equal(lastResult.hubSyncResult.accepted, true);
    assert.ok(lastResult.hubSyncResult.xpGained > 0);
  });

  test('GET /api/game/status/:sessionId retourne l’historique et l’état du joueur', async () => {
    const startRes = await fetch(`${baseUrl}/api/game/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fsq_token: 'tok_test_status' }),
    });
    const session = await startRes.json();

    // 1 réponse
    await fetch(`${baseUrl}/api/game/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: session.sessionId,
        questionId: session.currentQuestion.id,
        answer: 1,
        chosenDirection: 'LEFT',
      }),
    });

    const statusRes = await fetch(`${baseUrl}/api/game/status/${session.sessionId}`);
    assert.equal(statusRes.status, 200);
    const statusBody = await statusRes.json();

    assert.equal(statusBody.sessionId, session.sessionId);
    assert.equal(statusBody.pseudo, 'ShadowRunner');
    assert.equal(statusBody.pathHistory.length, 1);
    assert.equal(statusBody.pathHistory[0].chosenDirection, 'LEFT');
    assert.equal(statusBody.pathHistory[0].isCorrect, true);
    assert.equal(statusBody.createdAt, undefined);
    assert.equal(statusBody.updatedAt, undefined);
  });

  test('Contrat OpenAPI : POST /api/game/answer rejette un index hors bornes (400) et une propriété inconnue', async () => {
    const startRes = await fetch(`${baseUrl}/api/game/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fsq_token: 'tok_test_bounds' }),
    });
    const session = await startRes.json();

    // Index hors bornes (999)
    const outOfBoundsRes = await fetch(`${baseUrl}/api/game/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: session.sessionId,
        questionId: session.currentQuestion.id,
        answer: 999,
        chosenDirection: 'LEFT',
      }),
    });
    assert.equal(outOfBoundsRes.status, 400);
    const outOfBoundsBody = await outOfBoundsRes.json();
    assert.equal(outOfBoundsBody.error, 'VALIDATION_ERROR');
    assert.equal(typeof outOfBoundsBody.message, 'string');

    // Propriété supplémentaire non autorisée (additionalProperties: false)
    const extraPropRes = await fetch(`${baseUrl}/api/game/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: session.sessionId,
        questionId: session.currentQuestion.id,
        answer: 1,
        chosenDirection: 'LEFT',
        extraField: true,
      }),
    });
    assert.equal(extraPropRes.status, 400);
    const extraPropBody = await extraPropRes.json();
    assert.equal(extraPropBody.error, 'VALIDATION_ERROR');
  });

  test('Contrat OpenAPI : POST /api/game/answer retourne 409 SESSION_ALREADY_ENDED quand la partie est finie', async () => {
    const startRes = await fetch(`${baseUrl}/api/game/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fsq_token: 'tok_test_409' }),
    });
    const session = await startRes.json();
    let currentQ = session.currentQuestion;

    for (let i = 0; i < 6; i++) {
      const ansRes = await fetch(`${baseUrl}/api/game/answer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: session.sessionId,
          questionId: currentQ.id,
          answer: 3,
          chosenDirection: 'LEFT',
        }),
      });
      const data = await ansRes.json();
      currentQ = data.nextQuestion;
    }

    // 7e tentative sur session terminée -> 409 Conflict
    const conflictRes = await fetch(`${baseUrl}/api/game/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: session.sessionId,
        questionId: 'lvl1_q1',
        answer: 1,
        chosenDirection: 'LEFT',
      }),
    });
    assert.equal(conflictRes.status, 409);
    const conflictBody = await conflictRes.json();
    assert.equal(conflictBody.error, 'SESSION_ALREADY_ENDED');
    assert.equal(typeof conflictBody.message, 'string');
  });

  test('Contrat OpenAPI : GET /api/game/status/:sessionId retourne 404 SESSION_NOT_FOUND pour une session inconnue', async () => {
    const res = await fetch(`${baseUrl}/api/game/status/00000000-0000-0000-0000-000000000000`);
    assert.equal(res.status, 404);
    const body = await res.json();
    assert.equal(body.error, 'SESSION_NOT_FOUND');
    assert.equal(typeof body.message, 'string');
  });

  test('GET /api/game/daily-challenge retourne le défi du jour en heure de Paris', async () => {
    const res = await fetch(`${baseUrl}/api/game/daily-challenge`);
    assert.equal(res.status, 200);
    const body = await res.json();

    assert.deepEqual(
      Object.keys(body).sort(),
      ['challengeId', 'date', 'endsAt', 'mazeSeed', 'scoreMax', 'totalIntersections'],
    );
    assert.match(body.date, /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/);
    assert.equal(body.challengeId, `daily-${body.date}`);
    assert.equal(body.mazeSeed, `guess-or-die-${body.date}`);
    assert.equal(body.totalIntersections, 10);
    assert.equal(body.scoreMax, 1000);
    assert.ok(!Number.isNaN(Date.parse(body.endsAt)));
    assertMatchesContract('DailyChallenge', body);

    // Vérification du calcul exact heure d'hiver / heure d'été / bascule à minuit Paris
    const winter = gameService.getDailyChallenge(new Date('2026-12-07T14:00:00.000Z'));
    assert.equal(winter.date, '2026-12-07');
    assert.equal(winter.challengeId, 'daily-2026-12-07');
    assert.equal(winter.mazeSeed, 'guess-or-die-2026-12-07');
    assert.equal(winter.endsAt, '2026-12-07T23:00:00.000Z');

    const summer = gameService.getDailyChallenge(new Date('2026-07-15T12:00:00.000Z'));
    assert.equal(summer.date, '2026-07-15');
    assert.equal(summer.endsAt, '2026-07-15T22:00:00.000Z');

    const afterParisMidnight = gameService.getDailyChallenge(new Date('2026-12-07T23:30:00.000Z'));
    assert.equal(afterParisMidnight.date, '2026-12-08');
    assert.equal(afterParisMidnight.endsAt, '2026-12-08T23:00:00.000Z');
  });

  test('POST /api/game/start refuse un mode invalide (400 VALIDATION_ERROR)', async () => {
    for (const invalidMode of ['WEEKLY', '', null, 123]) {
      const res = await fetch(`${baseUrl}/api/game/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fsq_token: 'tok_invalid_mode', mode: invalidMode }),
      });
      assert.equal(res.status, 400);
      const body = await res.json();
      assert.equal(body.error, 'VALIDATION_ERROR');
      assert.deepEqual(Object.keys(body).sort(), ['error', 'message']);
    }
  });

  test('POST /api/game/start en mode FREE (par défaut et explicite) et statut associé', async () => {
    const resDefault = await fetch(`${baseUrl}/api/game/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fsq_token: 'tok_free_default' }),
    });
    assert.equal(resDefault.status, 201);
    const defaultBody = await resDefault.json();

    assert.equal(defaultBody.mode, 'FREE');
    assert.equal(defaultBody.ranked, false);
    assert.equal(defaultBody.challengeDate, null);
    assert.equal(typeof defaultBody.mazeSeed, 'string');
    assert.ok(defaultBody.mazeSeed.length > 0);
    assertMatchesContract('StartGameResponse', defaultBody);

    const resExplicit = await fetch(`${baseUrl}/api/game/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fsq_token: 'tok_free_explicit', mode: 'FREE' }),
    });
    assert.equal(resExplicit.status, 201);
    const explicitBody = await resExplicit.json();

    assert.equal(explicitBody.mode, 'FREE');
    assert.equal(explicitBody.ranked, false);
    assert.equal(explicitBody.challengeDate, null);
    assert.notEqual(explicitBody.mazeSeed, defaultBody.mazeSeed);

    const statusRes = await fetch(`${baseUrl}/api/game/status/${defaultBody.sessionId}`);
    assert.equal(statusRes.status, 200);
    const statusBody = await statusRes.json();
    assert.equal(statusBody.mode, 'FREE');
    assert.equal(statusBody.ranked, false);
    assert.equal(statusBody.challengeDate, null);
    assert.equal(statusBody.mazeSeed, defaultBody.mazeSeed);
    assertMatchesContract('GameStatusResponse', statusBody);
  });

  test('POST /api/game/start en mode DAILY : graine du jour, ranked sur la 1re partie puis false, reflété dans status', async () => {
    sessionStore.sessions.clear();

    const dailyRes = await fetch(`${baseUrl}/api/game/daily-challenge`);
    const daily = await dailyRes.json();

    // Une partie FREE préalable ne doit pas consommer la tentative classée du jour
    await fetch(`${baseUrl}/api/game/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fsq_token: 'tok_free_before_daily', mode: 'FREE' }),
    });

    // 1re partie DAILY du joueur aujourd'hui -> ranked: true
    const firstDailyRes = await fetch(`${baseUrl}/api/game/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fsq_token: 'tok_daily_1', mode: 'DAILY' }),
    });
    assert.equal(firstDailyRes.status, 201);
    const firstDaily = await firstDailyRes.json();

    assert.equal(firstDaily.mode, 'DAILY');
    assert.equal(firstDaily.ranked, true);
    assert.equal(firstDaily.challengeDate, daily.date);
    assert.equal(firstDaily.mazeSeed, daily.mazeSeed);
    assertMatchesContract('StartGameResponse', firstDaily);

    // 2e partie DAILY du même joueur le même jour -> ranked: false
    const secondDailyRes = await fetch(`${baseUrl}/api/game/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fsq_token: 'tok_daily_2', mode: 'DAILY' }),
    });
    assert.equal(secondDailyRes.status, 201);
    const secondDaily = await secondDailyRes.json();

    assert.equal(secondDaily.mode, 'DAILY');
    assert.equal(secondDaily.ranked, false);
    assert.equal(secondDaily.challengeDate, daily.date);
    assert.equal(secondDaily.mazeSeed, daily.mazeSeed);

    // Vérification dans GET /api/game/status/:sessionId pour les deux sessions
    const status1 = await (await fetch(`${baseUrl}/api/game/status/${firstDaily.sessionId}`)).json();
    assert.equal(status1.mode, 'DAILY');
    assert.equal(status1.ranked, true);
    assert.equal(status1.challengeDate, daily.date);
    assert.equal(status1.mazeSeed, daily.mazeSeed);
    assertMatchesContract('GameStatusResponse', status1);

    const status2 = await (await fetch(`${baseUrl}/api/game/status/${secondDaily.sessionId}`)).json();
    assert.equal(status2.mode, 'DAILY');
    assert.equal(status2.ranked, false);
    assert.equal(status2.challengeDate, daily.date);
    assert.equal(status2.mazeSeed, daily.mazeSeed);
  });

  test('Mode DAILY : ranked est isolé par joueur et par journée (heure de Paris)', async () => {
    sessionStore.sessions.clear();

    const day1 = new Date('2026-12-07T14:00:00.000Z');
    const day2 = new Date('2026-12-08T14:00:00.000Z');

    // Un autre joueur a déjà fait sa partie classée le 2026-12-07
    sessionStore.createSession({
      fsqToken: 'tok_other',
      playerId: 'p_other',
      pseudo: 'OtherRunner',
      level: 1,
      mode: 'DAILY',
      ranked: true,
      challengeDate: '2026-12-07',
      mazeSeed: 'guess-or-die-2026-12-07',
    });

    // p_1 joue le 2026-12-07 -> ranked: true
    const p1Day1 = await gameService.startGame('tok_p1', 'DAILY', day1);
    assert.equal(p1Day1.ranked, true);
    assert.equal(p1Day1.challengeDate, '2026-12-07');
    assert.equal(p1Day1.mazeSeed, 'guess-or-die-2026-12-07');

    // p_1 rejoue le 2026-12-07 -> ranked: false
    const p1Day1Retry = await gameService.startGame('tok_p1', 'DAILY', day1);
    assert.equal(p1Day1Retry.ranked, false);

    // p_1 joue le lendemain 2026-12-08 -> ranked: true à nouveau
    const p1Day2 = await gameService.startGame('tok_p1', 'DAILY', day2);
    assert.equal(p1Day2.ranked, true);
    assert.equal(p1Day2.challengeDate, '2026-12-08');
    assert.equal(p1Day2.mazeSeed, 'guess-or-die-2026-12-08');
  });
});
