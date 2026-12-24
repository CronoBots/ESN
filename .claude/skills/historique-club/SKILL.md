---
name: historique-club
description: Récupère sur swimrankings.net l'historique complet (toutes les compétitions depuis la première) des nageurs de la liste du club ESN, en lisant les pages dans le navigateur de l'utilisateur (navigateur intégré de l'app Claude ou Claude in Chrome), puis le publie chiffré dans l'application ESN Compétition pour tous les membres. À utiliser quand l'utilisateur demande l'historique, les anciens résultats ou les stats des nageurs du club « depuis qu'ils font des compétitions ».
---

# Historique swimrankings des nageurs du club

swimrankings.net a tout l'historique des nageurs, mais refuse les lectures automatiques (vérification anti-robot). On lit donc les pages **dans le navigateur de l'utilisateur**, à son rythme, puis on publie l'historique **chiffré** avec la clé du club : chacun le reçoit automatiquement dans l'application.

## Règles

- Ne demande, ne saisis et n'utilise jamais d'identifiant ou de mot de passe swimrankings : les pages des nageurs sont publiques.
- Vérification anti-robot (« Just a moment », « Vérifiez que vous êtes humain ») : demande à l'utilisateur de la valider lui-même dans le navigateur, attends, puis continue. Ne tente jamais de la contourner (pas de changement d'agent utilisateur, pas d'outil de scraping, pas de requête directe au serveur avec curl, pas de proxy).
- Une page à la fois, à un rythme normal de lecture. Seulement les nageurs de la liste du club.
- Le dépôt GitHub est **public** : aucun nom ni temps en clair n'y est ajouté, **ni dans les fichiers, ni dans les messages de commit** (écris « Historique du club (N nageurs) », jamais un nom de nageur ; dans le code et les tests, seulement des noms fictifs). Le dossier `historique/` est ignoré par git ; seul `public/data/club-history.json` (chiffré) est publié. Le fichier publié est chiffré avec la clé du club : la clé du club n'est **jamais** dans le dépôt, un commit, un test ni un message : `scripts/roster.mjs` la lit dans la variable `ESN_CODE` ou le fichier local `.cle-club` (racine du dépôt, ignoré par git). Absente : la lire dans Supabase (projet ESN, `select value from esn_private.settings where name = 'club_key'`) et l'écrire dans `.cle-club`, sans l'afficher dans la conversation.
- N'invente jamais un temps : une ligne illisible est signalée, pas devinée.

## Étapes

1. **Préparer.** Tu travailles dans le dossier du dépôt ESN, sur l'ordinateur de l'utilisateur. Lis la skill du navigateur disponible (`built-in-browser` ou `chrome-browser`). Si `node_modules` manque : `npm install`.
2. **Clé du club.** Rien à demander à l'utilisateur : les commandes la lisent dans `ESN_CODE` ou le fichier `.cle-club` quand `CODE` est omis (voir Règles).
3. **Qui relever.** `node scripts/roster.mjs manquants` affiche deux listes :
   - les membres **actifs** dont l'historique n'est pas encore publié ;
   - les membres actifs dont l'historique est publié **sans le club de chaque course** (relevé avant cette règle) : on refait leur historique avec la colonne Club, pour retirer les courses nagées pour un autre club.

   Une troisième liste donne les **compétitions sans place relevée des membres venus d'un autre club** (membres actuels nés après 2000) : voir « Historique complet hors ESN » plus bas.

   Les anciens membres (statut « ancien ») ne sont relevés que si l'utilisateur le demande. Pour tout refaire, `node scripts/roster.mjs lire` affiche toute la liste (groupe ; nom ; prénom ; année ; sexe ; statut).
4. **Pour chaque nageur :**
   1. Recherche : `https://www.swimrankings.net/index.php?page=athleteSelect&nationId=0&athleteLastName=NOM` (nom en majuscules, sans accents si besoin). Choisis la ligne avec le même prénom, la même année de naissance et le club de Seraing (« Ecole Seraing Natation », « ESN »). Doute ou homonyme : demande à l'utilisateur. Introuvable : note-le et passe au suivant.
   2. Meilleurs temps : `https://www.swimrankings.net/index.php?page=athleteDetail&athleteId=ID&athletePage=PBEST`, lis la page en texte (en-tête : NOM, Prénom, année, sexe si indiqué, club).
   3. Historique : pour chaque épreuve de la page, ouvre la liste de **tous** ses temps (lien de l'épreuve, ou menu « Tous les résultats » / « All results » puis chaque nage), en petit bassin (25 m) **et** en grand bassin (50 m). Relève chaque ligne : épreuve, bassin, temps, points, date, ville, compétition (nom complet : infobulle ou texte du lien si tronqué), **club**, et quand swimrankings les affiche : **place** (rang dans la compétition), **tour** (séries, demi-finale, finale) et **temps de passage**. Ignore les relais.
   4. **Club de chaque course** (règle du club : un nageur qui a changé de club n'a dans l'application que ses résultats nagés pour l'ESN, **sauf les membres actuels nés après 2000** : leurs courses d'un autre club, avant l'ESN, sont aussi publiées comme temps personnels — records personnels, progression, temps limites — et jamais comptées dans les records, les compétitions ni les statistiques du club ; dans l'application, elles portent la marque « Autre club »). Relève donc toujours **toutes** les courses, quel que soit le club : c'est la publication qui trie. Relève pour chaque course le club sous lequel il a nagé, tel que swimrankings l'affiche : colonne « Club » de la liste des temps, sinon la liste des compétitions du nageur (onglet « Compétitions » / « Meets » de sa fiche, une ligne par compétition avec son club), sinon la page de la compétition (ligne du nageur). Une seule page par compétition suffit : toutes les courses d'une même compétition ont le même club. Sur la page d'une compétition, la ligne du nageur donne aussi sa place, le tour et souvent ses temps de passage : relève-les en même temps (aucune page de plus). Club introuvable pour une course : laisse la colonne vide et signale-le dans le résumé (la course est gardée, mais l'historique n'est pas marqué vérifié). Ne devine jamais un club.
   5. Écris `historique/NOM_Prenom.txt` au format ci-dessous.
5. **Chiffrer.** D'abord `git pull --rebase origin main` : la commande fusionne avec le fichier publié présent sur le disque, qui doit être à jour (une autre session a pu publier pendant le relevé). Puis `node scripts/roster.mjs historique historique` : affiche le nombre de temps par nageur et, entre parenthèses, celui de la version publiée (⚠ pour un fichier qui ne correspond à aucun nageur de la liste ou dont l'année de naissance diffère de la liste, ⚠ « club des courses non relevé » pour un fichier sans colonne Club), retire les courses nagées pour un autre club (« N nagés pour un autre club, retirés ») — sauf pour un membre actuel né après 2000, dont elles sont gardées avec leur club (« dont N nagés pour un autre club, gardés ») — et écrit `public/data/club-history.json`. Dans l'application, les courses retirées disparaissent aussi chez chacun à l'ouverture suivante. L'historique déjà publié est fusionné : un nageur absent du dossier `historique/` garde ses temps publiés, un fichier présent les remplace. Un fichier plus pauvre que la version publiée (moins de temps, `@@PARTIEL` alors qu'elle est complète, club non relevé alors qu'elle est vérifiée) est écarté avec un ⚠ et la version publiée est gardée : ajoute `--remplacer` seulement si l'utilisateur confirme que ce fichier doit la remplacer. Deux fichiers du même nageur dans le dossier : la commande s'arrête ; garde le plus complet.
6. **Vérifier.** `git status` ne doit montrer que `public/data/club-history.json` ; `grep -c "NOM_D_UN_NAGEUR" public/data/club-history.json` doit renvoyer 0.
7. **Publier.** `git add public/data/club-history.json`, commit « Historique du club (N nageurs) », `git push origin main`. Push refusé (une autre session a publié entre-temps) : `git pull --rebase origin main`. En cas de conflit sur le fichier chiffré (une seule ligne, impossible à fusionner à la main), ne garde aucun des deux côtés : `git checkout origin/main -- public/data/club-history.json` (la version distante), relance la commande de l'étape 5 (elle refusionne le dossier `historique/` avec cette version), puis `git add public/data/club-history.json`, `git rebase --continue` et `git push origin main`. La publication GitHub Pages met l'application à jour ; chaque membre reçoit l'historique à la prochaine ouverture (une seule fois par version publiée, sans doublon avec les résultats déjà présents).
8. **Résumé** pour l'utilisateur : nombre de nageurs, de temps, période couverte, courses retirées car nagées pour un autre club (par nageur), nageurs introuvables, lignes illisibles ou sans club, compétitions d'un autre club dont les places restent à relever.

**Temps d'un autre club des membres nés après 2000** (règle ajoutée le 8 déc. 2026) : les fichiers déjà relevés dans `historique/` contiennent toutes les courses, tous clubs : il suffit de refaire les étapes 5 à 7 pour publier celles d'un autre club des membres actuels nés après 2000 (« dont N nagés pour un autre club, gardés »). Un nageur dont le fichier n'est plus sur cet ordinateur garde la version publiée (sans ces courses) : refais son relevé (étape 4) pour les ajouter.

**Historique complet hors ESN : places et médailles d'un autre club** (décisions du 8 déc. 2026 : les médailles gagnées pour un autre club, avant l'ESN, comptent dans le total du nageur, avec le détail « dont N avec l'ESN », jamais dans les chiffres du club ; l'historique hors ESN de ces nageurs doit être complet, toutes les années). Les temps sont déjà tous publiés (étape 4) ; la page des temps d'un nageur ne donne pas sa place : elle vient de la page de la compétition. La dernière liste de `node scripts/roster.mjs manquants` donne, pour chaque membre actuel né après 2000 venu d'un autre club, les compétitions sans place relevée : **toutes celles d'un autre club**, quelle que soit l'année, et **celles de l'ESN d'avant le 1er sept. 2017** (début habituel du compte des médailles). Le compte est tout ou rien : quand toutes les compétitions d'avant 2017 d'un nageur ont leurs places, ses médailles comptent depuis sa première compétition ; sinon, depuis 2017 (celles d'un autre club depuis 2017 comptent dès que leurs places sont relevées). Pour chaque compétition de la liste, de la plus récente à la plus ancienne :
1. Ouvre sa page de résultats sur swimrankings **dans le navigateur de l'utilisateur** : depuis la liste des compétitions du nageur (onglet « Compétitions » / « Meets » de sa fiche), le lien de la compétition, puis le club sous lequel il a nagé (colonne club de la liste). **Une seule page par compétition** (tous les jours y sont) ; les règles du début valent ici aussi : à un rythme normal, vérification anti-robot validée par l'utilisateur, aucun contournement de la limite de pages. Limite atteinte : arrête-toi, publie ce qui est relevé (étapes 5 à 7) et dis à l'utilisateur combien de compétitions restent ; `manquants` les relistera la prochaine fois. Compétition introuvable ou sans classement publié : note-la dans le résumé, ne devine rien.
2. Sur la ligne du nageur, relève pour chaque course sa **place**, son **tour** et ses **temps de passage**, et complète les colonnes 9 à 11 des lignes de cette compétition dans `historique/NOM_Prenom.txt` (même épreuve, bassin, temps et date ; club inchangé en 8e colonne). Place non affichée : laisse vide, ne devine jamais.
3. Refais les étapes 5 à 7 : l'application complète les courses déjà présentes (places, tours, passages) à l'ouverture suivante, et la fiche affiche les médailles avec le détail « dont N avec l'ESN ». Tant que des places d'un autre club manquent, la fiche indique « autres clubs à venir » et l'historique (filtre Médailles) le nombre de compétitions à relever.

Pour une mise à jour plus tard (nouveaux membres, nouvelle saison) : `node scripts/roster.mjs manquants`, relève ces nageurs, puis refais les étapes 5 à 7 (l'étape 5 commence par récupérer la dernière version : l'application évolue aussi depuis d'autres sessions).

**Même nageur deux fois dans la liste** (autre orthographe ou autre année de naissance sur swimrankings), quand l'utilisateur confirme que c'est la même personne :
1. Garde la fiche qui a le plus de points au total.
2. Ajoute à son fichier `historique/` les temps de l'autre fiche, sans répéter une course déjà là, puis retire l'autre fichier.
3. Dans la liste (`lire`, puis `chiffrer`), supprime la ligne de l'autre fiche. Écris son nom dans la 7e colonne « autres noms » de la fiche gardée : `NOM, Prénom (AAAA)`, plusieurs séparés par « | ».
4. Refais les étapes 5 à 7. `historique` retire alors l'ancienne fiche de l'historique publié. Dans l'application, la fiche en double (temps, objectifs, suivi) est réunie avec celle gardée à la prochaine ouverture.

## Format d'un fichier `historique/NOM_Prenom.txt`

```
@@URL:https://www.swimrankings.net/index.php?page=athleteDetail&athleteId=<ID>
@@GENDER:F
NOM, Prénom (AAAA)
BEL - Ecole Seraing Natation
<Épreuve>	<Bassin>	<Temps>	<Points>	<Date>	<Ville>	<Compétition>	<Club>	<Place>	<Tour>	<Passages>
@@<Épreuve>	<Bassin>	DSQ		<Date>	<Ville>	<Compétition>	<Club>		<Tour>		<Raison>
```

- `@@GENDER:` : `F` ou `M`.
- `@@PARTIEL` (ligne facultative) : historique provisoire, avec seulement les meilleurs temps ESN relevés dans les classements « Meilleurs à vie » du club. Ces pages de classement ne comptent pas dans la limite de pages de swimrankings. `manquants` liste encore ce nageur ; son historique complet remplacera ce fichier.
- Épreuve : `50m Libre`, `100m Dos`, `200m Brasse`, `100m Papillon`, `200m 4 nages`…
- Bassin : `25m` ou `50m`. Temps : `m:ss.cc` ou `ss.cc`, suivi de `M` pour un temps masters, tel qu'écrit sur swimrankings (`2:21.62M`) : l'application garde la marque et affiche « Masters ». Les lignes « Lap » (temps de passage) ne sont pas des courses : ne les relève pas. Points : nombre, ou vide. Date : `11 oct 2025`.
- Club : tel qu'écrit sur swimrankings (`BEL - Ecole Seraing Natation`, `Ecole Seraing Natation`, `ESN`, ou le nom d'un autre club). Seules les courses de l'ESN sont publiées, sauf pour les membres actuels nés après 2000 (aussi celles d'un autre club, avec leur club : temps personnels, hors records du club). La colonne reste dans le fichier publié, en 8e position, avant place, tour et passages : laisse-la vide si le club est introuvable, mais garde sa tabulation dès qu'une colonne suit (sinon la place serait lue comme un club et la course retirée). Quand chaque course a son club, l'en-tête reçoit `@@CLUBS` (historique vérifié).
- Place : le rang du nageur dans l'épreuve (`1`, `2`, `14`…), vide s'il n'est pas affiché. Tour : `Séries`, `Demi-finale`, `Finale` (`Finale B` accepté), vide pour une épreuve en une seule course ou inconnue. Passages : temps cumulés séparés par des espaces (`35.10 1:13.20 1:51.80` pour un 200 m), vide s'ils ne sont pas affichés. Une colonne vide n'est jamais devinée. Dans l'application : places, podiums et médailles, finales, temps de passage de chaque course.
- Disqualification, forfait, abandon (`DSQ`, `DNS`, `DNF`, tels que dans les résultats officiels : fichier LENEX, feuille de résultats ; swimrankings ne les affiche pas) : ligne commencée par `@@`, `DSQ`, `DNS` ou `DNF` à la place du temps, points et place vides, tour relevé, raison de la disqualification en 12e colonne (après les passages, vide si elle n'est pas donnée). Le `@@` masque la ligne aux versions de l'application d'avant le 20 nov. 2026 (elles y auraient lu les passages des lignes suivantes comme des courses). Dans l'application : badge DSQ / FOR / ABD sur la fiche, raison sur la course, jamais comptée dans les records ni les médailles.
- Colonnes séparées par une **tabulation**, une course par ligne, sans ligne d'en-tête de tableau.

Exemple (fictif) :

```
@@URL:https://www.swimrankings.net/index.php?page=athleteDetail&athleteId=1234567
@@GENDER:F
DUPONT, Emma (2014)
BEL - Ecole Seraing Natation
100m Libre	25m	1:31.08	171	11 oct 2025	Liège	Meeting d'automne	BEL - Ecole Seraing Natation	3	Finale	43.90
100m Libre	25m	1:35.40	148	14 déc 2024	Seraing	Coupe de Noël	BEL - Ecole Seraing Natation	12
50m Dos	50m	45.12	180	14 juin 2023	Namur	Meeting de Namur	BEL - Club Exemple Natation
@@100m Dos	25m	DSQ		14 déc 2024	Seraing	Coupe de Noël	BEL - Ecole Seraing Natation		Séries		6.4 - Ne pas toucher le mur lors du virage
```

(La dernière course, nagée pour un autre club avant l'arrivée à l'ESN : Emma, née en 2014 et membre actuelle, la garde comme temps personnel — marque « Autre club », jamais un record du club. Pour un ancien membre ou un nageur né en 2000 ou avant, elle est retirée à la publication.)
