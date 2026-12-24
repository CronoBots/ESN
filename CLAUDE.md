# ESN Compétition — consignes permanentes

## Langue

- **Toujours répondre en français**, dans chaque message à l'utilisateur, sans exception : réponses, questions,
  résumés, explications, y compris après un long travail technique ou la lecture de documents en anglais.
- Textes de l'application, messages de commit, commentaires et documentation : en français.

## Règles du projet

- Données nominatives des nageurs (enfants) : jamais en clair dans le dépôt, un commit ou un test (noms fictifs
  dans les tests) ; les fichiers du club sont publiés chiffrés (`scripts/roster.mjs`).
- Clé du club (fichiers chiffrés) : jamais dans le dépôt, un commit, un test, une capture ni un message. Les familles
  la reçoivent dans le lien d'invitation (Réglages › Partager, `…/ESN/?cle=…`) ; les robots la lisent dans Supabase
  (`esn_private.settings`, ligne `club_key`, fonction `esn_robot_club_key` avec le jeton du robot) ; les commandes
  locales dans `ESN_CODE` ou le fichier `.cle-club` (ignoré par git). Absente : la lire dans Supabase (projet ESN,
  `select value from esn_private.settings where name = 'club_key'`) et l'écrire dans `.cle-club` sans l'afficher.
  Nouvelle clé : `node scripts/roster.mjs nouvelle-cle NOUVELLE` (ancienne dans `ESN_CODE`), puis mettre à jour
  `club_key` dans Supabase ; les familles devront rouvrir un nouveau lien d'invitation.
- Jamais d'identifiants swimrankings ou SplashMe ; aucun contournement de protection (Cloudflare, anti-robot) ni
  de limite de pages.
- **www.swimrankings.net : Claude n'en ouvre plus aucune page**, dans aucun navigateur (ni Chrome de l'utilisateur,
  ni navigateur intégré, ni script) : depuis le 24 nov. 2026, son robots.txt interdit `Claude-User`, `ClaudeBot` et
  tous les robots (`User-agent: * Disallow: /`). Les procédures qui citent ses pages (skill `historique-club`,
  `classements-nationaux`) ne s'appliquent plus telles quelles : ce qui ne se trouve que là passe par l'utilisateur
  (il lit ou enregistre lui-même les pages) ou par une source officielle (fédération, organisateur).
  live.swimrankings.net a un autre robots.txt qui autorise ses pages et fichiers LENEX : l'application et le robot
  du direct continuent de l'utiliser.
- Historique réécrit le 24/12/2026 (anciennes versions des fichiers chiffrés, ancienne clé) : un clone d'avant cette
  date ne doit jamais être fusionné ni poussé. Sur un ancien clone : sauvegarder le travail non publié, puis
  `git fetch origin && git reset --hard origin/main` (ou recloner) ; jamais de `git pull` en fusion ni de
  `git push --force` depuis un ancien clone. Le test `tests/historique-propre.test.ts` bloque ce cas.
- `git pull` avant chaque push ; push sur `main` uniquement. Tests (`npx vitest run`) et construction
  (`npm run build`) verts avant.
- Âge d'un nageur : année de la course − année de naissance (année civile).
