# 0001 · Stack retenue (Back Express.js & Front React + Vite + Three.js)

- Statut : accepté (17/11/2026)
- Décideurs : sous-groupe back (2 développeurs) et sous-groupe front, relu par l'équipe complète

## Contexte

Quizz_Hack (*Guess or Die*) est un mini-jeu éducatif horrifique de quiz à la première personne dans un labyrinthe 3D, intégré à l'écosystème **FSQ Hub** (`GET /api/v1/me` et `POST /api/v1/scores`).

Contraintes de l'équipe et du produit :
- Le sous-groupe back est composé de **2 développeurs** maîtrisant JavaScript / Node.js.
- Le volume de requêtes est de **2 à 30 requêtes par minute et par joueur** (démarrage de session, question courante, validation de réponse à chaque intersection, statut) : une boucle d'événements Node.js tient largement la charge.
- Les deux sous-groupes (front et back) travaillent en parallèle autour d'un contrat **contract-first** (`contracts/openapi.yaml`) validé en CI par Spectral et `oasdiff`.
- Le front nécessite un rendu 3D temps réel dans le navigateur sans besoin de SEO ni de SSR.

### Grille de décision — Back-end

| Critère (poids) | Express (JS natif) | NestJS | FastAPI |
| --- | --- | --- | --- |
| Compétences de l'équipe — 2 devs back (×3) | 3 | 2 | 1 |
| Respect du contrat OpenAPI *contract-first* (×2) | 3 | 2 | 2 |
| Rapidité de démarrage et légèreté (×2) | 3 | 1 | 2 |
| Écosystème de tests intégré (`node:test`) (×1) | 3 | 2 | 2 |
| **Total pondéré** | **24** | **15** | **13** |

## Décision

- **Back-end** : **Node.js (>= 20 LTS) + Express 4** en JavaScript natif (CommonJS), structuré en couches (`routes/`, `controllers/`, `services/`, `models/`, `middlewares/`), avec validation stricte des entrées conforme à `contracts/openapi.yaml` et tests d'intégration via le runner natif `node:test`.
- **Front-end** : **React 19 + Vite + TypeScript**, `@react-three/fiber` (Three.js) pour la scène 3D et Web Audio API pour le son spatialisé. Pas de méta-framework SSR.
- **Jointure Front / Back** : Contrat OpenAPI 3.0.3 (`contracts/openapi.yaml`) comme unique source de vérité, avec génération automatique des types TypeScript côté front (`openapi-typescript`).

## Conséquences

- `+` Démarrage immédiat pour les 2 développeurs back sans surcharge de configuration ni étape de compilation côté serveur.
- `+` Approche *contract-first* préservée : contrairement aux frameworks qui génèrent la spec depuis des décorateurs, le code implémente et respecte `contracts/openapi.yaml`.
- `+` Zéro dépendance superflue : exécution rapide des tests (`node --test`) et maintenance simple en CI.
- `-` Pas d'injection de dépendances ni de validation automatique par décorateurs : la structure modulaire et le middleware de validation (`back/middlewares/validator.js`) sont écrits et maintenus explicitement par l'équipe.

## Alternatives écartées

- **NestJS** (principale alternative discutée par les 2 développeurs back) : écarté car le système de modules, d'injection de dépendances et de décorateurs introduit une cérémonie disproportionnée pour une API de 5 routes, et pousse au *code-first* (`@nestjs/swagger`) alors que le contrat `contracts/openapi.yaml` est déjà notre source de vérité partagée avec le front.
- **FastAPI (Python)** : écarté pour garder un seul langage (JavaScript/TypeScript) et une seule toolchain Node.js dans le dépôt et la CI.
- **Next.js / SSR côté front** : écarté car le jeu est une scène WebGL 3D plein écran sans besoin de référencement (SEO) ni de serveur front dédié (BFF).
