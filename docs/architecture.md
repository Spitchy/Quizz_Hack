# Architecture

Trois acteurs : le **Hub** (la plateforme FSQ : comptes, classement, XP), le **front** du jeu (dans le navigateur) et le **back** du jeu (notre API Express).

```text
┌─────────────┐  1. ouvre http://localhost:5173/?fsq_token=…   ┌──────────────────────┐
│     Hub     │ ─────────────────────────────────────────────▶ │  Front (front/)      │
└─────────────┘                                                │  React + Three.js    │
                                                               └──────────┬───────────┘
                                                                          │ 2. POST /api/game/start { fsq_token }
                                                                          │    puis /question, /answer, /status
                                                                          ▼
┌─────────────┐  3. GET  /api/v1/me      (Authorization: Bearer <fsq_token>)    ┌──────────────────────┐
│  API du Hub │ ◀───────────────────────────────────────────────────────────── │  Back (back/)        │
│             │  4. POST /api/v1/scores  (Bearer <fsq_token> + X-Game-Key)       │  Express             │
└─────────────┘ ◀───────────────────────────────────────────────────────────── └──────────────────────┘
```

| Appel | De → vers | Contrat |
| --- | --- | --- |
| Ouvrir le jeu avec `?fsq_token=` | Hub → front | — |
| `/api/game/*` | Front → back | [`contracts/openapi.yaml`](../contracts/openapi.yaml) |
| `GET /api/v1/me`, `POST /api/v1/scores` | Back → Hub | [`contracts/integration-v1.yaml`](../contracts/integration-v1.yaml) |
| `GET /fsq-manifest.json` | Hub → back | Schéma `Manifest` de `integration-v1.yaml` |

## Trajet du `fsq_token`

1. Le Hub ouvre le jeu avec `?fsq_token=…` dans l'URL.
2. Le front lit le jeton puis **l'efface de l'URL** (`history.replaceState`) : il ne reste ni dans la barre d'adresse ni dans l'historique.
3. Le front l'envoie **uniquement à notre back**, dans le corps de `POST /api/game/start`. Jamais ailleurs, jamais dans une URL.
4. Le back l'envoie au Hub dans l'en-tête `Authorization: Bearer` pour `GET /api/v1/me`, et le garde en mémoire avec la session de jeu.
5. En fin de partie, le back le renvoie au Hub avec le score (`POST /api/v1/scores`). Il n'est jamais renvoyé au front ni écrit dans les logs.

## Emplacement de la `X-Game-Key`

- La clé est donnée **une seule fois** par le Hub à l'enregistrement du jeu.
- Elle vit **seulement dans `back/.env`** (`X_GAME_KEY`), un fichier ignoré par git.
- Seul le back l'envoie, dans l'en-tête `X-Game-Key` de `POST /api/v1/scores`.
- Elle n'est jamais dans le front, dans le dépôt ni dans le build. Les variables du front sont toutes préfixées `VITE_` et aucune ne contient de secret.

Vérification :

```bash
grep -rE "fsq_[A-Za-z0-9_-]{30,}" front/src front/dist front/.env.example && echo "CLÉ EXPOSÉE"
```

## Choix techniques

Voir [ADR 0001 · Stack retenue](adr/0001-stack-retenue.md) et [ADR 0002 · Stratégie d'état](adr/0002-strategie-etat.md).
