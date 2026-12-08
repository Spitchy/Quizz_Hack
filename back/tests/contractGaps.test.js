const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');

// Écarts trouvés par Schemathesis (job contract-tests) entre le back et contracts/openapi.yaml.
process.env.MOCK_HUB = 'true';
const app = require('../app');

let server;
let baseUrl;

const post = (path, body) =>
  fetch(`${baseUrl}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

describe('Conformité au contrat (écarts Schemathesis)', () => {
  before(async () => {
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  test('méthode non déclarée sur une route connue → 405 avec en-tête Allow', async () => {
    const res = await fetch(`${baseUrl}/api/game/answer`, { method: 'DELETE' });
    assert.equal(res.status, 405);
    assert.equal(res.headers.get('allow'), 'POST');
    assert.equal((await res.json()).error, 'METHOD_NOT_ALLOWED');
  });

  test('route inconnue → toujours 404', async () => {
    const res = await fetch(`${baseUrl}/api/game/inconnue`);
    assert.equal(res.status, 404);
  });

  test('classement du jour : date vide → 400 (le contrat exige une date)', async () => {
    const res = await fetch(`${baseUrl}/api/game/leaderboard/daily?date=`);
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error, 'VALIDATION_ERROR');
  });

  test("start : un jeton fait d'espaces est une chaîne non vide, c'est au Hub d'en juger", async () => {
    const res = await post('/api/game/start', { fsq_token: '   ' });
    assert.equal(res.status, 201);
  });

  test("answer : une question qui n'est pas l'active → 409 QUESTION_MISMATCH", async () => {
    const { sessionId } = await (await post('/api/game/start', { fsq_token: 'tok' })).json();
    for (const questionId of ['', 'lvl5_q2']) {
      const res = await post('/api/game/answer', { sessionId, questionId, answer: 0, chosenDirection: 'LEFT' });
      assert.equal(res.status, 409);
      assert.equal((await res.json()).error, 'QUESTION_MISMATCH');
    }
  });
});
