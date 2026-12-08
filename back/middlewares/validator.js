/**
 * Middlewares de validation stricte des requêtes pour l'API du jeu
 * Conformes aux schémas de contracts/openapi.yaml (additionalProperties: false, bornes, types)
 */

const { getParisDateString } = require('../models/dailyLeaderboardStore');

const ALLOWED_START_KEYS = new Set(['fsq_token', 'mode']);
const VALID_GAME_MODES = new Set(['FREE', 'DAILY']);
const ALLOWED_ANSWER_KEYS = new Set(['sessionId', 'questionId', 'answer', 'chosenDirection']);
const VALID_DIRECTIONS = new Set(['LEFT', 'RIGHT']);
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const INTEGER_REGEX = /^-?\d+$/;

function isValidCalendarDate(dateStr) {
  if (!DATE_REGEX.test(dateStr)) return false;
  const [year, month, day] = dateStr.split('-').map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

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
  // Le contrat n'exige qu'une chaîne non vide : c'est au Hub de dire si le jeton est valable (401).
  if (typeof fsq_token !== 'string' || fsq_token.length === 0) {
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

  // Une chaîne quelconque est valide : si ce n'est pas la question active, c'est un conflit (409).
  if (typeof questionId !== 'string') {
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

function validateDailyLeaderboard(req, res, next) {
  const todayParis = getParisDateString();
  const rawDate = req.query.date;
  const rawLimit = req.query.limit;

  let date = todayParis;
  if (rawDate !== undefined) {
    if (typeof rawDate !== 'string' || !isValidCalendarDate(rawDate)) {
      return sendValidationError(res, "Le paramètre 'date' doit être une date valide au format AAAA-MM-JJ.");
    }
    if (rawDate > todayParis) {
      return sendValidationError(res, "Le paramètre 'date' ne peut pas être dans le futur.");
    }
    date = rawDate;
  }

  let limit = 10;
  if (rawLimit !== undefined && rawLimit !== '') {
    if (typeof rawLimit !== 'string' || !INTEGER_REGEX.test(rawLimit)) {
      return sendValidationError(res, "Le paramètre 'limit' doit être un entier compris entre 1 et 50.");
    }
    const parsedLimit = Number(rawLimit);
    if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 50) {
      return sendValidationError(res, "Le paramètre 'limit' doit être un entier compris entre 1 et 50.");
    }
    limit = parsedLimit;
  }

  req.leaderboardQuery = { date, limit };
  next();
}

module.exports = {
  validateStart,
  validateQuestion,
  validateAnswer,
  validateSessionIdParam,
  validateDailyLeaderboard,
};

