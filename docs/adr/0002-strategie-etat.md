# 0002 · Stratégie de gestion d'état et autorité du serveur

- Statut : accepté (17/11/2026)
- Décideurs : sous-groupe back et sous-groupe front

## Contexte

Dans Quizz_Hack, le joueur explore un labyrinthe 3D et répond à 10 questions de cybersécurité réparties sur 5 niveaux de difficulté. Une mauvaise réponse brise le panneau et énerve l'entité ; 6 erreurs déclenchent la défaite (`GAME_OVER_HACK`) et 10 intersections franchies déclenchent la victoire (`VICTORY`), suivie de la synchronisation du score avec le **FSQ Hub**.

Pour éviter toute triche côté client et éviter le piège d'une double source de vérité entre le front et le back, nous devons classer chaque donnée selon sa nature (**Serveur**, **URL**, **Global client**, **Local**) et définir qui fait autorité.

## Décision

### 1. Classification des données du jeu

| Donnée | Nature d'état | Qui fait autorité (Propriétaire) | Emplacement / Outil |
| --- | --- | --- | --- |
| Profil joueur (`playerId`, `pseudo`, `level`) | **Serveur** | FSQ Hub via le Back (`hubService`) | Session en mémoire (`back/models/sessionStore.js`) |
| Séquence de questions et bonnes réponses (`correctAnswer`) | **Serveur (secret)** | Back (`gameService`) | `back/data/questions.json` (filtré par `sanitizeQuestion`, jamais exposé au client) |
| Score, compteur d'erreurs, niveau courant, statut (`IN_PROGRESS`, `VICTORY`, `GAME_OVER_HACK`) | **Serveur** | Back (`gameService` + `sessionStore`) | Retourné par `startGame`, `submitAnswer`, `getGameStatus` |
| Conséquences visuelles d'une réponse (`visualFeedback` : `signBroken`, `entityState`, `lightsOff`) | **Serveur** | Back (`gameService`) | Calculé par le back et appliqué tel quel par le moteur 3D |
| Historique du parcours (`pathHistory`) et synchronisation Hub (`hubSyncResult`) | **Serveur** | Back (`sessionStore` + `hubService`) | Consultable via `GET /api/game/status/:sessionId` |
| Jeton d'entrée (`?fsq_token=...`) et options de test (`?maze=corridor`) | **URL** | Utilisateur / Hub | `URLSearchParams` lu au démarrage |
| Réglages audio (volume, muet `[M]`) et `sessionId` actif pour reprise | **Global client (persisté)** | Application front | `localStorage` / `sessionStorage` côté navigateur |
| Position 3D de la caméra, animation en cours, ouverture du panneau (`[E]`) ou du dossier médical | **Local** | Composants React / Scène Three.js | `useState` / `useRef` dans les composants de scène |

### 2. Règles d'architecture côté Back et Front

1. **Le serveur fait autorité sur les règles métier** : le client n'évalue jamais si une réponse est bonne ou mauvaise et ne calcule jamais le score. Il envoie uniquement l'intention du joueur (`POST /api/game/answer` avec `{ sessionId, questionId, answer, chosenDirection }`) et applique l'état renvoyé par le serveur.
2. **Sécurité des réponses** : `gameService.sanitizeQuestion()` retire systématiquement `correctAnswer`, `points` et `explanation` avant tout envoi HTTP.
3. **Reconnexion / Rechargement** : seul `sessionId` est mémorisé côté client (`sessionStorage`). En cas de rechargement de la page, le client réinterroge un instantané complet auprès du serveur via `GET /api/game/status/:sessionId` et `GET /api/game/question?sessionId=...`.
4. **Verrouillage des parties terminées** : toute soumission de réponse sur une session dont le statut n'est plus `IN_PROGRESS` est refusée par le back avec le code HTTP `409 Conflict` (`SESSION_ALREADY_ENDED`).

## Conséquences

- `+` Aucune triche possible via l'inspecteur réseau : les bonnes réponses ne transitent jamais sur le réseau.
- `+` Une seule source de vérité pour le score, les erreurs et le `visualFeedback` : le moteur 3D reste un pur moteur de rendu de l'état serveur.
- `+` Reprise de session fiable au rechargement de l'onglet grâce aux endpoints `getGameStatus` et `getCurrentQuestion`.
- `-` Le stockage en mémoire (`Map` dans `sessionStore.js`) suffit pour le Sprint 1 et une instance unique, mais perd les sessions en cas de redémarrage du processus Node.js (remplaçable par Redis ou SQLite sans toucher au contrôleur).

## Alternatives écartées

- **Calcul du score et vérification des réponses côté Front** : écarté car le contrat impose que le serveur soit la source de vérité et que le `POST /api/v1/scores` vers le Hub soit signé par le back avec `X-Game-Key`.
- **Store global client dupliquant tout l'état serveur (Redux / Zustand global pour le quiz)** : écarté pour éviter les problèmes d'invalidation et de désynchronisation avec le serveur.
