import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { CLUB } from '../src/club';
import { keepClubRaces } from '../src/lib/roster';
import { findSwimmerEntry, findSwimmerResult } from '../src/lib/resultSheet';
import { swimsForClub } from '../src/lib/liveResults';
import { forSelection, memberLine, memberRow, rowClub } from '../src/lib/clubLine';
import { parseSwimrankings } from '../src/lib/swimrankings';

/*
 * Un nageur qui a changé de club n'a que ses résultats nagés pour l'ESN
 * (noms fictifs uniquement).
 */

const HEADER = `@@URL:https://www.swimrankings.net/index.php?page=athleteDetail&athleteId=1234567
@@GENDER:F
DUPONT, Emma (2012)
BEL - Ecole Seraing Natation`;

describe('historique : seulement les courses nagées pour l’ESN', () => {
  it('retire les courses d’un autre club, puis marque l’historique vérifié', () => {
    const text = `${HEADER}
100m Libre\t25m\t1:20.00\t300\t12 oct 2019\tLiège\tMeeting d'automne\tBEL - Club Exemple Natation
100m Libre\t25m\t1:10.00\t400\t11 oct 2025\tSeraing\tMeeting Janus\tBEL - Ecole Seraing Natation
50m Dos\t50m\t40.00\t350\t15 mar 2026\tBastogne\tChampionnat de District\tESN`;
    const r = keepClubRaces(text, CLUB.match);
    expect(r).toMatchObject({ kept: 2, dropped: 1, verified: true });
    expect(r.text).not.toMatch(/Club Exemple/);
    expect(r.text).toMatch(/^@@CLUBS$/m);
    // Les colonnes restent (club, puis place, tour, passages quand ils sont relevés)
    expect(r.text.split('\n').filter((l) => l.includes('\t')).every((l) => l.split('\t').length === 8)).toBe(true);
    const swims = parseSwimrankings(r.text).swims;
    expect(swims.map((s) => s.date)).toEqual(['2025-10-11', '2026-03-15']);
    // Relu (historique déjà publié) : rien ne change, il reste vérifié
    expect(keepClubRaces(r.text, CLUB.match)).toMatchObject({ text: r.text, kept: 2, dropped: 0, verified: true });
  });

  it('lit la place, le tour et les temps de passage relevés sur swimrankings', () => {
    const text = `${HEADER}
200m Libre\t25m\t2:30.00\t400\t11 oct 2025\tSeraing\tMeeting Janus\tBEL - Ecole Seraing Natation\t2\tFinale\t35.10 1:13.20 1:51.80
100m Dos\t50m\t1:20.00\t350\t12 oct 2025\tSeraing\tMeeting Janus\tESN\t12\tSéries\t39.00
50m Brasse\t25m\t40.00\t300\t13 oct 2025\tLiège\tCoupe\tESN\t\t\t`;
    const swims = parseSwimrankings(keepClubRaces(text, CLUB.match).text).swims;
    // Les temps de passage ne deviennent jamais des courses
    expect(swims).toHaveLength(3);
    expect(swims[0]).toMatchObject({ distance: 200, timeCs: 15000, place: 2, round: 'FINAL', splits: [3510, 7320, 11180], splitEvery: 50 });
    expect(swims[1]).toMatchObject({ distance: 100, course: 'LCM', place: 12, round: 'HEAT', splits: [3900], splitEvery: 50 });
    // Colonnes vides : rien d'inventé
    expect(swims[2].place).toBeUndefined();
    expect(swims[2].round).toBeUndefined();
    expect(swims[2].splits).toBeUndefined();
  });

  it('historique sans club par course : gardé tel quel, mais pas vérifié', () => {
    const text = `${HEADER}
100m Libre\t25m\t1:10.00\t400\t11 oct 2025\tSeraing\tMeeting Janus`;
    expect(keepClubRaces(text, CLUB.match)).toMatchObject({ text, kept: 1, dropped: 0, verified: false });
  });
});

describe('recherche automatique : seulement les lignes de l’ESN', () => {
  const emma = { firstName: 'Emma', lastName: 'Dupont', birthYear: 2012, gender: 'F' as const };

  it('feuille de résultats : la ligne d’un autre club n’est pas retenue', () => {
    const other = `Epreuve 27 14-11-26 - 15:30 Dames, 50m Dos
 3. DUPONT, Emma 12 Club Exemple 42.42 210`;
    const esn = `Epreuve 27 14-11-26 - 15:30 Dames, 50m Dos
 3. DUPONT, Emma 12 Esn 42.42 210`;
    expect(findSwimmerResult([other], emma, undefined, CLUB.match)).toBeNull();
    expect(findSwimmerResult([esn], emma, undefined, CLUB.match)).toMatchObject({ timeCs: 4242 });
    // Sans contrôle du club (lecture d'une feuille pour l'affichage), la ligne reste lisible
    expect(findSwimmerResult([other], emma)).toMatchObject({ timeCs: 4242 });
  });

  it('liste de départ : seulement l’inscription pour l’ESN', () => {
    const start = `Série 2 de 3
    4 DUPONT, Emma            12       Club Exemple                 1:23.45
Série 3 de 3
    5 DUPONT, Emma            12       Ecole Seraing Natation       1:20.00`;
    expect(findSwimmerEntry(start, emma, CLUB.match)).toMatchObject({ heat: 3, lane: 5, entryCs: 8000 });
  });

  it('fichier de résultats (LENEX) : le club de la compétition fait foi', () => {
    expect(swimsForClub({ club: 'Ecole Seraing Natation' })).toBe(true);
    expect(swimsForClub({ club: 'ESN' })).toBe(true);
    expect(swimsForClub({ club: 'Club Exemple Natation' })).toBe(false);
    expect(swimsForClub({})).toBe(false);
  });
});

describe('membres du club engagés sous une autre équipe (sélection, autre club)', () => {
  const leo = { firstName: 'Léo', lastName: 'Martin', birthYear: 2014, gender: 'M' as const };

  it('fichier de résultats (LENEX) : sélection comme le club, autre club en temps personnel, même année seulement', () => {
    expect(forSelection({ club: 'DLNL' })).toBe(true);
    expect(forSelection({ club: 'District Liège-Namur-Luxembourg' })).toBe(true);
    expect(forSelection({ club: 'Sélection inconnue', clubCode: 'XYZ' })).toBe(true);
    expect(forSelection({ club: 'Fédération Francophone Belge de Natation', clubCode: 'FFBN' })).toBe(true);
    expect(forSelection({ club: 'Belgium', clubCode: 'BEL' })).toBe(true);
    expect(forSelection({ club: 'Équipe fictive', clubType: 'NATIONALTEAM' })).toBe(true);
    expect(forSelection({ club: 'Club Exemple Natation', clubCode: 'CEN' })).toBe(false);
    expect(memberLine({ club: 'Ecole Seraing Natation' }, leo)).toBe('club');
    expect(memberLine({ club: 'DLNL', birthYear: 2014 }, leo)).toBe('selection');
    expect(memberLine({ club: 'Club Exemple Natation', birthYear: 2014 }, leo)).toBe('other');
    // Autre année, année inconnue : un autre nageur (une équipe réunit plusieurs clubs)
    expect(memberLine({ club: 'DLNL', birthYear: 2013 }, leo)).toBeNull();
    expect(memberLine({ club: 'DLNL' }, leo)).toBeNull();
    // Ancien membre, nageur suivi hors du club : jamais sous une autre équipe
    expect(memberLine({ club: 'DLNL', birthYear: 2014 }, { ...leo, former: true })).toBeNull();
    // Membre né avant 2001 (Masters) : autre club pas gardé, comme dans l'historique ; sélection gardée
    expect(memberLine({ club: 'Club Exemple Natation', birthYear: 1985 }, { birthYear: 1985 })).toBeNull();
    expect(memberLine({ club: 'Belgium', birthYear: 1985 }, { birthYear: 1985 })).toBe('selection');
    // Jamais un nouveau membre de la liste du club
    expect(CLUB.member.test('DLNL')).toBe(false);
  });

  it('feuille PDF : équipe et club lus sur la ligne, année imprimée exigée', () => {
    expect(memberRow('5 MARTIN, Léo   14   DLNL   1:35.06', leo)).toBe('selection');
    expect(memberRow('5 MARTIN, Léo   14   FFBN   1:35.06', leo)).toBe('selection');
    expect(memberRow('5 MARTIN, Léo   14   Club Exemple   1:35.06', leo)).toBe('other');
    expect(memberRow('5 MARTIN, Léo   13   Club Exemple   1:35.06', leo)).toBeNull();
    expect(memberRow('5 MARTIN, Léo   Club Exemple   1:35.06', leo)).toBeNull();
    expect(rowClub('5 MARTIN, Léo   14   Club Exemple   1:35.06', 2014)).toBe('Club Exemple');
    expect(rowClub(' 3. MARTIN, Léo 14 Club Exemple 42.42 210', 2014)).toBe('Club Exemple');
    expect(rowClub('5 MARTIN, Léo   14   NT', 2014)).toBe('autre club');
  });

  // Liste de départ de l'organisateur sur deux colonnes (Splash « StartList_2col ») : deux séries côte à côte
  const sheet = `Lux Christmas Cup
Event 2   Men, 400m Freestyle   2016 and older
12/12/2026   Startlist
YB   YB
Heat 1 of 3   Heat 2 of 3
0   0 LEGRAND, Hugo   11   CEN   NT
2 PETIT, Tom   11   CEN   NT   2 MARTIN, Léo   13   DLNL   6:28.05
3 ROUX, Paul   13   CEN   6:01.10   3 BLANC, Noé   14   CEN   6:20.72
Heat 3 of 3
2 MARTIN, Léo   14   DLNL   5:17.05
4 MOREL, Jules   12   DLNL   5:16.53`;

  it('liste sur deux colonnes : sa série, son couloir et son temps, pas ceux du voisin', () => {
    // Même nom, autre année (série 2) : écarté ; le sien est en série 3
    expect(findSwimmerEntry(sheet, leo, CLUB.lines)).toMatchObject({ heat: 3, lane: 2, entryCs: 31705 });
    // Colonne de gauche : son temps et non celui de la colonne de droite
    expect(findSwimmerEntry(sheet, { firstName: 'Paul', lastName: 'Roux', birthYear: 2013 })).toMatchObject({ heat: 1, lane: 3, entryCs: 36110 });
    // Colonne de droite : la série de droite
    expect(findSwimmerEntry(sheet, { firstName: 'Noé', lastName: 'Blanc', birthYear: 2014 })).toMatchObject({ heat: 2, lane: 3, entryCs: 38072 });
    // Colonne de gauche vide (« 0   0 NOM… ») : à droite
    expect(findSwimmerEntry(sheet, { firstName: 'Hugo', lastName: 'Legrand', birthYear: 2011 })).toMatchObject({ heat: 2, lane: 0 });
    // Un autre club n'est pas l'ESN ni l'équipe du district
    expect(findSwimmerEntry(sheet, { firstName: 'Tom', lastName: 'Petit', birthYear: 2011 }, CLUB.lines)).toBeNull();
  });
});

describe('nouvelle version de l’historique dans l’application', () => {
  beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    const m = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('retire les courses d’historique qui n’y sont plus, sans toucher aux résultats trouvés en direct', async () => {
    vi.resetModules();
    const { initStore, actions, getState, batch } = await import('../src/store/store');
    await initStore();
    const id = actions.addSwimmer({ firstName: 'Emma', lastName: 'DUPONT', gender: 'F', birthYear: 2012, relation: 'child' }).id;
    const old = `${HEADER}
100m Libre\t25m\t1:20.00\t300\t12 oct 2019\tLiège\tMeeting d'automne
100m Libre\t25m\t1:10.00\t400\t11 oct 2025\tSeraing\tMeeting Janus`;
    actions.importSwimrankings({ swimmerId: id }, parseSwimrankings(old).swims, { select: false });
    // Un résultat trouvé en direct, à la même compétition d'un autre club
    const meet2019 = getState().meets.find((m) => m.name === "Meeting d'automne")!;
    batch(() => {
      actions.addSwim({ swimmerId: id, meetId: undefined, context: 'competition', date: '2026-11-14', distance: 50, stroke: 'BACK', course: 'SCM', timeCs: 4242, status: 'OK', round: 'TIM', timing: 'electronic', source: 'live' } as never);
    });
    expect(getState().swims.filter((s) => s.swimmerId === id)).toHaveLength(3);

    // Nouvelle version : la course de 2019 (autre club) n'y est plus
    const next = keepClubRaces(
      `${HEADER}
100m Libre\t25m\t1:20.00\t300\t12 oct 2019\tLiège\tMeeting d'automne\tBEL - Club Exemple Natation
100m Libre\t25m\t1:10.00\t400\t11 oct 2025\tSeraing\tMeeting Janus\tBEL - Ecole Seraing Natation`,
      CLUB.match,
    ).text;
    expect(actions.pruneHistorySwims(id, parseSwimrankings(next).swims)).toBe(1);
    const left = getState().swims.filter((s) => s.swimmerId === id);
    expect(left.map((s) => s.date).sort()).toEqual(['2025-10-11', '2026-11-14']);
    // La compétition restée vide disparaît aussi
    expect(getState().meets.some((m) => m.id === meet2019.id)).toBe(false);
  });
});
