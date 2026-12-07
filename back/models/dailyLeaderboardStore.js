/**
 * Stockage en mémoire du classement du défi du jour (Daily Challenge).
 * Une entrée max par joueur et par jour : seule la première partie DAILY classée
 * terminée par un joueur dans la journée est conservée.
 */

const PARIS_TIMEZONE = 'Europe/Paris';

/**
 * Retourne la date au format AAAA-MM-JJ dans le fuseau horaire de Paris.
 * @param {Date} [date]
 * @returns {string}
 */
function getParisDateString(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: PARIS_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year').value;
  const month = parts.find((p) => p.type === 'month').value;
  const day = parts.find((p) => p.type === 'day').value;

  return `${year}-${month}-${day}`;
}

class DailyLeaderboardStore {
  constructor() {
    // Map<dateString, Map<playerId, { playerId, pseudo, score, errors, finishedAt }>>
    this.resultsByDate = new Map();
  }

  /**
   * Indique si le joueur possède déjà un résultat classé pour un jour donné.
   * @param {string} date - Format AAAA-MM-JJ
   * @param {string} playerId
   * @returns {boolean}
   */
  hasResult(date, playerId) {
    const dayMap = this.resultsByDate.get(date);
    return Boolean(dayMap && dayMap.has(playerId));
  }

  /**
   * Enregistre le résultat classé d'un joueur pour un jour donné, uniquement s'il
   * n'a pas encore de résultat classé ce jour-là (protège contre deux parties en parallèle).
   * @param {string} date - Format AAAA-MM-JJ
   * @param {{ playerId: string, pseudo: string, score: number, errors: number, finishedAt: string }} result
   * @returns {boolean} true si enregistré, false si le joueur avait déjà un résultat ce jour-là
   */
  recordResult(date, result) {
    let dayMap = this.resultsByDate.get(date);
    if (!dayMap) {
      dayMap = new Map();
      this.resultsByDate.set(date, dayMap);
    }

    if (dayMap.has(result.playerId)) {
      return false;
    }

    dayMap.set(result.playerId, {
      playerId: result.playerId,
      pseudo: result.pseudo,
      score: result.score,
      errors: result.errors,
      finishedAt: result.finishedAt,
    });
    return true;
  }

  /**
   * Retourne le classement trié d'une journée donnée, conforme au schéma DailyLeaderboard.
   * Tri : score décroissant, puis erreurs croissantes, puis finishedAt le plus tôt.
   * @param {string} date - Format AAAA-MM-JJ
   * @param {number} [limit=10] - Nombre max d'entrées renvoyées (1 à 50)
   * @returns {{ challengeId: string, date: string, totalPlayers: number, entries: Array<Object> }}
   */
  getLeaderboard(date, limit = 10) {
    const dayMap = this.resultsByDate.get(date);
    const allResults = dayMap ? Array.from(dayMap.values()) : [];

    allResults.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.errors !== b.errors) return a.errors - b.errors;
      const timeDiff = Date.parse(a.finishedAt) - Date.parse(b.finishedAt);
      if (timeDiff !== 0) return timeDiff;
      return a.finishedAt.localeCompare(b.finishedAt);
    });

    const entries = allResults.slice(0, limit).map((entry, index) => ({
      rank: index + 1,
      playerId: entry.playerId,
      pseudo: entry.pseudo,
      score: entry.score,
      errors: entry.errors,
      finishedAt: entry.finishedAt,
    }));

    return {
      challengeId: `daily-${date}`,
      date,
      totalPlayers: allResults.length,
      entries,
    };
  }

  /**
   * Vide les résultats enregistrés (utile pour isoler les tests).
   */
  clear() {
    this.resultsByDate.clear();
  }
}

const store = new DailyLeaderboardStore();
store.getParisDateString = getParisDateString;

module.exports = store;
