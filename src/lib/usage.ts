import { pushRpc } from './pushKey';

/**
 * Compteur d'utilisation anonyme : une fois par jour au plus, ce téléphone ajoute 1 au compteur du jour (type
 * d'appareil, application installée ou non, accès du club ou visiteur). Aucun identifiant n'est créé ni envoyé :
 * le téléphone garde seulement la date de son dernier envoi, pour savoir s'il est le premier de la semaine, du mois,
 * ou le tout premier (« nouveaux téléphones »). Désactivable dans Réglages.
 */

const STORE = 'esn-usage';
const OFF = 'esn-usage-off';

export type Platform = 'iphone' | 'ipad' | 'android' | 'ordinateur' | 'autre';
export type Audience = 'club' | 'visiteur' | 'demo';

interface UsageMark {
  day: string;
  week: string;
  month: string;
}

export function platformOf(ua: string, touchPoints = 0): Platform {
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1)) return 'ipad';
  if (/iPhone|iPod/.test(ua)) return 'iphone';
  if (/Android/.test(ua)) return 'android';
  if (/Windows|Macintosh|Linux|CrOS/.test(ua)) return 'ordinateur';
  return 'autre';
}

/** Application ouverte depuis l'écran d'accueil (installée). */
export function installedApp(): boolean {
  return window.matchMedia?.('(display-mode: standalone), (display-mode: window-controls-overlay)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
}

/** Semaine ISO : « 2026-W52 ». */
export function isoWeek(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  const wd = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - wd + 3);
  const y = d.getUTCFullYear();
  const first = new Date(Date.UTC(y, 0, 4));
  const week = 1 + Math.round(((d.getTime() - first.getTime()) / 86400000 - 3 + ((first.getUTCDay() + 6) % 7)) / 7);
  return `${y}-W${String(week).padStart(2, '0')}`;
}

/** Ce qu'il faut envoyer aujourd'hui (null : déjà envoyé aujourd'hui). */
export function usageDue(prev: UsageMark | null, day: string): { mark: UsageMark; weekFirst: boolean; monthFirst: boolean; isNew: boolean } | null {
  if (prev?.day === day) return null;
  const mark = { day, week: isoWeek(day), month: day.slice(0, 7) };
  return { mark, weekFirst: prev?.week !== mark.week, monthFirst: prev?.month !== mark.month, isNew: !prev };
}

export function usageOff(): boolean {
  try {
    return localStorage.getItem(OFF) === '1';
  } catch {
    return false;
  }
}

export function setUsageOff(off: boolean): void {
  try {
    if (off) localStorage.setItem(OFF, '1');
    else localStorage.removeItem(OFF);
  } catch {
    /* stockage indisponible */
  }
}

/** Envoi du jour (silencieux, jamais bloquant). Pas en développement ni dans un navigateur piloté (tests). */
export async function pingUsage(today: string, audience: Audience, installed: boolean): Promise<void> {
  if (usageOff() || navigator.webdriver || /^(localhost|127\.|192\.168\.)/.test(location.hostname)) return;
  let prev: UsageMark | null = null;
  try {
    prev = JSON.parse(localStorage.getItem(STORE) ?? 'null');
  } catch {
    prev = null;
  }
  const due = usageDue(prev, today);
  if (!due) return;
  const r = await pushRpc('esn_usage_ping', {
    p_platform: platformOf(navigator.userAgent, navigator.maxTouchPoints),
    p_installed: installed,
    p_audience: audience,
    p_week_first: due.weekFirst,
    p_month_first: due.monthFirst,
    p_new: due.isNew,
  });
  if (r.ok) {
    try {
      localStorage.setItem(STORE, JSON.stringify(due.mark));
    } catch {
      /* stockage indisponible : nouvel essai à la prochaine ouverture */
    }
  }
}

/** Avis d'une famille (Réglages › « Une idée, un problème ? ») ; false : refusé ou garde-fou atteint. */
export async function sendFeedback(kind: 'idee' | 'probleme' | 'autre' | 'club', message: string, contact: string, version: string, device: string): Promise<boolean> {
  const r = await pushRpc('esn_feedback_send', { p_kind: kind, p_message: message, p_contact: contact, p_version: version, p_device: device });
  return r.ok && (await r.json()) === true;
}
