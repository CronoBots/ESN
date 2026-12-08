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
- **www.swimrankings.net : Claude n'en ouvre plus aucune page**, dans aucun navigateur (ni Chrome de l'utilisateur,
  ni navigateur intégré, ni script) : depuis le 24 nov. 2026, son robots.txt interdit `Claude-User`, `ClaudeBot` et
  tous les robots (`User-agent: * Disallow: /`). Les procédures qui citent ses pages (skill `historique-club`,
  `classements-nationaux`) ne s'appliquent plus telles quelles : ce qui ne se trouve que là passe par l'utilisateur
  (il lit ou enregistre lui-même les pages) ou par une source officielle (fédération, organisateur).
  live.swimrankings.net a un autre robots.txt qui autorise ses pages et fichiers LENEX : l'application et le robot
  du direct continuent de l'utiliser.
- `git pull` avant chaque push ; push sur `main` uniquement. Tests (`npx vitest run`) et construction
  (`npm run build`) verts avant.
- Âge d'un nageur : année de la course − année de naissance (année civile).
