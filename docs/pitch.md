# Pitch · Guess or Die

Un quiz d'horreur à la première personne : le joueur est perdu dans un labyrinthe façon Backrooms et doit en sortir en répondant juste aux entités qui lui barrent la route.

## Notion du cours

Les **bons réflexes de cybersécurité** face aux attaques courantes. En jouant, le joueur doit comprendre qu'une attaque se reconnaît à des signes précis et qu'il existe une bonne réaction pour chacune :

- clé USB trouvée (BadUSB), message urgent (phishing), Wi-Fi ouvert ;
- authentification multifacteur, ransomware, faux support au téléphone (vishing) ;
- injection SQL, certificat TLS invalide, faille 0-Day, stockage des mots de passe (hachage salé).

## Mécanique

À chaque intersection, une entité tient un panneau avec une question et 4 réponses. Le joueur lit le panneau (`E`) et répond (`1` à `4`).

- **Bonne réponse** : l'entité reste calme, le joueur gagne des points et continue.
- **Mauvaise réponse** : l'erreur est **visible tout de suite**. Le panneau se brise, l'entité s'énerve et le compteur d'erreurs monte.
- **6 erreurs** : défaite (`GAME_OVER_HACK`). Les lumières s'éteignent et l'entité sourit dans le noir : le joueur s'est fait « hacker ».
- **10 intersections franchies** : victoire (`VICTORY`), le joueur sort du labyrinthe.

Le serveur fait autorité : le front n'a jamais les bonnes réponses et ne calcule pas le score (voir [ADR 0002](adr/0002-strategie-etat.md)).

## Niveaux

5 niveaux, 2 intersections chacun (10 au total). Chaque niveau demande des connaissances plus techniques :

| Niveau | Thèmes | Ce qui rend le niveau plus dur |
| --- | --- | --- |
| 1 | Clé USB piégée, phishing | Réflexes du quotidien, sans vocabulaire technique |
| 2 | Wi-Fi ouvert, MFA | Il faut connaître une protection et à quoi elle sert |
| 3 | Ransomware, vishing | Réagir à une attaque en cours, sous pression |
| 4 | Injection SQL, certificat TLS invalide | Comprendre une faille technique |
| 5 | Faille 0-Day, hachage des mots de passe | Notions avancées de sécurité |

## Score

- Points par bonne réponse selon le niveau : **60, 80, 100, 120, 140**.
- Une mauvaise réponse ne rapporte rien et ajoute une erreur.
- **`scoreMax` = 1000** : 2 bonnes réponses par niveau, soit 2 × (60 + 80 + 100 + 120 + 140).
- En fin de partie (victoire ou défaite), le back envoie le score au Hub (`POST /api/v1/scores`).
