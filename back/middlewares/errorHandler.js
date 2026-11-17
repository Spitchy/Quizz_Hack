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
  notFoundHandler,
};

