/**
 * Middlewares de validation stricte des requêtes pour l'API du jeu
 * Conformes aux schémas de contracts/openapi.yaml (additionalProperties: false, bornes, types)
 */

const ALLOWED_START_KEYS = new Set(['fsq_token', 'mode']);
const VALID_GAME_MODES = new Set(['FREE', 'DAILY']);
const ALLOWED_ANSWER_KEYS = new Set(['sessionId', 'questionId', 'answer', 'chosenDirection']);
const VALID_DIRECTIONS = new Set(['LEFT', 'RIGHT']);

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sendValidationError(res, message) {
  return res.status(400).json({
    error: 'VALIDATION_ERROR',
    message,
  });
}

function validateStart(req, res, next) {
  if (!isPlainObject(req.body)) {
    return sendValidationError(res, 'Le corps de la requête doit être un objet JSON valide.');
  }

  const unknownKeys = Object.keys(req.body).filter((k) => !ALLOWED_START_KEYS.has(k));
  if (unknownKeys.length > 0) {
    return sendValidationError(res, `Propriété(s) non autorisée(s) : ${unknownKeys.join(', ')}.`);
  }

  const { fsq_token, mode } = req.body;
  if (typeof fsq_token !== 'string' || fsq_token.trim() === '') {
    return sendValidationError(res, "Le champ 'fsq_token' est requis sous forme de chaîne non vide.");
  }

  if (mode !== undefined && (typeof mode !== 'string' || !VALID_GAME_MODES.has(mode))) {
    return sendValidationError(res, "Le champ 'mode' doit valoir 'FREE' ou 'DAILY'.");
  }

  next();
}

function validateQuestion(req, res, next) {
  const sessionId = req.query.sessionId || req.headers['x-session-id'];
  if (!sessionId || typeof sessionId !== 'string' || sessionId.trim() === '') {
    return sendValidationError(res, "Le paramètre query '?sessionId=...' est requis.");
  }
  req.sessionId = sessionId.trim();
  next();
}

function validateAnswer(req, res, next) {
  if (!isPlainObject(req.body)) {
    return sendValidationError(res, 'Le corps de la requête doit être un objet JSON valide.');
  }

  const unknownKeys = Object.keys(req.body).filter((k) => !ALLOWED_ANSWER_KEYS.has(k));
  if (unknownKeys.length > 0) {
    return sendValidationError(res, `Propriété(s) non autorisée(s) : ${unknownKeys.join(', ')}.`);
  }

  const { sessionId, questionId, answer, chosenDirection } = req.body;

  if (typeof sessionId !== 'string' || sessionId.trim() === '') {
    return sendValidationError(res, "Le champ 'sessionId' est requis.");
  }

  if (typeof questionId !== 'string' || questionId.trim() === '') {
    return sendValidationError(res, "Le champ 'questionId' est requis.");
  }

  if (answer === undefined || answer === null) {
    return sendValidationError(res, "Le champ 'answer' est requis (index 0-3 ou texte exact du choix).");
  }

  const isValidIndex = typeof answer === 'number' && Number.isInteger(answer) && answer >= 0 && answer <= 3;
  const isValidText = typeof answer === 'string' && answer.trim().length > 0;

  if (!isValidIndex && !isValidText) {
    return sendValidationError(
      res,
      "Le champ 'answer' doit être un entier compris entre 0 et 3 ou une chaîne non vide.",
    );
  }

  if (typeof chosenDirection !== 'string' || !VALID_DIRECTIONS.has(chosenDirection)) {
    return sendValidationError(res, "Le champ 'chosenDirection' est requis et doit valoir 'LEFT' ou 'RIGHT'.");
  }

  next();
}

function validateSessionIdParam(req, res, next) {
  const { sessionId } = req.params;
  if (!sessionId || typeof sessionId !== 'string' || sessionId.trim() === '') {
    return sendValidationError(res, "Le paramètre 'sessionId' dans l'URL est requis.");
  }
  next();
}

module.exports = {
  validateStart,
  validateQuestion,
  validateAnswer,
  validateSessionIdParam,
};

