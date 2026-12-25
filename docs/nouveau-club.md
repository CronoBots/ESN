# Une application comme ESN Compétition pour un autre club

ESN Compétition est née à l'Ecole Seraing Natation. Ce guide liste tout ce qui est propre au club, pour monter la même
application pour un autre club belge (FFBN ou Zwemfed). Tout reste **gratuit** : GitHub Pages et GitHub Actions (dépôt
public), base Supabase (offre gratuite), aucun compte pour les familles, aucune publicité.

Compter une journée de mise en place, puis quelques minutes par compétition (tout le reste est automatique).

## Ce qui ne change pas

Lecture des résultats officiels (live.swimrankings.net et livetiming de la fédération, fichiers LENEX et feuilles PDF),
records personnels, progression, programme et heures de passage, bord de bassin, relais, notifications, temps limites
FFBN et championnats de Belgique, points World Aquatics, mode hors connexion, démo avec un club fictif.

## Règles à garder

- **Aucun nom d'enfant en clair** dans le dépôt, un commit ou un test : la liste du club et son historique sont publiés
  chiffrés (`scripts/roster.mjs`) ; les tests utilisent des noms fictifs.
- **La clé du club n'est jamais dans le dépôt** : les familles la reçoivent dans le lien d'invitation (Réglages ›
  Partager) ; les robots la lisent dans Supabase avec leur jeton.
- www.swimrankings.net ne se lit pas automatiquement (son robots.txt l'interdit) : ce qui ne se trouve que là passe par
  une personne du club ou par une source officielle (fédération, organisateur).

## 1. Le club : `src/club.ts`

Nom, nom court, adresse, site, piscine, et surtout les expressions qui reconnaissent le club dans les résultats :

| Champ | Rôle |
|---|---|
| `match` | le club dans les feuilles des compétitions (« Ecole Seraing Natation a.s.b.l. », « Esn ») |
| `member` | un nageur du club dans un fichier de résultats (pour l'ajouter à la liste) |
| `lines` | une ligne d'un nageur du club dans une feuille PDF |
| `team` | sélections (district, fédération) où les nageurs du club nagent sous un autre nom |
| `liveNations` | pays des compétitions lues sur live.swimrankings.net (Belgique, Luxembourg…) |

Le code du club chez Belswim (classement 11-16 ans) est dans `scripts/belswim-ranking.mjs` (`CLUB`, `RANKING_URL`).

## 2. Nom, logo et couleurs

- Nom de l'application : rechercher « ESN Compétition », « ESN Seraing » et « l’ESN » dans `src/`, `index.html`,
  `public/manifest.webmanifest`, `README.md`.
- Logos : `brand/` (sources) et `public/brand/` (`esn-competition.png`, `esn-mark.png`) ; icônes de l'écran d'accueil :
  `node scripts/generate-icons.mjs` (dans `public/icons/`).
- Couleurs du club : variables `--brand-green`, `--brand-blue` et `--accent` en tête de `src/styles/global.css` ; image du
  bilan de saison : `src/lib/recapImage.ts`.
- Démo : club et nageurs fictifs dans `src/lib/demo.ts`.

## 3. Données du club (`public/data/`)

| Fichier | Contenu | Comment |
|---|---|---|
| `club-roster.json` | liste des nageurs par groupe, **chiffrée** | `node scripts/roster.mjs` (nouvelle clé : `nouvelle-cle`) |
| `club-history.json` | historique des nageurs, **chiffré** | relevé par le club (export de son logiciel, pages lues par une personne) |
| `club-calendar.json` | calendrier des compétitions, horaires des entraînements, infos du club | skills `calendrier-club` et `infos-club` (public : jamais de nom d'enfant) |
| `club-entries.json` | inscriptions du club à une compétition, chiffrées | skill `inscriptions-club` |
| `club-records.json` | records officiels du club | publiés par le club |
| `club-rankings.json` | classements par âge, chiffrés | source officielle (Belswim) ou relevés par le club |
| `qualifying.json` | temps limites des championnats | skill `temps-limites` (communs aux clubs d'une même fédération) |

## 4. Base Supabase (notifications, clé des robots, avis)

1. Créer un projet gratuit sur supabase.com.
2. Recréer les tables et fonctions `esn_*` (abonnements aux notifications, problèmes d'activation, compétitions
   signalées, envois déjà faits, avis des familles, compteur anonyme) et le schéma privé `esn_private.settings` (ligne
   `club_key`). Elles se lisent dans le projet actuel (connecteur Supabase : `pg_get_functiondef`), sans aucune donnée.
3. Adresse et clé publique du projet : `src/lib/pushApi.ts`.

## 5. Notifications

- Nouvelle paire de clés VAPID : la publique dans `src/lib/pushKey.ts` (`VAPID_PUBLIC_KEY`), la privée en secret GitHub
  `VAPID_PRIVATE_KEY` (jamais dans le dépôt).
- Jeton des robots : secret GitHub `ESN_PUSH_TOKEN`, enregistré aussi dans la base (fonction `esn_robot_claim`).

## 6. GitHub

- Nouveau dépôt public, GitHub Pages activé (source : GitHub Actions).
- Robots (`.github/workflows/`) : `deploy.yml` (site, copie du livetiming, toutes les 5 minutes en journée),
  `live-relay.yml` (notifications des résultats), `club-news.yml` (infos du club), `trainings.yml` (rappel des
  entraînements), `notify-resend.yml` (renvoi manuel).
- Adresse du site et lien d'invitation : `…/NOM-DU-DEPOT/?cle=…` (Réglages › Partager).

## 7. Vérifier puis publier

`npx vitest run` et `npm run build` verts, contrôle à l'écran (téléphone 390 et 320 px, ordinateur), puis partage du
lien d'invitation aux familles du club.

## Contact

Dans l'application : écran d'accueil d'un visiteur › « Votre club aussi ? » › « Demander pour mon club ».
