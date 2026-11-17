# Sprint 1 · Backlog & Découpage des Tickets (Front / Back)

- **Objectif du Sprint 1** : Le jeu jouable de bout en bout en local (du lancement avec `fsq_token` jusqu'à la victoire ou la défaite), avec le Front branché sur le vrai Back.
- **Contrat de référence** : [`contracts/openapi.yaml`](../contracts/openapi.yaml)

---

## Définition de « Terminé » (*Definition of Done — DoD*)

Un ticket (Front, Back ou Transverse) n'est considéré comme **Terminé** que si les 4 conditions suivantes sont réunies :
1. **Contrat à jour** : La route, ses paramètres, ses schémas de requête/réponse (`additionalProperties: false`, bornes, `nullable`/`oneOf`) et ses codes HTTP correspondent exactement à `contracts/openapi.yaml` (validé par Spectral et `npm run gen:api`).
2. **Testé** :
   - Côté Back : couvert par un test d'intégration dans `back/tests/game.test.js` (`npm --prefix back test` au vert).
   - Côté Front : couvert par les tests Vitest (`npm --prefix front test` et `npm --prefix front run typecheck` au vert).
3. **Relu** : Pull Request relue et approuvée par au moins un autre membre de l'équipe (idéalement croisé Front/Back si le ticket touche à la jointure API).
4. **Vérifié de bout en bout** : Testé localement avec `VITE_API_MOCK=false` sans erreur dans la console ni écart de schéma.

---

## Tableau récapitulatif du Backlog (Sprint 1)

| ID | Titre du ticket | Étiquette (`label`) | `operationId` associé | Dépend de | Statut |
| --- | --- | --- | --- | --- | --- |
| **BACK-01** | Supervision et route de santé de l'API | `back` | `getHealth` | — | ✅ Terminé |
| **BACK-02** | Identification joueur Hub (`GET /api/v1/me`) et création de session | `back` | `startGame` | — | ✅ Terminé |
| **BACK-03** | Consultation de la question à l'intersection active (avec `sanitizeQuestion`) | `back` | `getCurrentQuestion` | `BACK-02` | ✅ Terminé |
| **BACK-04** | Validation d'une réponse, calcul du score/erreurs, `visualFeedback` et synchro Hub (`POST /api/v1/scores`) | `back` | `submitAnswer` | `BACK-02`, `BACK-03` | ✅ Terminé |
| **BACK-05** | Statut complet de la session et historique du parcours (`pathHistory`) | `back` | `getGameStatus` | `BACK-02` | ✅ Terminé |
| **BACK-06** | Validation stricte des payloads (`additionalProperties: false`, bornes `0..3`) et erreurs normalisées (`{ error, message }`, `409`) | `back` | `startGame`, `getCurrentQuestion`, `submitAnswer`, `getGameStatus` | `BACK-01` à `BACK-05` | ✅ Terminé |
| **FRONT-01** | Client HTTP typé depuis `openapi.yaml` et bascule Mock / Vrai Back | `front` | `getHealth`, `startGame`, `getCurrentQuestion`, `submitAnswer`, `getGameStatus` | `BACK-01` | ✅ Terminé |
| **FRONT-02** | Écran-titre, lecture de `?fsq_token=` et démarrage d'une partie | `front` | `startGame` | `BACK-02` (`startGame`) | ✅ Terminé |
| **FRONT-03** | Reprise d'une session existante au rechargement de l'onglet | `front` | `getGameStatus`, `getCurrentQuestion` | `BACK-05` (`getGameStatus`), `BACK-03` (`getCurrentQuestion`) | ✅ Terminé |
| **FRONT-04** | Lecture du panneau d'une entité (`[E]`), soumission d'un choix (`[1]`–`[4]`) et rendu du `visualFeedback` | `front` | `submitAnswer` | `BACK-04` (`submitAnswer`) | ✅ Terminé |
| **FRONT-05** | Écrans de fin de partie (`VICTORY` / `GAME_OVER_HACK`) et affichage du résultat de synchro Hub (`xpGained`) | `front` | `submitAnswer`, `getGameStatus` | `BACK-04` (`submitAnswer`), `BACK-05` (`getGameStatus`) | ✅ Terminé |
| **DOC-01** | Rédaction de l'ADR 0001 « Stack retenue » et de l'ADR 0002 « Stratégie d'état » | `docs` / `architecture` | — | — | ✅ Terminé |

---

## Détail des Tickets (prêts à copier dans GitHub Issues / GitHub Projects)

### 🟦 Tickets Back (`label: back`)

#### `[BACK-01]` Implémenter l'endpoint de santé du service (`getHealth`)
- **Étiquette** : `back`
- **Opération du contrat** : `getHealth` (`GET /health`)
- **Dépendances** : Aucune
- **Description** :
  Exposer `GET /health` retournant `200 OK` avec `{ status: "OK", service: "Quizz_Hack Back-End Game API", timestamp: "<ISO-8601>" }`.
- **Critères d'acceptation** :
  - Respecte le schéma `HealthStatus` (`additionalProperties: false`).
  - Testé dans `back/tests/game.test.js`.

#### `[BACK-02]` Démarrer une session de jeu et identifier le joueur auprès du Hub (`startGame`)
- **Étiquette** : `back`
- **Opération du contrat** : `startGame` (`POST /api/game/start`)
- **Dépendances** : Aucune
- **Description** :
  Valider `fsq_token`, interroger le Hub (`GET /api/v1/me` ou profil simulé si `MOCK_HUB=true`), générer la séquence de questions ordonnée par niveau dans `sessionStore` et renvoyer l'état initial (`201 Created`).
- **Critères d'acceptation** :
  - Refuse une requête sans `fsq_token` ou avec propriétés inconnues en `400 VALIDATION_ERROR`.
  - Retourne `401 INVALID_TOKEN` si le Hub rejette le jeton.
  - Ne divulgue jamais `correctAnswer` ni `explanation` dans `currentQuestion`.

#### `[BACK-03]` Récupérer la question de l'intersection active (`getCurrentQuestion`)
- **Étiquette** : `back`
- **Opération du contrat** : `getCurrentQuestion` (`GET /api/game/question?sessionId=...`)
- **Dépendances** : `BACK-02` (`startGame`)
- **Description** :
  Permettre au client de réinterroger la question courante d'une session en cours (après rechargement du moteur 3D).
- **Critères d'acceptation** :
  - Retourne `200 OK` conforme à `CurrentQuestionResponse`.
  - Retourne `400 VALIDATION_ERROR` si `sessionId` manque ou `400 SESSION_ALREADY_ENDED` si la session est terminée.
  - Retourne `404 SESSION_NOT_FOUND` si la session n'existe pas.

#### `[BACK-04]` Valider une réponse, faire évoluer le jeu et synchroniser le score avec le Hub (`submitAnswer`)
- **Étiquette** : `back`
- **Opération du contrat** : `submitAnswer` (`POST /api/game/answer`)
- **Dépendances** : `BACK-02` (`startGame`), `BACK-03` (`getCurrentQuestion`)
- **Description** :
  Vérifier la réponse (`answer` index `0..3` ou texte exact) pour `questionId`, mettre à jour le score (+60 à +140 selon le niveau) ou le compteur d'erreurs (+1), calculer `visualFeedback` (`CALM`, `ANGRY`, `SMILING_IN_DARK`, `VANISHED`), enregistrer l'étape dans `pathHistory`, et synchroniser le score avec le Hub (`POST /api/v1/scores` avec header `X-Game-Key`) en cas de 6e erreur (`GAME_OVER_HACK`) ou de sortie du labyrinthe (`VICTORY`).
- **Critères d'acceptation** :
  - Retourne `200 OK` conforme à `SubmitAnswerResponse`.
  - Retourne `409 Conflict` (`SESSION_ALREADY_ENDED`) si la session est déjà terminée.
  - Retourne `400 VALIDATION_ERROR` si `questionId` ne correspond pas à l'intersection active ou si `answer` est hors bornes (`0..3`).

#### `[BACK-05]` Consulter le statut complet et l'historique d'une session (`getGameStatus`)
- **Étiquette** : `back`
- **Opération du contrat** : `getGameStatus` (`GET /api/game/status/{sessionId}`)
- **Dépendances** : `BACK-02` (`startGame`)
- **Description** :
  Retourner l'instantané complet de la session (`score`, `errors`, `gameStatus`, `pathHistory`, `visualFeedback`, `hubSyncResult`).
- **Critères d'acceptation** :
  - Retourne uniquement les 14 propriétés autorisées par `GameStatusResponse` (sans `createdAt` ni `updatedAt`).
  - Retourne `404 SESSION_NOT_FOUND` si `sessionId` est inconnu.

#### `[BACK-06]` Conformité stricte des validations et du format d'erreur OpenAPI
- **Étiquette** : `back`
- **Opérations du contrat** : `startGame`, `getCurrentQuestion`, `submitAnswer`, `getGameStatus`
- **Dépendances** : `BACK-01` à `BACK-05`
- **Description** :
  Garantir que toutes les erreurs renvoient `{ error: "<CODE>", message: "<Message>" }` sans champ `details` et que les payloads d'entrée rejettent toute propriété non déclarée (`additionalProperties: false`).

---

### 🟩 Tickets Front (`label: front`)

#### `[FRONT-01]` Client HTTP typé et aiguillage Mock / Serveur réel
- **Étiquette** : `front`
- **Opérations du back utilisées (`operationId`)** : `getHealth`, `startGame`, `getCurrentQuestion`, `submitAnswer`, `getGameStatus`
- **Dépendances** : Contrat `contracts/openapi.yaml`, `BACK-01` (`getHealth`)
- **Description** :
  Générer `front/src/api/types.ts` depuis `contracts/openapi.yaml` et implémenter `createHttpApi` dans `front/src/api/client.ts` avec gestion normalisée de `ApiError(status, code, message)`.

#### `[FRONT-02]` Écran d'accueil, lecture de `?fsq_token` et lancement d'une session
- **Étiquette** : `front`
- **Opération du back utilisée (`operationId`)** : `startGame` (`POST /api/game/start`)
- **Dépendances** : `BACK-02` (`startGame`)
- **Description** :
  Lire `fsq_token` depuis l'URL (`?fsq_token=test`), appeler `startGame` au clic sur **[ ENTRER ]**, mémoriser `sessionId` dans `sessionStorage` et initialiser la scène 3D avec la première question.

#### `[FRONT-03]` Reprise de session après rechargement de la page
- **Étiquette** : `front`
- **Opérations du back utilisées (`operationId`)** : `getGameStatus` (`GET /api/game/status/{sessionId}`), `getCurrentQuestion` (`GET /api/game/question`)
- **Dépendances** : `BACK-05` (`getGameStatus`), `BACK-03` (`getCurrentQuestion`)
- **Description** :
  Si un `sessionId` actif est présent au chargement, interroger `getGameStatus` et `getCurrentQuestion` pour replacer le joueur à la bonne intersection avec son score et son nombre d'erreurs.

#### `[FRONT-04]` Interaction avec le panneau (`[E]`), envoi de la réponse (`[1]`–`[4]`) et réaction de l'entité
- **Étiquette** : `front`
- **Opération du back utilisée (`operationId`)** : `submitAnswer` (`POST /api/game/answer`)
- **Dépendances** : `BACK-04` (`submitAnswer`)
- **Description** :
  Afficher l'énoncé et les 4 choix sur le panneau de l'entité, envoyer `submitAnswer` lors de la sélection d'une réponse, et déclencher les animations/sons en fonction de `visualFeedback` (`signBroken`, `entityState`, `lightsOff`) renvoyé par le serveur.

#### `[FRONT-05]` Cinématiques de fin de partie (`VICTORY` / `GAME_OVER_HACK`) et affichage de l'XP Hub
- **Étiquette** : `front`
- **Opérations du back utilisées (`operationId`)** : `submitAnswer` (`POST /api/game/answer`), `getGameStatus` (`GET /api/game/status/{sessionId}`)
- **Dépendances** : `BACK-04` (`submitAnswer`), `BACK-05` (`getGameStatus`)
- **Description** :
  Lorsque `gameStatus` passe à `GAME_OVER_HACK` (6 erreurs, extinction des feux, séquence de défaite) ou `VICTORY` (10 intersections franchies), jouer la mise en scène finale et afficher le score ainsi que `hubSyncResult.xpGained`.
