const DEFAULT_CODE_BY_STATUS = {
  400: 'VALIDATION_ERROR',
  401: 'INVALID_TOKEN',
  404: 'SESSION_NOT_FOUND',
  409: 'SESSION_ALREADY_ENDED',
  500: 'INTERNAL_ERROR',
};

/**
 * Middleware centralisé de gestion des erreurs
 * Conforme au schéma Error de contracts/openapi.yaml ({ error, message }, additionalProperties: false)
 */
function errorHandler(err, req, res, next) {
  const statusCode = err.statusCode || err.status || 500;
  const code = err.code || DEFAULT_CODE_BY_STATUS[statusCode] || `HTTP_${statusCode}`;
  const message = err.message || 'Erreur interne du serveur de jeu';

  if (statusCode >= 500) {
    console.error(`[ErrorHandler] ${req.method} ${req.originalUrl} - ${err.stack || err.message}`);
  } else {
    console.warn(`[ErrorHandler] ${req.method} ${req.originalUrl} (${statusCode} ${code}) - ${message}`);
  }

  res.status(statusCode).json({
    error: code,
    message,
  });
}

/** Méthodes déclarées dans contracts/openapi.yaml, par route. */
const ALLOWED_METHODS = [
  [/^\/health$/, 'GET'],
  [/^\/fsq-manifest\.json$/, 'GET'],
  [/^\/api\/game\/daily-challenge$/, 'GET'],
  [/^\/api\/game\/leaderboard\/daily$/, 'GET'],
  [/^\/api\/game\/start$/, 'POST'],
  [/^\/api\/game\/question$/, 'GET'],
  [/^\/api\/game\/answer$/, 'POST'],
  [/^\/api\/game\/status\/[^/]+$/, 'GET'],
];

/**
 * Middleware 405 : la route existe, mais pas avec cette méthode (en-tête Allow obligatoire)
 */
function methodNotAllowedHandler(req, res, next) {
  const match = ALLOWED_METHODS.find(([pattern]) => pattern.test(req.path));
  if (!match) return next();
  res.set('Allow', match[1]);
  res.status(405).json({
    error: 'METHOD_NOT_ALLOWED',
    message: `Méthode ${req.method} non autorisée sur ${req.path} (attendu : ${match[1]}).`,
  });
}

/**
 * Middleware 404 pour les routes non trouvées
 */
function notFoundHandler(req, res) {
  res.status(404).json({
    error: 'NOT_FOUND',
    message: `Route introuvable: ${req.method} ${req.originalUrl}`,
  });
}

module.exports = {
  errorHandler,
  methodNotAllowedHandler,
  notFoundHandler,
};

