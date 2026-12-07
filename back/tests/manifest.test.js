const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const Ajv = require('ajv');
const addFormats = require('ajv-formats');
const YAML = require('yaml');
const app = require('../app');

// Schéma Manifest du contrat d'intégration avec le Hub
const contract = YAML.parse(
  fs.readFileSync(path.resolve(__dirname, '../../contracts/integration-v1.yaml'), 'utf8'),
);
const ajv = new Ajv({ allErrors: true, strict: false });
addFormats(ajv);
const validateManifest = ajv.compile(contract.components.schemas.Manifest);

let server;
let baseUrl;

describe('Manifeste du jeu (GET /fsq-manifest.json)', () => {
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

  test('est servi en JSON et respecte le schéma Manifest', async () => {
    const res = await fetch(`${baseUrl}/fsq-manifest.json`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /application\/json/);

    const body = await res.json();
    const valid = validateManifest(body);
    assert.ok(valid, JSON.stringify(validateManifest.errors));
    assert.equal(body.contractVersion, '1.0');
  });

  test('déclare autant de niveaux que la banque de questions', async () => {
    const body = await (await fetch(`${baseUrl}/fsq-manifest.json`)).json();
    const questions = require('../data/questions.json');
    assert.equal(body.levels, new Set(questions.map((q) => q.level)).size);
  });
});
