const express = require('express');
const cors = require('cors');
const gameRoutes = require('./routes/gameRoutes');
const { errorHandler, methodNotAllowedHandler, notFoundHandler } = require('./middlewares/errorHandler');
const manifest = require('../manifest.json');

const app = express();

// Middlewares globaux
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Route de santé / statut API
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'OK',
    service: 'Quizz_Hack Back-End Game API',
    timestamp: new Date().toISOString(),
  });
});

// Manifeste lu par le Hub (schéma Manifest de contracts/integration-v1.yaml)
app.get('/fsq-manifest.json', (req, res) => {
  res.status(200).json(manifest);
});

// Montage des routes du jeu
app.use('/api/game', gameRoutes);

// Route connue mais méthode non déclarée au contrat : 405, sinon 404
app.use(methodNotAllowedHandler);
app.use(notFoundHandler);

// Gestionnaire d'erreurs centralisé
app.use(errorHandler);

module.exports = app;
