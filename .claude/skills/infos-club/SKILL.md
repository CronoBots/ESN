---
name: infos-club
description: Met à jour les infos du club ESN dans l'application ESN Compétition (onglet Club « Infos du club », « À ne pas manquer » sur l’Accueil, infos pratiques des compétitions, notifications « Infos du club ») à partir des courriels que le club envoie aux parents (transférés dans la boîte Hotmail de l'utilisateur). À utiliser quand l'utilisateur dit « mets à jour les infos du club », transfère ou signale un courriel du club (horaires, piscine fermée, stage, convocation, informations utiles d'une compétition, règle du club), ou quand une tâche planifiée le demande.
---

# Infos du club : des courriels du club à l'application

Le club écrit aux parents par courriel (secrétariat, entraîneurs) ; un parent du club les transfère vers la boîte Hotmail
de l'utilisateur. Cette procédure en tire ce qui sert aux familles et l'écrit dans `public/data/club-calendar.json`
(format : skill `calendrier-club`). Chaque publication sur `main` envoie les nouveautés en notification
(`.github/workflows/club-news.yml`, `scripts/notify-club.ts`). Ce fichier n'est pas chiffré : la procédure n'a pas besoin
de la clé du club (le robot la lit lui-même dans Supabase pour trier les infos par groupe).

## Règles

- Le fichier est **public** (dépôt public, site) : jamais de nom de nageur ni d'adulte autre que le prénom d'un
  entraîneur, jamais de téléphone, d'adresse e-mail, de montant (cotisations, prix des stages, amendes chiffrées),
  d'IBAN ni de lien privé (formulaire d'inscription nominatif, document partagé). En cas de doute : on n'écrit pas.
- Recopie fidèlement : n'invente ni date, ni heure, ni groupe. Une info ambiguë : demande à l'utilisateur.
- Phrases courtes, en français, vouvoiement neutre ; espace insécable entre nombre et unité (`18\u00a0h`, `50\u00a0m`).
- Respecte robots.txt de chaque site ; www.swimrankings.net n'est jamais ouvert (CLAUDE.md).

## Étapes

1. **Courriels** (connecteur Microsoft 365, boîte de l'utilisateur) : `outlook_email_search` des messages du club reçus
   depuis `infosUpdated` (au moins 48 heures, au plus 30 jours ; la date se lit dans le fichier en ligne
   https://cronobots.github.io/ESN/data/club-calendar.json, sans cloner le dépôt) : transferts du parent relais,
   expéditeurs du club, objets « ESN », « convocation », « entraînement », « stage », « compétition ». Vérifie l'adresse
   réelle de l'expéditeur. Lis chaque message et ses pièces jointes (`read_resource`). Rien d'utile : on s'arrête là, sans
   rien installer ni publier.
2. **Trie** :
   | Courriel | Où dans l'application |
   |---|---|
   | Calendrier des compétitions (PDF) | skill `calendrier-club` (`events`) |
   | Fichier d'inscriptions « inscription_ESN_pour_… » | skill `inscriptions-club` |
   | Convocation à une compétition | `absenceBy` de la compétition (heure limite), lignes utiles dans `practical` |
   | « Informations utiles » de l'organisateur, invitation | `venue` (commence par le nom d'une piscine de `places` ; nouvelle piscine : l'ajouter à `places` avec son point GPS, skill `calendrier-club`), `practical` (horaires, accès, paiement, public), `infoUrl` |
   | Horaires changés, piscine fermée, séances des vacances | `notices` : `kind: "horaires"`, `from`/`until`, `sessions` par groupe (`date`, `time` « 18 h – 20 h », `groups`) : chaque séance déclenche aussi le rappel des entraînements (la veille vers 18 h ou le jour même 3 heures avant, choix de Réglages › Notifications ; robot `.github/workflows/trainings.yml`), d'où l'heure de début à recopier telle quelle |
   | Horaires habituels des groupes (début de saison, de trimestre) | `weekly` (format : skill `calendrier-club`) : un créneau par jour et par heure (`day` 1 = lundi … 7 = dimanche, `time`, `groups`), `from`/`until`, `breaks` pour les congés sans entraînement ; rappel des entraînements chaque semaine. Les séances datées d'une info « horaires » remplacent les créneaux habituels de leur première à leur dernière séance |
   | Stage (lieu, dates, conditions) | `stages` (avec `date`), jamais dans `events` |
   | Règle du club (absence, officiels, certificat médical) | `notices` : `kind: "regle"`, sans dates |
   | Équipement, boutique du sponsor, réduction | `equipment` (carte « Équipement ESN » de l'onglet Club) : `sections` d'articles (`name`, `detail`, `tag` « Obligatoire » / « Offerts »), `shop` (`url` https, `label`, `note` : « Vide pour le moment (mois année) » si la boutique est vide), `discount` (`code`, `text`, `except`), `notes` ; jamais de prix |
   | Encadrement de la saison | `notices` : `encadrement` (remplace l'ancienne) |
   | Résultats, photos, félicitations, courriels personnels, paiements | rien |
3. **Écris** le fichier : pour chaque info, `date` = jour d'envoi par le club (« Nouveau » 14 jours, notification
   seulement si elle date de 3 jours au plus), `groups` si elle ne concerne que certains groupes (la notification ne
   va alors qu'aux familles de ces groupes), `to`/`toLabel` vers l’écran utile (`/agenda`, `/resultats`, `/nageur`, `/esn`).
   Retire les infos devenues fausses ; mets `infosUpdated` au jour de la mise à jour.
   Infos de toute la saison (« Bon à savoir », sans `until`) : garde `text` (texte du club, sert aux notifications) et
   ajoute `summary` (l'essentiel en quelques mots, une ligne de téléphone, visible sans ouvrir l'info) et `points`
   (le texte en 2 à 4 points courts, affichés à la place du texte) ; rien d'inventé, seulement le texte du club resserré.
4. **Contrôle** : `npx vitest run tests/clubCalendar.test.ts`, `npx vitest run`, `npm run build` ; essai des
   notifications sans envoi : `npx rolldown -c scripts/notify-club.rolldown.config.mjs && NOTIFY_DRY=1 node .notify-build/notify-club.mjs`
   (affiche ce qui partira et à quels groupes). Coup d'œil à l'onglet Club et à la fiche de la compétition concernée.
5. **Publie** : vérifie l'absence de nom et de coordonnées dans le diff, commit « Infos du club (courriels du JJ/MM/AAAA) »,
   `git pull`, push sur `main`. Le workflow « Infos du club » attend le déploiement puis envoie les nouveautés (une fois
   chacune) aux téléphones abonnés au type « Infos du club » (Réglages, actif par défaut).
   Les séances (`sessions`) sont rappelées ensuite toutes seules, séance par séance, aux familles des groupes concernés
   qui ont gardé le « Rappel des entraînements » (Réglages, la veille par défaut). Essai sans envoi :
   `NOTIFY_DRY=1 NOTIFY_TODAY=2027-01-04 NOTIFY_NOW=18:30 node .notify-build/notify-club.mjs entrainements`.
6. **Compte rendu** à l'utilisateur, en français : ce qui a été ajouté, ce qui a été écarté (et pourquoi), ce qui manque
   (par exemple les horaires d'entraînement habituels de chaque groupe, `weekly`, s'ils ne sont pas encore connus).
