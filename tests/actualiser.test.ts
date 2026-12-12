import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * Bouton « Actualiser » et geste « tirer vers le bas » : une seule action relit les résultats, la liste du
 * club et le calendrier, prévient les écrans ouverts et dit ce qui a changé. Modules du réseau simulés.
 */

const calls = vi.hoisted(() => ({ sync: 0, roster: 0, calendar: 0, forget: 0, toasts: [] as [string, string][], celebrate: 0, result: null as unknown, hang: false }));

vi.mock('../src/lib/liveResults', () => ({
  syncLive: vi.fn(async (opts: { force?: boolean }) => {
    calls.sync++;
    if (!opts.force) throw new Error('force attendu');
    if (calls.hang) await new Promise(() => {});
    if (calls.result instanceof Error) throw calls.result;
    return calls.result;
  }),
  forgetMeetDocs: () => void calls.forget++,
}));
vi.mock('../src/screens/Club', () => ({ refreshClubRoster: async () => void calls.roster++ }));
vi.mock('../src/components/ClubCalendar', () => ({ reloadClubCalendar: async () => void calls.calendar++ }));
vi.mock('../src/screens/autoResults', () => ({
  resultsMessage: (r: { added: number }, word: string) => `${r.added} ${word}`,
}));
vi.mock('../src/components/ui', () => ({
  overlay: {
    toast: (text: string, icon: string) => void calls.toasts.push([text, icon]),
    celebrate: () => void calls.celebrate++,
  },
}));

const empty = { added: 0, entries: 0, entrySwimmers: [], newMembers: [], pbs: 0, swimmers: [] };

beforeEach(() => {
  Object.assign(calls, { sync: 0, roster: 0, calendar: 0, forget: 0, toasts: [], celebrate: 0, result: empty, hang: false });
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('window', new EventTarget());
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('actualiser l’application', () => {
  it('relit résultats, liste du club et calendrier ; prévient les écrans ouverts ; « Tout est à jour »', async () => {
    const { refreshApp } = await import('../src/components/Refresh');
    const { onAppRefresh } = await import('../src/lib/refreshEvent');
    let heard = 0;
    const off = onAppRefresh(() => heard++);
    await refreshApp();
    off();
    expect([calls.sync, calls.roster, calls.calendar, calls.forget, heard]).toEqual([1, 1, 1, 1, 1]);
    expect(calls.toasts).toHaveLength(1);
    expect(calls.toasts[0][0]).toMatch(/^Tout est à jour \(\d\d:\d\d\)$/);
  });

  it('nouveaux résultats (et record perso) : le message des résultats, la fête', async () => {
    calls.result = { ...empty, added: 3, pbs: 1 };
    const { refreshApp } = await import('../src/components/Refresh');
    await refreshApp();
    expect(calls.toasts).toEqual([['3 nouveau', '🏊']]);
    expect(calls.celebrate).toBe(1);
  });

  it('une seule actualisation à la fois (bouton et geste en même temps)', async () => {
    const { refreshApp } = await import('../src/components/Refresh');
    await Promise.all([refreshApp(), refreshApp()]);
    expect(calls.sync).toBe(1);
  });

  it('hors connexion, ou site des résultats indisponible : un message clair', async () => {
    const { refreshApp } = await import('../src/components/Refresh');
    vi.stubGlobal('navigator', { onLine: false });
    await refreshApp();
    expect(calls.sync).toBe(0);
    expect(calls.toasts[0][0]).toMatch(/^Pas de connexion internet/);
    vi.stubGlobal('navigator', { onLine: true });
    calls.result = new Error('réseau');
    await refreshApp();
    expect(calls.toasts[1][0]).toMatch(/^Résultats indisponibles pour le moment/);
  });

  it('après l’installation d’une nouvelle version : « Application mise à jour » puis les données', async () => {
    const { refreshApp } = await import('../src/components/Refresh');
    await refreshApp({ updated: true });
    expect(calls.sync).toBe(1);
    expect(calls.toasts[0]).toEqual([expect.stringMatching(/^Application mise à jour · Tout est à jour/), '✨']);
  });

  it('réseau très lent : le bouton est libéré au bout du temps maximum, avec un message', async () => {
    vi.useFakeTimers();
    calls.hang = true;
    const { refreshApp, REFRESH_LIMIT_MS } = await import('../src/components/Refresh');
    let over = false;
    void refreshApp().then(() => (over = true));
    await vi.advanceTimersByTimeAsync(REFRESH_LIMIT_MS - 1000);
    expect(over).toBe(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(over).toBe(true);
    expect(calls.toasts).toEqual([[expect.stringMatching(/^Réseau lent : l’actualisation continue en arrière-plan/), '⏳']]);
    // Nouvelle actualisation possible ensuite
    calls.hang = false;
    await refreshApp();
    expect(calls.sync).toBe(2);
  });
});
