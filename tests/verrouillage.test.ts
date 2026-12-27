import { afterEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { encryptRoster, type EncryptedRoster, type Roster } from '../src/lib/roster';

/*
 * Clé du club changée : un appareil qui n'a pas ouvert le nouveau lien d'invitation est verrouillé (liste du club,
 * courses et classements effacés) ; le nouveau lien rend l'accès et les nageurs suivis. Noms et clés fictifs.
 */

const OLD = 'ESN-AAAA-BBBB-CCCC';
const NEW = 'ESN-DDDD-EEEE-FFFF';

const ROSTER: Roster = {
  club: 'Ecole Seraing Natation',
  updated: '2026-12-20',
  groups: [{ id: 'A', name: 'Groupe A' }],
  members: [
    { lastName: 'DUPONT', firstName: 'Emma', birthYear: 2012, gender: 'F', group: 'A' },
    { lastName: 'MARTIN', firstName: 'Jules', birthYear: 2014, gender: 'M', group: 'A' },
    { lastName: 'PETIT', firstName: 'Zoé', birthYear: 2015, gender: 'F', group: 'A' },
  ],
};

let published: EncryptedRoster | null = null;

function stubBrowser() {
  vi.stubGlobal('indexedDB', new IDBFactory());
  const m = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) });
  vi.stubGlobal('window', {
    location: { hash: '', pathname: '/', search: '', href: 'http://localhost/' },
    history: { state: null, pushState() {}, replaceState() {}, back() {} },
    addEventListener() {},
    removeEventListener() {},
    scrollTo() {},
  });
  vi.stubGlobal('document', { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} });
  vi.stubGlobal('navigator', { onLine: true, userAgent: 'test' });
  vi.stubGlobal('fetch', async (url: string) =>
    String(url).includes('club-roster') && published ? { ok: true, json: async () => JSON.parse(JSON.stringify(published)) } : { ok: false, json: async () => null },
  );
}

const settle = () => new Promise((r) => setTimeout(r, 30));

/** Appareil ouvert avec l'ancienne clé : Jules (son enfant) et Emma suivis, Jules affiché. */
async function setup() {
  vi.resetModules();
  stubBrowser();
  published = await encryptRoster(ROSTER, OLD, 1000);
  const store = await import('../src/store/store');
  await store.initStore();
  const club = await import('../src/screens/Club');
  expect(await club.ensureClub(OLD)).toBe(true);
  await settle();
  const by = (first: string) => store.getState().swimmers.find((s) => s.firstName === first)!;
  store.actions.follow(by('Emma').id, true);
  store.actions.updateSwimmer(by('Jules').id, { relation: 'child', favorite: true });
  store.actions.selectSwimmer(by('Jules').id);
  store.actions.updateSettings({ theme: 'dark' });
  return { ...store, ...club, by };
}

describe('clé du club changée : appareil verrouillé', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('nouvelle liste illisible avec la clé gardée : liste du club effacée, page du lien d’invitation', async () => {
    const { getState, refreshClubRoster } = await setup();
    expect(getState().swimmers).toHaveLength(3);
    published = await encryptRoster(ROSTER, NEW, 1000);
    await refreshClubRoster();
    const s = getState();
    expect(s.swimmers).toEqual([]);
    expect(s.swims).toEqual([]);
    expect(s.meets).toEqual([]);
    expect(s.rankings).toBeUndefined();
    expect(s.officialRecords).toBeUndefined();
    expect(s.settings.club).toBeUndefined();
    // Page d'accueil (lien d'invitation) : aucun nageur, pas encore « accueilli »
    expect(s.settings.onboarded).toBe(false);
    expect(s.settings.theme).toBe('dark');
    // Gardés : l'ancienne clé (réessayée) et les noms des nageurs suivis, rien d'autre de la liste
    expect(s.settings.lockedOut?.code).toBe(OLD);
    expect(s.settings.lockedOut?.followed.map((f) => f.firstName).sort()).toEqual(['Emma', 'Jules']);
    expect(s.settings.lockedOut?.selected?.firstName).toBe('Jules');
    expect(JSON.stringify(s)).not.toContain('PETIT');
  });

  it('l’ancienne clé seule ne rouvre rien ; le nouveau lien rend la liste et les nageurs suivis', async () => {
    const { getState, refreshClubRoster, ensureClub, by } = await setup();
    published = await encryptRoster(ROSTER, NEW, 1000);
    await refreshClubRoster();
    expect(await ensureClub()).toBe(false);
    expect(getState().swimmers).toEqual([]);

    expect(await ensureClub(NEW)).toBe(true);
    await settle();
    const s = getState();
    expect(s.swimmers).toHaveLength(3);
    expect(s.settings.club?.code).toBe(NEW);
    expect(by('Emma').favorite).toBe(true);
    expect(by('Jules').relation).toBe('child');
    expect(by('Zoé').favorite).toBe(false);
    expect(s.settings.selectedSwimmerId).toBe(by('Jules').id);
    expect(s.settings.onboarded).toBe(true);
    expect(s.settings.lockedOut).toBeUndefined();
  });

  it('fichier du club republié avec l’ancienne clé (erreur de publication) : l’appareil se rouvre seul', async () => {
    const { getState, refreshClubRoster, ensureClub, by } = await setup();
    published = await encryptRoster(ROSTER, NEW, 1000);
    await refreshClubRoster();
    published = await encryptRoster(ROSTER, OLD, 1000);
    expect(await ensureClub()).toBe(true);
    await settle();
    expect(getState().swimmers).toHaveLength(3);
    expect(by('Emma').favorite).toBe(true);
  });

  it('appareil marqué « clé périmée » par une version précédente : verrouillé à l’ouverture', async () => {
    const { getState, updateSettings, refreshClubRoster } = await setup().then((x) => ({ ...x, updateSettings: x.actions.updateSettings }));
    published = await encryptRoster(ROSTER, NEW, 1000);
    updateSettings({ club: { ...getState().settings.club!, expired: true } });
    await refreshClubRoster();
    expect(getState().swimmers).toEqual([]);
    expect(getState().settings.lockedOut?.code).toBe(OLD);
  });
});
