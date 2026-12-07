const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const config = require('../config/env');
const hubService = require('../services/hubService');

// Faux Hub local : enregistre les requêtes reçues et répond ce que chaque test demande
let hub;
let requests;
let replies;

function reply(path, status, body) {
  replies[path] = { status, body };
}

describe('HubService face à un vrai Hub (MOCK_HUB=false)', () => {
  before(async () => {
    hub = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (chunk) => { raw += chunk; });
      req.on('end', () => {
        requests.push({ method: req.method, url: req.url, headers: req.headers, body: raw ? JSON.parse(raw) : null });
        const { status, body } = replies[req.url] || { status: 404, body: {} };
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(body));
      });
    });
    await new Promise((resolve) => hub.listen(0, '127.0.0.1', resolve));
    config.mockHub = false;
    config.hubApiUrl = `http://127.0.0.1:${hub.address().port}`;
    config.xGameKey = 'cle_de_test';
  });

  after(async () => {
    await new Promise((resolve) => hub.close(resolve));
  });

  beforeEach(() => {
    requests = [];
    replies = {};
  });

  test('GET /api/v1/me envoie le jeton en Bearer, jamais dans l’URL', async () => {
    reply('/api/v1/me', 200, { playerId: 'p_42', pseudo: 'sandbox', level: 1 });

    const player = await hubService.getPlayerInfo('jeton_joueur');

    assert.deepEqual(player, { playerId: 'p_42', pseudo: 'sandbox', level: 1 });
    assert.equal(requests[0].method, 'GET');
    assert.equal(requests[0].url, '/api/v1/me');
    assert.equal(requests[0].headers.authorization, 'Bearer jeton_joueur');
  });

  test('GET /api/v1/me : 401 du Hub devient INVALID_TOKEN', async () => {
    reply('/api/v1/me', 401, { error: { code: 'INVALID_TOKEN', message: 'Le jeton est invalide ou a expiré' } });

    await assert.rejects(hubService.getPlayerInfo('jeton_expire'), { statusCode: 401, code: 'INVALID_TOKEN' });
  });

  test('GET /api/v1/me : 429 du Hub devient HUB_RATE_LIMITED', async () => {
    reply('/api/v1/me', 429, { error: { code: 'RATE_LIMITED', message: 'Plus de 60 requêtes par minute' } });

    await assert.rejects(hubService.getPlayerInfo('jeton_joueur'), { statusCode: 429, code: 'HUB_RATE_LIMITED' });
  });

  test('GET /api/v1/me : Hub en erreur, pas de joueur inventé', async () => {
    reply('/api/v1/me', 500, { error: 'INTERNAL_ERROR', message: 'Panne.' });

    await assert.rejects(hubService.getPlayerInfo('jeton_joueur'), { statusCode: 502, code: 'HUB_UNAVAILABLE' });
  });

  test('POST /api/v1/scores envoie le jeton, la clé et le score', async () => {
    reply('/api/v1/scores', 201, { accepted: true, xpGained: 0 });

    const result = await hubService.sendScore({ fsqToken: 'jeton_joueur', score: 320, level: 3, durationMs: 94000, gameStatus: 'VICTORY' });

    assert.deepEqual(result, { accepted: true, xpGained: 0 });
    assert.equal(requests[0].method, 'POST');
    assert.equal(requests[0].headers.authorization, 'Bearer jeton_joueur');
    assert.equal(requests[0].headers['x-game-key'], 'cle_de_test');
    // gameId doit correspondre au jeu pour lequel le jeton a été émis (id du manifeste)
    assert.deepEqual(requests[0].body, { gameId: 'guess-or-die', level: 3, score: 320, durationMs: 94000 });
  });

  test('POST /api/v1/scores : refus du Hub, la partie se termine quand même', async () => {
    reply('/api/v1/scores', 403, { error: { code: 'INVALID_GAME_KEY', message: 'Clé de jeu absente ou invalide pour ce jeu' } });

    const result = await hubService.sendScore({ fsqToken: 'jeton_joueur', score: 100, level: 1, durationMs: 1000, gameStatus: 'GAME_OVER_HACK' });

    assert.deepEqual(result, { accepted: false, xpGained: 0 });
  });
});
