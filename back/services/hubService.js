const config = require('../config/env');
const manifest = require('../../manifest.json');

/**
 * Service de communication avec l'API externe du Hub (FSQ Hub)
 * Respecte strictement le contrat officiel contracts/integration-v1.yaml (2 appels uniquement) :
 * 1. GET  <HUB_API_URL>/api/v1/me     (Authorization: Bearer <fsq_token>)
 * 2. POST <HUB_API_URL>/api/v1/scores (Authorization: Bearer <fsq_token> + X-Game-Key)
 *
 * Le fsq_token ne part que dans l'en-tête Authorization : jamais dans une URL ni dans les logs.
 */
class HubService {
  /**
   * Récupère le profil joueur auprès du Hub à partir du jeton fsq_token
   * @param {string} fsqToken - Jeton de session transmis par le Front
   * @returns {Promise<{playerId: string, pseudo: string, level: number}>}
   */
  async getPlayerInfo(fsqToken) {
    if (!fsqToken) {
      const err = new Error("Le champ 'fsq_token' est requis.");
      err.statusCode = 400;
      err.code = 'VALIDATION_ERROR';
      throw err;
    }

    // Mode Mock activé dans l'environnement
    if (config.mockHub) {
      console.log('[HubService] Mode MOCK actif : profil simulé');
      return {
        playerId: 'p_1',
        pseudo: 'ShadowRunner',
        level: 1,
      };
    }

    let response;
    try {
      response = await fetch(`${config.hubApiUrl}/api/v1/me`, {
        method: 'GET',
        headers: {
          'Accept': 'application/json',
          'Authorization': `Bearer ${fsqToken}`,
        },
        signal: AbortSignal.timeout(5000),
      });
    } catch (error) {
      console.error(`[HubService] Hub injoignable sur GET /api/v1/me : ${error.message}`);
      throw hubError(502, 'HUB_UNAVAILABLE', 'Le Hub est injoignable, réessayez plus tard.');
    }

    if (response.status === 401) {
      throw hubError(401, 'INVALID_TOKEN', 'Le fsq_token fourni est invalide ou expiré.');
    }

    if (response.status === 429) {
      throw hubError(429, 'HUB_RATE_LIMITED', 'Le Hub reçoit trop de requêtes, réessayez dans quelques secondes.');
    }

    if (!response.ok) {
      console.error(`[HubService] Réponse inattendue du Hub sur GET /api/v1/me : ${response.status}`);
      throw hubError(502, 'HUB_UNAVAILABLE', 'Le Hub a renvoyé une erreur, réessayez plus tard.');
    }

    const data = await response.json();

    return {
      playerId: data.playerId,
      pseudo: data.pseudo,
      level: data.level,
    };
  }

  /**
   * Envoie le score de fin de partie au Hub avec le jeton du joueur et la clé X-Game-Key
   * @param {Object} scoreData
   * @param {string} scoreData.fsqToken - Jeton du joueur, gardé dans la session
   * @param {number} scoreData.score
   * @param {number} scoreData.level - Niveau atteint dans le labyrinthe
   * @param {number} scoreData.durationMs - Durée de la partie
   * @param {string} scoreData.gameStatus - 'VICTORY' ou 'GAME_OVER_HACK' (XP du mode mock)
   * @returns {Promise<{accepted: boolean, xpGained: number}>}
   */
  async sendScore({ fsqToken, score, level, durationMs, gameStatus }) {
    const safeScore = Math.max(0, Math.min(config.scoreMax, Math.round(score)));

    // Mode Mock activé dans l'environnement
    if (config.mockHub) {
      const mockXp = gameStatus === 'VICTORY'
        ? Math.round(safeScore * 0.25) + 50
        : Math.round(safeScore * 0.10);

      console.log(`[HubService] Mode MOCK actif : envoi score simulé (Score: ${safeScore}, Niveau: ${level}, XP calculé: ${mockXp})`);
      return {
        accepted: true,
        xpGained: mockXp,
      };
    }

    try {
      const response = await fetch(`${config.hubApiUrl}/api/v1/scores`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          'Authorization': `Bearer ${fsqToken}`,
          'X-Game-Key': config.xGameKey,
        },
        body: JSON.stringify({
          // Doit correspondre au jeu pour lequel le jeton a été émis
          gameId: manifest.id,
          level,
          score: safeScore,
          durationMs: Math.max(0, Math.round(durationMs)),
        }),
        signal: AbortSignal.timeout(5000),
      });

      if (response.status !== 201) {
        console.error(`[HubService] Score refusé par le Hub sur POST /api/v1/scores : ${response.status}`);
        return { accepted: false, xpGained: 0 };
      }

      const result = await response.json();

      return {
        accepted: result.accepted === true,
        xpGained: typeof result.xpGained === 'number' ? result.xpGained : 0,
      };
    } catch (error) {
      console.error(`[HubService] Hub injoignable sur POST /api/v1/scores : ${error.message}`);

      // La partie est déjà finie : on ne bloque pas le front, on signale juste l'échec
      return {
        accepted: false,
        xpGained: 0,
      };
    }
  }
}

function hubError(statusCode, code, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

module.exports = new HubService();
