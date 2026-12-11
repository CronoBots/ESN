import { describe, expect, it } from 'vitest';
import { findSwimmerEntry, findSwimmerResult, lapsToSplits, parseSheetHeader, splitByEvent, wholeStartList } from '../src/lib/resultSheet';
import { parseMeetDocs } from '../src/lib/liveResults';

// Lectures (OCR) d'une même photo, bruitées comme sur une vraie photo — noms fictifs
const READ_A = `- 7
Be aR RTE A OEE. Ta mé
Meeting d'automne du Club
Epreuve 29
14-11-26 - 15:5 Dames, 100m Libre 11 anse
Points: AQUA 2026 20 Liste résultats
 1. MARTIN, Léa         14 Club Exemple     1:04.98  453  31.51  33.47
 17. DUPONT, Emma        15 Esn ; 1:22.17 224 a res
`;
const READ_B = ` | |
Meeting d'automne du Club
4000 Liège, 13- - 15-11-2026
Epreuve 29
14-11-26 - 15:50 Beue=scan des Liste résultats
 7 17. DUPONT, Emma 15 Esn 1:22.17 224 38.69 43.48
`;

describe('feuilles de résultats affichées (photo)', () => {
  it('lit l’en-tête en combinant les lectures', () => {
    expect(parseSheetHeader([READ_A, READ_B])).toEqual({
      meetName: "Meeting d'automne du Club",
      city: 'Liège',
      startDate: '2026-11-13',
      endDate: '2026-11-15',
      eventNo: 29,
      date: '2026-11-14',
      startTime: '15:50',
      gender: 'F',
      distance: 100,
      stroke: 'FREE',
      round: 'TIM',
    });
  });

  it('trouve et vérifie le temps du nageur', () => {
    const r = findSwimmerResult([READ_A, READ_B], { firstName: 'Emma', lastName: 'Dupont', birthYear: 2015, gender: 'F' })!;
    expect(r).toMatchObject({ place: 17, status: 'OK', timeCs: 8217, points: 224, laps: [3869, 4348], course: 'SCM', verified: true });
    expect(lapsToSplits(r.laps)).toEqual([3869]);
  });

  it('gère les disqualifications et les chiffres sans virgule', () => {
    const t = `Meeting d'automne du Club
4000 Liège, 13- - 15-11-2026
Epreuve 39 15-11-26 - 16:20 Dames, 50m Brasse
 5. DUPONT, Emma 155 Bemis IL 5052 177
disq. DURAND, Zoé 15 Esn 52.37`;
    const emma = findSwimmerResult([t], { firstName: 'Emma', lastName: 'Dupont', gender: 'F' })!;
    expect(emma).toMatchObject({ place: 5, timeCs: 5052, points: 177, verified: true, course: 'SCM' });
    const zoe = findSwimmerResult([t], { firstName: 'Zoé', lastName: 'Durand', gender: 'F' })!;
    expect(zoe).toMatchObject({ status: 'DSQ', timeCs: 5237, place: undefined });
  });

  it('ne trouve rien pour un nageur absent', () => {
    expect(findSwimmerResult([READ_A], { firstName: 'Paul', lastName: 'Absent' })).toBeNull();
  });
});

describe('nom partiellement lu', () => {
  it('accepte un nom coupé si le prénom et l’année correspondent', () => {
    const t = `Epreuve 27 14-11-26 - 15:30 Dames, 50m Dos
.     PONT, Emma                   15 Esn                               42.42 210`;
    const r = findSwimmerResult([t], { firstName: 'Emma', lastName: 'Dupont', birthYear: 2015, gender: 'F' });
    expect(r).toMatchObject({ timeCs: 4242, points: 210, verified: true });
    // sans année concordante : pas de correspondance partielle
    expect(findSwimmerResult([t], { firstName: 'Emma', lastName: 'Dupont', birthYear: 2012, gender: 'F' })).toBeNull();
  });
});

describe('place illisible', () => {
  it('déduit la place des lignes voisines', () => {
    const t = `Epreuve 27 14-11-26 - 15:30 Dames, 50m Dos
5 MARTIN, Léa 15 Club Exemple 38.48 281
:. DUPONT, Emma 15 Esn 42.42 210
3. DURAND, Zoé 15 Club 42.92 203
4. PETIT, Ana 15 Club 45.14 174
5. ROBERT, Lou 15 Club 45.64 168`;
    const r = findSwimmerResult([t], { firstName: 'Emma', lastName: 'Dupont', birthYear: 2015, gender: 'F' })!;
    expect(r).toMatchObject({ place: 2, timeCs: 4242 });
  });
});

describe('listes de départ (PDF des compétitions)', () => {
  const START = `Meeting d'automne
4000 Liège, 13- - 15-11-2026
Epreuve 9   Messieurs, 100m Brasse   11 ans et plus
13-11-26 - 19:15   Liste des séries
AN
Série 2 de 3
1 MARTIN, Lucas   12   Club Exemple   1:31.20
3 DUPONT, Hugo   14   Esn   1:25.78
4 DUPONT, Hugo   11   Autre Club   NT
Splash Meet Manager   Page 1`;

  it('retrouve la série, la ligne et le temps d’engagement', () => {
    expect(findSwimmerEntry(START, { firstName: 'Hugo', lastName: 'Dupont', birthYear: 2014, gender: 'M' })).toMatchObject({
      heat: 2,
      lane: 3,
      entryCs: 8578,
    });
    // Homonyme d'une autre année : seule la bonne ligne compte
    expect(findSwimmerEntry(START, { firstName: 'Hugo', lastName: 'Dupont', birthYear: 2011, gender: 'M' })).toMatchObject({
      heat: 2,
      lane: 4,
      entryCs: undefined,
    });
    expect(findSwimmerEntry(START, { firstName: 'Léa', lastName: 'Dupont', birthYear: 2014, gender: 'F' })).toBeNull();
    const h = parseSheetHeader([START]);
    expect(h).toMatchObject({ eventNo: 9, distance: 100, stroke: 'BREAST', gender: 'M', date: '2026-11-13', startTime: '19:15' });
  });

  it('dates avec des barres et séries éliminatoires (livetiming de la fédération)', () => {
    const fed = `Championnats de Belgique Test 2026
Bastogne, 20 - 22/11/2026
Epreuve 75   Garçons, 200m Brasse   Jeunesse/Jeugd 2
22/11/2026 - 16:20   Liste des séries
AN
Série 1 de 4
5 DUPONT, Hugo   12   Esn   2:52.81`;
    expect(parseSheetHeader([fed])).toMatchObject({ eventNo: 75, distance: 200, stroke: 'BREAST', gender: 'M', round: 'TIM', date: '2026-11-22', startTime: '16:20' });
    expect(findSwimmerEntry(fed, { firstName: 'Hugo', lastName: 'Dupont', birthYear: 2012, gender: 'M' })).toMatchObject({ heat: 1, lane: 5, entryCs: 17281 });
    const heats = fed.replace('Epreuve 75', 'Epreuve 1').replace('22/11/2026 - 16:20   Liste des séries', '20/11/2026 - 8:30   Liste des séries Eliminatoires');
    expect(parseSheetHeader([heats])).toMatchObject({ round: 'HEAT', date: '2026-11-20', startTime: '08:30' });
    expect(parseSheetHeader([fed.replace('Liste des séries', 'Liste des résultats Finale')]).round).toBe('FINAL');
    expect(parseSheetHeader([fed.replace('Liste des séries', 'Liste des résultats Finale directe')]).round).toBe('TIM');
  });

  it('feuilles en anglais, allemand et néerlandais (compétitions au Luxembourg, en Flandre)', () => {
    // Anglais (Splash Meet Manager réglé en anglais)
    const en = `Christmas Cup Test
Luxembourg, 12/12/2026 - 13/12/2026
Event 7   Boys, 100m Breaststroke   12 years and older
12.12.2026 - 15:30   Start List
Heat 2 of 4
3 DUPONT, Hugo   14   Ecole Seraing Natation   1:25.78`;
    expect(parseSheetHeader([en])).toMatchObject({ eventNo: 7, distance: 100, stroke: 'BREAST', gender: 'M', date: '2026-12-12', startTime: '15:30' });
    expect(findSwimmerEntry(en, { firstName: 'Hugo', lastName: 'Dupont', birthYear: 2014, gender: 'M' })).toMatchObject({ heat: 2, lane: 3, entryCs: 8578 });
    expect(parseSheetHeader([en.replace('Boys, 100m Breaststroke', 'Girls, 200m Individual Medley')])).toMatchObject({ distance: 200, stroke: 'IM', gender: 'F' });
    expect(parseSheetHeader([en.replace('Boys, 100m Breaststroke', 'Women, 50m Freestyle Heats')])).toMatchObject({ distance: 50, stroke: 'FREE', gender: 'F', round: 'HEAT' });
    expect(parseSheetHeader([en.replace('Boys, 100m Breaststroke', 'Men, 50m Butterfly Final')])).toMatchObject({ stroke: 'FLY', gender: 'M', round: 'FINAL' });
    expect(parseSheetHeader([en.replace('Boys, 100m Breaststroke', 'Men, 50m Backstroke Timed Final')])).toMatchObject({ stroke: 'BACK', round: 'TIM' });
    // Allemand : le sexe après la nage
    const de = `Wettkampf 5 - 200m Lagen Mädchen
Lauf 1 von 3
4 DUPONT, Léa   14   Ecole Seraing Natation   3:05.10`;
    expect(parseSheetHeader([de])).toMatchObject({ eventNo: 5, distance: 200, stroke: 'IM', gender: 'F' });
    expect(findSwimmerEntry(de, { firstName: 'Léa', lastName: 'Dupont', birthYear: 2014, gender: 'F' })).toMatchObject({ heat: 1, lane: 4, entryCs: 18510 });
    expect(parseSheetHeader(['Wettkampf 3 - 100m Rücken Männer'])).toMatchObject({ distance: 100, stroke: 'BACK', gender: 'M' });
    // Néerlandais
    expect(parseSheetHeader(['Wedstrijd 2   Heren, 50m Vrije slag'])).toMatchObject({ eventNo: 2, distance: 50, stroke: 'FREE', gender: 'M' });
    expect(parseSheetHeader(['Wedstrijd 4   Meisjes, 100m Vlinderslag'])).toMatchObject({ distance: 100, stroke: 'FLY', gender: 'F' });
    // Relais : jamais pris pour une épreuve individuelle
    expect(parseSheetHeader(['Event 9   Mixed, 4 x 50m Freestyle']).distance).toBeUndefined();
  });

  it('plusieurs classements sur la feuille (par catégorie, puis par âge) et prénom réduit à l’initiale', () => {
    const sheet = `Championnat de district Test
Bastogne, 17 - 18/10/2026
Epreuve 9   Dames, 200m Brasse   11 ans et plus
17/10/2026 - 11:15   Liste résultats
Rang   AN   Temps   Pts   50m   100m   150m   200m
Benjamin classement district
1. MARTIN, Léa   14   Club Exemple   3:09.50 341   43.91   47.37   50.20   48.02
2. DUPONT-LAMBERT, E.   15   Esn   3:20.93 286   45.16   50.46   53.80   51.51
Benjamin 11
1. DUPONT-LAMBERT, E.   15   Esn   3:20.93 286   45.16   50.46   53.80   51.51
Benjamin 12
1. MARTIN, Léa   14   Club Exemple   3:09.50 341   43.91   47.37   50.20   48.02`;
    const h = parseSheetHeader([sheet]);
    expect(h).toMatchObject({ eventNo: 9, distance: 200, stroke: 'BREAST', gender: 'F', date: '2026-10-17', startTime: '11:15' });
    // Classement par âge (le dernier), comme le fichier officiel ; prénom « E. » : nom complet et année vérifiés
    expect(findSwimmerResult([sheet], { firstName: 'Emma', lastName: 'Dupont-Lambert', birthYear: 2015, gender: 'F' }, h)).toMatchObject({ timeCs: 20093, place: 1 });
    expect(findSwimmerResult([sheet], { firstName: 'Léa', lastName: 'Martin', birthYear: 2014, gender: 'F' }, h)).toMatchObject({ timeCs: 18950, place: 1 });
    // Même initiale mais autre année : pas elle
    expect(findSwimmerResult([sheet], { firstName: 'Eva', lastName: 'Dupont-Lambert', birthYear: 2013, gender: 'F' }, h)).toBeNull();
  });

  it('feuille de résultats de la fédération : temps d’engagement (I-TIM) avant le temps nagé (S-TIME)', () => {
    const fed = `Championnats de Belgique Test 2026
Bastogne, 20 - 22/11/2026
Epreuve 1   Garçons, 100m Brasse   Jeunesse/Jeugd 2
20/11/2026 - 8:30   Liste résultats Eliminatoires
Points: AQUA 2026
QU PL NAME   YB   CLUB   COUNTRY   I-TIM   S-TIME   WN   50m   100m
Q 1. MARTIN, Lucas   12   Club Exemple   BEL   1:08.98   1:08.96   32.54   36.42
25. DUPONT, Hugo   12   Esn   BEL   1:21.75   1:21.15   37.69   43.46
26. DURAND, Paul   13   Esn   BEL   NT   1:22.40   38.10   44.30`;
    const h = parseSheetHeader([fed]);
    expect(h).toMatchObject({ eventNo: 1, round: 'HEAT', entryColumn: true, date: '2026-11-20', startTime: '08:30' });
    expect(findSwimmerResult([fed], { firstName: 'Hugo', lastName: 'Dupont', birthYear: 2012, gender: 'M' }, h)).toMatchObject({ place: 25, timeCs: 8115, laps: [3769, 4346], verified: true });
    expect(findSwimmerResult([fed], { firstName: 'Lucas', lastName: 'Martin', birthYear: 2012, gender: 'M' }, h)).toMatchObject({ place: 1, timeCs: 6896 });
    // Engagement « NT » : le premier temps est le temps nagé
    expect(findSwimmerResult([fed], { firstName: 'Paul', lastName: 'Durand', birthYear: 2013, gender: 'M' }, h)).toMatchObject({ place: 26, timeCs: 8240 });
  });

  it('liste les feuilles publiées sur la page de la compétition', () => {
    const docs = parseMeetDocs(
      '<a href="StartList_1.pdf">x</a><a href="StartList_2.pdf">x</a><a href="ResultList_1.pdf">x</a><a href="EntryStatistics.pdf">x</a>',
    );
    expect([...docs.results.keys()]).toEqual([1]);
    expect([...docs.starts.keys()]).toEqual([1, 2]);
    expect(docs.stats).toBe('EntryStatistics.pdf');
  });
});

describe('liste de départ de toute la compétition (Splash « StartList_1col »)', () => {
  it('trouve le fichier sur la page : une colonne de préférence, jamais les feuilles par épreuve ni quatre colonnes', () => {
    expect(wholeStartList('<a href="StartList_4col.pdf"></a><a href="StartList_2col.pdf"></a><a href="StartList_1col.pdf"></a>')).toBe('StartList_1col.pdf');
    expect(wholeStartList('<a href="StartList_4col.pdf"></a><a href="StartList_2col.pdf"></a>')).toBe('StartList_2col.pdf');
    expect(wholeStartList('<a href="StartList_4col.pdf"></a>')).toBeUndefined();
    expect(wholeStartList('<a href="StartList_1.pdf"></a><a href="ResultList_1.pdf"></a>')).toBeUndefined();
    expect(parseMeetDocs('<a href="StartList_1col.pdf">x</a>').startList).toBe('StartList_1col.pdf');
  });

  it('coupe la liste par épreuve, en-tête répété en haut de page compris', () => {
    const parts = splitByEvent('Titre\nEvent 1   Women, 50m Freestyle\nHeat 1 of 2\nEvent 2   Men, 50m Freestyle\nHeat 1 of 1\nEvent 1   Women, 50m Freestyle\nHeat 2 of 2');
    expect([...parts.keys()]).toEqual([1, 2]);
    expect(parts.get(1)).toContain('Heat 2 of 2');
    expect(parts.get(1)).not.toContain('Titre');
    expect(parseSheetHeader([parts.get(2)!])).toMatchObject({ eventNo: 2, distance: 50, stroke: 'FREE', gender: 'M' });
  });
});
