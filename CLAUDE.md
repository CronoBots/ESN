# ESN Compétition — consignes permanentes

## Langue

- **Toujours répondre en français**, dans chaque message à l'utilisateur, sans exception : réponses, questions,
  résumés, explications, y compris après un long travail technique ou la lecture de documents en anglais.
- Textes de l'application, messages de commit, commentaires et documentation : en français.

## Règles du projet

- Données nominatives des nageurs (enfants) : jamais en clair dans le dépôt, un commit ou un test (noms fictifs
  dans les tests) ; les fichiers du club sont publiés chiffrés (`scripts/roster.mjs`).
- Jamais d'identifiants swimrankings ou SplashMe ; aucun contournement de protection (Cloudflare, anti-robot) ni
  de limite de pages.
- `git pull` avant chaque push ; push sur `main` uniquement. Tests (`npx vitest run`) et construction
  (`npm run build`) verts avant.
- Âge d'un nageur : année de la course − année de naissance (année civile).
