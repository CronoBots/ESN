import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { AppData, Swimmer } from '../src/store/types';
import type { OfficialRecordsList } from '../src/lib/officialRecords';

/*
 * Écran « Records du club », vue « Liste du club » : la liste officielle du club est affichée telle quelle,
 * sans mention de vérification ni de doute. Rendu côté serveur ; noms et temps fictifs.
 */

const h = vi.hoisted(() => ({ state: null as unknown, query: new URLSearchParams() }));
vi.mock('../src/store/store', async (orig) => ({ ...(await orig<object>()), useData: () => h.state }));
vi.mock('../src/router', () => ({
  navigate: vi.fn(),
  goBack: vi.fn(),
  bindLayers: vi.fn(),
  isLayerAbove: () => false,
  pushLayer: () => 'couche',
  popLayer: vi.fn(),
  useRoute: () => ({ path: '/', query: h.query }),
  href: (p: string) => p,
}));

const { normalizeData } = await import('../src/store/store');
const { ClubRecords } = await import('../src/screens/ClubRecords');

const member = (id: string, firstName: string, lastName: string, extra: Partial<Swimmer> = {}) =>
  ({ id, firstName, lastName, gender: 'F', birthYear: 2012, color: 0, relation: 'club', member: true, createdAt: 0, ...extra }) as Swimmer;

const LIST: OfficialRecordsList = {
  title: 'RECORDS 31.12.2025',
  asOf: '2025-12-31',
  source: 'test',
  records: [
    // Course pas retrouvée dans les résultats relevés, et record signalé douteux : affichés comme les autres
    { section: 'all', gender: 'F', distance: 50, stroke: 'FREE', timeCs: 2744, holder: 'DUPONT Emma', place: 'Liège', course: 'SCM', date: '2025-07-21', verified: false, doubt: 'Temps à vérifier : raison de test.' },
    { section: 'all', gender: 'F', distance: 100, stroke: 'BREAST', timeCs: 7400, holder: 'LEROY Zoé', verified: true },
  ],
};

describe('records du club : liste officielle', () => {
  it('affiche chaque record de la liste sans « Non vérifié » ni « À vérifier »', () => {
    h.state = normalizeData({ swimmers: [member('emma', 'Emma', 'DUPONT', { former: true }), member('ana', 'Ana', 'MARTIN')], meets: [], swims: [], officialRecords: LIST } as Partial<AppData>);
    const page = renderToStaticMarkup(createElement(ClubRecords));
    expect(page).toContain('Liste du club');
    expect(page).toContain('27.44');
    expect(page).toContain('1:14.00');
    expect(page).toContain('Zoé LEROY'); // « NOM Prénom » de la liste écrit « Prénom NOM »
    expect(page).not.toContain('Non vérifié');
    expect(page).not.toContain('À vérifier');
    expect(page).not.toContain('raison de test');
  });

  it('ouverte depuis la ligne d’un record : catégorie d’âge du record et épreuve repérée', () => {
    const list: OfficialRecordsList = {
      ...LIST,
      records: [
        { section: 'all', gender: 'F', distance: 400, stroke: 'FREE', timeCs: 25787, holder: 'DURAND P.' },
        { section: '11', gender: 'F', distance: 400, stroke: 'FREE', timeCs: 30840, holder: 'MARTIN Lina' },
        { section: '11', gender: 'F', distance: 200, stroke: 'IM', timeCs: 16879, holder: 'MARTIN Lina' },
      ],
    };
    h.state = normalizeData({ swimmers: [member('ana', 'Ana', 'MARTIN')], meets: [], swims: [], officialRecords: list } as Partial<AppData>);
    h.query = new URLSearchParams('vue=liste&sexe=F&cat=11&epreuve=400-FREE');
    try {
      const page = renderToStaticMarkup(createElement(ClubRecords));
      // Liste « 11 ans » ouverte, pas « Toutes catégories »
      expect(page).toMatch(/class="chip active" aria-pressed="true">11 ans/);
      expect(page).toContain('Lina MARTIN');
      expect(page).not.toContain('DURAND');
      // L'épreuve du record est surlignée, pas les autres
      expect(page).toMatch(/id="rec-400-FREE" class="row record-row target"/);
      expect(page).toMatch(/id="rec-200-IM" class="row record-row"/);
    } finally {
      h.query = new URLSearchParams();
    }
  });
});
