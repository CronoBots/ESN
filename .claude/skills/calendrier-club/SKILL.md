---
name: calendrier-club
description: Met à jour le calendrier des compétitions du club ESN affiché dans l'application ESN Compétition (Accueil « Prochaine compétition », onglet Agenda « Compétitions à venir ») à partir du calendrier communiqué par les entraîneurs (PDF, photo, tableur ou texte). À utiliser quand l'utilisateur envoie un nouveau calendrier, la deuxième partie de la saison, ou signale une compétition ajoutée, déplacée ou supprimée.
---

# Calendrier des compétitions du club

Le calendrier annonce les compétitions **avant** que les organisateurs publient leurs listes de départ. Dès qu'une compétition est publiée en ligne (programme des nageurs), l'application affiche celle-ci à la place de l'annonce (mêmes dates, même ville ou même nom). Fichier : `public/data/club-calendar.json` (public, non chiffré).

## Règles

- Le dépôt est **public** : aucun nom de nageur. Les groupes s'écrivent par leur lettre (`A`, `B`, `C`) ; le **prénom** de l'entraîneur de chaque groupe va dans `groupNames`, comme sur le calendrier du club (décision de l'utilisateur), jamais son nom de famille.
- Recopie fidèlement le document : n'invente ni date, ni lieu, ni groupe, ni condition. Une case illisible ou ambiguë : demande à l'utilisateur.
- Garde les compétitions déjà passées de la saison (l'application ne montre que celles à venir) ; une compétition supprimée par le club est retirée du fichier.

## Format

```json
{
  "title": "Calendrier des compétitions de l’ESN",
  "season": "2026-2027",
  "version": "AAAA-MM-JJ (date de version du document)",
  "until": "AAAA-MM-JJ (dernier jour couvert par le document)",
  "groupNames": { "A": "Prénom de l'entraîneur du groupe A", "B": "…", "C": "…" },
  "note": "Avertissement du document (le calendrier peut évoluer…)",
  "events": [
    {
      "start": "2026-11-20",
      "end": "2026-11-22",
      "dates": "précision facultative : « 13-14 ou 14-15 novembre », « samedi et dimanche »",
      "city": "Bastogne",
      "name": "Championnats de Belgique 25 m 11-16 ans",
      "course": "SCM (25 m) ou LCM (50 m), seulement s'il est indiqué",
      "groups": ["A", "B"],
      "note": "Conditions : temps limites, sélection, limite de séries…",
      "live": "https://resultats.glprod.be/CB-bastogne26/ (facultatif : livetiming hors live.swimrankings.net)",
      "venue": "Piscine, adresse (facultatif : itinéraire)",
      "practical": ["Horaires des échauffements et des sessions", "Catégories, finales…"],
      "noRelays": "true (facultatif : le programme officiel ne contient aucun relais, signalé sur la page Relais)",
      "absenceBy": "2026-12-09T08:00 (facultatif : heure limite de la convocation pour signaler une absence)",
      "infoUrl": "https://… (facultatif : invitation officielle de l'organisateur)"
    }
  ]
}
```

- `weekly` (facultatif) : horaires habituels des entraînements, communiqués par le club (courriel, tableau, message
  de l'utilisateur) :
  ```json
  "weekly": {
    "title": "Entraînements de la semaine",
    "from": "2027-01-04",
    "until": "2027-06-30",
    "place": "Piscine olympique de Seraing",
    "slots": [{ "day": 1, "time": "18 h – 20 h", "groups": ["A", "B"] }],
    "breaks": [{ "from": "2027-02-15", "until": "2027-02-19", "note": "Congé de détente" }]
  }
  ```
  `day` : 1 = lundi … 7 = dimanche ; un créneau par jour, heure et piscine (`place` du créneau s'il diffère). Autre
  séance que le bassin : `label` (« Entraînement physique ») ; son `time` peut manquer tant que l'heure n'est pas connue
  (l'application écrit « horaire à préciser »). Les séances d'un même jour et d'un même groupe font un seul rappel. `breaks` :
  semaines sans entraînement habituel (congés scolaires, piscine fermée) ; les séances des vacances annoncées par le
  club vont dans `notices` (skill `infos-club`) et remplacent les créneaux habituels de leur première à leur dernière
  séance. L'application montre les créneaux dans Club › Infos du club (14 jours avant `from` jusqu'à `until`), la séance
  du jour ou du lendemain sur l’Accueil, et le robot `.github/workflows/trainings.yml` les rappelle chaque semaine.
  Ne recopie que des horaires donnés par le club : jamais d'horaire deviné.
  Source publique des horaires habituels du groupe compétition : page « Horaires NS » du site du club
  (https://www.esn-seraing.be/horaires-ns, groupes A et B, groupe C) ; à relire à chaque rentrée et à chaque reprise
  annoncée par le club. Cette page n'est pas toujours à jour : ce que l'utilisateur signale passe avant (décembre 2026 :
  le groupe C ne s'entraîne pas le jeudi, contrairement au site). Lieu commun dans `place` : l'application ne le
  répète pas sur chaque séance du calendrier.
- `groupNames` : recopie l'en-tête « Groupes concernés » du document (« A Guillaume B Emilie C Sinclair » ; le document écrit parfois « Synclair », l'orthographe retenue est « Sinclair », celle des courriels du club). L'application affiche « Groupes de Guillaume et d’Emilie » et, dans les badges, « Guillaume, Emilie ».
- Dates au format `AAAA-MM-JJ` ; `end` absent pour une compétition d'un jour.
- Nom en clair et en français (« Championnats FFBN 25 m Jeunes », « Dernière Chance »), sans abréviation obscure (« Champ » → « Championnats »).
- Espace insécable ` ` entre un nombre et son unité (`25 m`, `15 ans`), pour éviter une coupure à l'écran.
- Pas de filtre par âge : toutes les compétitions du club s'affichent pour tout le monde (décision de l'utilisateur). Une condition d'âge (« 11-16 ans ») s'écrit dans le nom ou dans `note`.
- `live` (facultatif) : adresse du livetiming quand l'organisateur ne publie pas sur live.swimrankings.net (championnats de la fédération et district LNL : resultats.glprod.be ; lien « Livetiming » de la page de l'événement sur belswim.be). Le déploiement en copie la page et les feuilles PDF dans le site toutes les 5 minutes, de 2 jours avant à 14 jours après la compétition (scripts/mirror-live.mjs) ; l'application les lit comme live.swimrankings.net. Une page Splash Meet Manager (liens `StartList_N.pdf`, `ResultList_N.pdf`) est nécessaire. Sans `live`, le robot cherche tout seul le lien « Résultats live » que le district LNL publie peu avant sur la page de la compétition (lnl.glprod.be/publication/<n>/, rattachée par les dates et un mot du nom ou de la ville) : de 7 jours avant au dernier jour, au plus toutes les 30 minutes, jusqu'à ce qu'il soit trouvé ; le lien trouvé est gardé dans le cache du robot (pas de commit). Un `live` écrit à la main passe avant (lien publié ailleurs, ou mauvais rattachement) ; le lien `…/index.html` du district peut être recopié tel quel.
- Deuxième partie de saison : ajoute les compétitions à la suite, mets à jour `version`, `until` et `note`.
- Infos pratiques (facultatives, tirées de l'invitation de l'organisateur ou de la convocation du club ; procédure
  `infos-club`) : `venue` (piscine et adresse, lien Itinéraire), `practical` (lignes courtes : horaires, catégories,
  règles du public, paiement), `absenceBy` (délai d'absence de la convocation, rappel sur l’Accueil jusqu'à cette
  heure), `infoUrl` (https). Elles s'affichent dans la fiche de la compétition, puis sur sa page une fois publiée.
- `places` (piscines connues, avec point GPS) : chaque `venue` et chaque `place` des entraînements commence par le
  `name` d'une piscine de la liste, écrit de la même façon (« Piscine olympique Hélios, rue de Montigny 103, … »).
  L'application en tire l'adresse et le point exact (itinéraire Plans, Google Maps, Waze ; lieu et carte dans le
  calendrier ajouté au téléphone) :
  ```json
  "places": [
    { "name": "Piscine olympique de Seraing", "address": "Avenue des Puddleurs 51, 4100 Seraing", "geo": [50.58043, 5.48548] }
  ]
  ```
  Nouvelle piscine : adresse d'une source officielle (invitation, site de la commune ou de la piscine), point GPS
  d'OpenStreetMap (nominatim.openstreetmap.org, une requête par seconde au plus, objet `sports_centre` ou
  `swimming_pool`), 5 décimales. Jamais de lieu deviné : « Lieu à confirmer » reste dans `city`, sans `venue`.
  Le test `tests/agendaFile.test.ts` vérifie que chaque compétition à venir avec un lieu a sa piscine connue.
- Calendriers à ajouter au téléphone (rien à écrire) : la construction du site publie `agenda/groupe-a.ics` (b, c :
  entraînements habituels sans les congés, séances des infos « horaires », compétitions et stages du groupe ; les
  agendas abonnés se mettent à jour tout seuls) et un fichier par compétition et par stage
  (`agenda/AAAA-MM-JJ-nom.ics`), d'après ce fichier (`src/lib/agendaFile.ts`).

## Stages et infos du club (onglet Club, « Infos du club »)

Le même fichier porte aussi, facultatifs, les stages et les infos pratiques que le club envoie aux parents par courriel
(horaires des vacances, piscine fermée, équipement, encadrement). Jamais de nom de nageur ni de coordonnées personnelles
(téléphone, adresse e-mail) ; les entraîneurs par leur prénom seulement.

```json
"stages": [
  { "start": "2027-04-25", "end": "2027-05-02", "city": "Vittel", "name": "Stage à Vittel", "groups": [], "note": "Places, conditions…" }
],
"notices": [
  {
    "title": "Entraînements des fêtes au Blanc Gravier",
    "text": "Phrase courte : quoi, où, reprise.",
    "kind": "horaires | competition | stage | equipement | encadrement | regle | info",
    "date": "2026-12-09 (jour où le club l'a envoyée : « Nouveau » 14 jours, notification si 3 jours au plus)",
    "groups": ["A"],
    "from": "2026-12-09",
    "until": "2027-01-04",
    "sessions": [{ "date": "2026-12-21", "time": "18\u00a0h – 20\u00a0h", "groups": ["A", "C"] }],
    "url": "https://… (facultatif, https seulement)",
    "urlLabel": "Texte du lien",
    "to": "/agenda (facultatif : écran de l’application : /agenda, /resultats, /nageur, /esn)",
    "toLabel": "Voir les compétitions"
  }
]
```

`infosUpdated` (racine du fichier) : jour de la dernière mise à jour des infos, affiché sous « Infos du club ». La procédure
complète (courriels du club → fichier → notifications) est dans le skill `infos-club`.

- Un stage n'est pas une compétition : il ne va jamais dans `events` (sinon l'application attendrait un programme et des
  résultats).
- Une info datée (`from`, `until`) s'affiche de `from` à `until` ; ses séances passées disparaissent d'elles-mêmes. Une info
  sans dates reste toute la saison (équipement, encadrement) : retire-la quand elle n'est plus vraie.
- Les séances du groupe d'un enfant ou d'un nageur favori ressortent, avec son prénom (sur l'appareil, rien dans le fichier).

## Compétition hors calendrier du club

Calendrier belge complet (toutes les compétitions de la saison) : https://www.swimrankings.net/index.php?page=CalendarList&Nation=BEL&nationId=0&SubPage=CURRENT (aussi en lien dans l'application, onglet Agenda, sous « Compétitions à venir »). Quand l'utilisateur signale qu'un nageur du club participe à une compétition absente du calendrier du club (lien `page=CalendarDetail&CalendarId=…`), lis la page **dans le navigateur de l'utilisateur** (swimrankings refuse les lectures automatiques : jamais de curl, de WebFetch ni de robot, aucun contournement de la vérification anti-robot ; si elle s'affiche, l'utilisateur la valide lui-même) et ajoute la compétition au fichier : nom, dates, ville, bassin, `groups: []`, `note: "Hors calendrier du club"` et, si la page donne un livetiming hors live.swimrankings.net, `live`. **Jamais le nom du nageur** (dépôt public). Sans navigateur disponible, demande à l'utilisateur le nom, les dates, la ville et le bassin affichés sur la page.

Une compétition publiée sur live.swimrankings.net apparaît de toute façon toute seule dans l'application (« À venir », puis programme et résultats) dès que l'organisateur y publie ses listes de départ avec un nageur de l'ESN, jusqu'à 3 semaines avant : l'ajout au calendrier sert à l'annoncer plus tôt, et au suivi des résultats quand l'organisateur publie ailleurs.

## Étapes

1. Lis le document envoyé et écris le fichier au format ci-dessus.
2. `npx vitest run tests/clubCalendar.test.ts` puis `npm test` et `npm run build`.
3. Contrôle à l'écran (Accueil et onglet Agenda) : les prochaines compétitions apparaissent dans l'ordre, avec les groupes et les conditions.
4. Commit « Calendrier du club (version du JJ/MM/AAAA) », push sur `main`. Chacun reçoit le calendrier à l'ouverture suivante de l'application.
