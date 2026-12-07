const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

process.env.MOCK_HUB = 'true';
const app = require('../app');
const sessionStore = require('../models/sessionStore');
const dailyLeaderboardStore = require('../models/dailyLeaderboardStore');
const gameService = require('../services/gameService');

const CORRECT_ANSWERS = [1, 1, 1, 1, 1, 1, 1, 0, 0, 2];

let server;
let baseUrl;

function createDailySession({ playerId, pseudo, mode = 'DAILY', ranked = true, challengeDate }) {
  const questions = gameService.buildMazeQuestions();
  const session = sessionStore.createSession({
    fsqToken: `tok_${playerId}`,
    playerId,
    pseudo,
    level: 1,
    scoreMax: 1000,
    maxErrors: 6,
    questions,
  });
  return sessionStore.updateSession(session.sessionId, {
    mode,
    ranked,
    challengeDate,
  });
}

async function finishSessionWithVictory(session) {
  let currentQ = session.questions[0];
  let lastResult = null;
  for (let i = 0; i < session.questions.length; i++) {
    const res = await fetch(`${baseUrl}/api/game/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: session.sessionId,
        questionId: currentQ.id,
        answer: CORRECT_ANSWERS[i],
        chosenDirection: 'LEFT',
      }),
    });
    assert.equal(res.status, 200);
    lastResult = await res.json();
    currentQ = lastResult.nextQuestion;
  }
  return lastResult;
}

async function finishSessionWithDefeat(session) {
  let currentQ = session.questions[0];
  let lastResult = null;
  for (let i = 0; i < 6; i++) {
    const res = await fetch(`${baseUrl}/api/game/answer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: session.sessionId,
        questionId: currentQ.id,
        answer: 3, // Toujours faux sur les 6 premières questions
        chosenDirection: 'RIGHT',
      }),
    });
    assert.equal(res.status, 200);
    lastResult = await res.json();
    currentQ = lastResult.nextQuestion;
  }
  return lastResult;
}

describe('Daily Challenge — Record results & Daily leaderboard', () => {
  before(async () => {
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

  beforeEach(() => {
    dailyLeaderboardStore.clear();
  });

  test('submitAnswer enregistre une victoire DAILY ranked:true dans le classement du jour', async () => {
    const today = dailyLeaderboardStore.getParisDateString();
    const session = createDailySession({
      playerId: 'p_win',
      pseudo: 'Alice',
      mode: 'DAILY',
      ranked: true,
      challengeDate: today,
    });

    const endResult = await finishSessionWithVictory(session);
    assert.equal(endResult.gameStatus, 'VICTORY');

    const res = await fetch(`${baseUrl}/api/game/leaderboard/daily`);
    assert.equal(res.status, 200);
    const body = await res.json();

    assert.deepEqual(Object.keys(body).sort(), ['challengeId', 'date', 'entries', 'totalPlayers']);
    assert.equal(body.challengeId, `daily-${today}`);
    assert.equal(body.date, today);
    assert.equal(body.totalPlayers, 1);
    assert.equal(body.entries.length, 1);
    assert.deepEqual(Object.keys(body.entries[0]).sort(), [
      'errors',
      'finishedAt',
      'playerId',
      'pseudo',
      'rank',
      'score',
    ]);
    assert.equal(body.entries[0].rank, 1);
    assert.equal(body.entries[0].playerId, 'p_win');
    assert.equal(body.entries[0].pseudo, 'Alice');
    assert.equal(body.entries[0].score, 1000);
    assert.equal(body.entries[0].errors, 0);
    assert.ok(!Number.isNaN(Date.parse(body.entries[0].finishedAt)));
  });

  test('submitAnswer enregistre aussi une défaite DAILY ranked:true', async () => {
    const today = dailyLeaderboardStore.getParisDateString();
    const session = createDailySession({
      playerId: 'p_lose',
      pseudo: 'Bob',
      mode: 'DAILY',
      ranked: true,
      challengeDate: today,
    });

    const endResult = await finishSessionWithDefeat(session);
    assert.equal(endResult.gameStatus, 'GAME_OVER_HACK');

    const res = await fetch(`${baseUrl}/api/game/leaderboard/daily?date=${today}`);
    assert.equal(res.status, 200);
    const body = await res.json();

    assert.equal(body.totalPlayers, 1);
    assert.equal(body.entries[0].playerId, 'p_lose');
    assert.equal(body.entries[0].pseudo, 'Bob');
    assert.equal(body.entries[0].score, 0);
    assert.equal(body.entries[0].errors, 6);
  });

  test('submitAnswer n’enregistre ni une partie FREE ni une partie DAILY ranked:false', async () => {
    const today = dailyLeaderboardStore.getParisDateString();

    const freeSession = createDailySession({
      playerId: 'p_free',
      pseudo: 'FreePlayer',
      mode: 'FREE',
      ranked: false,
      challengeDate: null,
    });
    const unrankedDaily = createDailySession({
      playerId: 'p_unranked',
      pseudo: 'PracticePlayer',
      mode: 'DAILY',
      ranked: false,
      challengeDate: today,
    });

    await finishSessionWithVictory(freeSession);
    await finishSessionWithVictory(unrankedDaily);

    const res = await fetch(`${baseUrl}/api/game/leaderboard/daily?date=${today}`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.totalPlayers, 0);
    assert.deepEqual(body.entries, []);
  });

  test('deux parties DAILY ranked:true en parallèle : seul le premier résultat terminé est conservé', async () => {
    const today = dailyLeaderboardStore.getParisDateString();
    const firstGame = createDailySession({
      playerId: 'p_double',
      pseudo: 'DoubleRunner',
      mode: 'DAILY',
      ranked: true,
      challengeDate: today,
    });
    const secondGame = createDailySession({
      playerId: 'p_double',
      pseudo: 'DoubleRunner',
      mode: 'DAILY',
      ranked: true,
      challengeDate: today,
    });

    // La première partie se termine en défaite (score 0, 6 erreurs)
    await finishSessionWithDefeat(firstGame);
    // La seconde partie (lancée en parallèle) se termine en victoire (score 1000, 0 erreur)
    await finishSessionWithVictory(secondGame);

    const res = await fetch(`${baseUrl}/api/game/leaderboard/daily?date=${today}`);
    assert.equal(res.status, 200);
    const body = await res.json();

    assert.equal(body.totalPlayers, 1);
    assert.equal(body.entries.length, 1);
    assert.equal(body.entries[0].score, 0);
    assert.equal(body.entries[0].errors, 6);
  });

  test('GET /api/game/leaderboard/daily trie par score DESC, erreurs ASC, puis finishedAt ASC et respecte limit + totalPlayers', async () => {
    const date = '2026-12-01';

    dailyLeaderboardStore.recordResult(date, {
      playerId: 'p_late',
      pseudo: 'LateTie',
      score: 600,
      errors: 2,
      finishedAt: '2026-12-01T12:30:00.000Z',
    });
    dailyLeaderboardStore.recordResult(date, {
      playerId: 'p_early',
      pseudo: 'EarlyTie',
      score: 600,
      errors: 2,
      finishedAt: '2026-12-01T10:00:00.000Z',
    });
    dailyLeaderboardStore.recordResult(date, {
      playerId: 'p_less_err',
      pseudo: 'LessErrors',
      score: 600,
      errors: 1,
      finishedAt: '2026-12-01T15:00:00.000Z',
    });
    dailyLeaderboardStore.recordResult(date, {
      playerId: 'p_top',
      pseudo: 'TopScore',
      score: 900,
      errors: 4,
      finishedAt: '2026-12-01T18:00:00.000Z',
    });

    const res = await fetch(`${baseUrl}/api/game/leaderboard/daily?date=${date}&limit=3`);
    assert.equal(res.status, 200);
    const body = await res.json();

    assert.equal(body.challengeId, `daily-${date}`);
    assert.equal(body.date, date);
    assert.equal(body.totalPlayers, 4);
    assert.equal(body.entries.length, 3);
    assert.deepEqual(
      body.entries.map((e) => ({ rank: e.rank, playerId: e.playerId })),
      [
        { rank: 1, playerId: 'p_top' },
        { rank: 2, playerId: 'p_less_err' },
        { rank: 3, playerId: 'p_early' },
      ],
    );
  });

  test('GET /api/game/leaderboard/daily renvoie 400 pour une date future ou invalide', async () => {
    const futureRes = await fetch(`${baseUrl}/api/game/leaderboard/daily?date=2099-01-01`);
    assert.equal(futureRes.status, 400);
    const futureBody = await futureRes.json();
    assert.equal(futureBody.error, 'VALIDATION_ERROR');
    assert.equal(typeof futureBody.message, 'string');

    const badDateRes = await fetch(`${baseUrl}/api/game/leaderboard/daily?date=2026-02-30`);
    assert.equal(badDateRes.status, 400);
    const badDateBody = await badDateRes.json();
    assert.equal(badDateBody.error, 'VALIDATION_ERROR');

    const malformedRes = await fetch(`${baseUrl}/api/game/leaderboard/daily?date=07-12-2026`);
    assert.equal(malformedRes.status, 400);
  });

  test('GET /api/game/leaderboard/daily renvoie 400 pour une limit hors 1-50 ou invalide', async () => {
    for (const badLimit of ['0', '-5', '51', 'abc', '10.5']) {
      const res = await fetch(`${baseUrl}/api/game/leaderboard/daily?limit=${badLimit}`);
      assert.equal(res.status, 400, `limit=${badLimit} doit renvoyer 400`);
      const body = await res.json();
      assert.equal(body.error, 'VALIDATION_ERROR');
      assert.deepEqual(Object.keys(body).sort(), ['error', 'message']);
    }
  });
});
