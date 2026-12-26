import type { Swimmer } from '../store/types';
import { seasonShort } from './dates';
import { courseLabel, eventLabel } from './events';
import { rankLabel } from './rankings';
import { gainedLabel, type SeasonRecap } from './seasonRecap';
import { formatTime } from './time';

/**
 * Image du bilan de saison à partager (PNG 1080 × 1350, format portrait des réseaux sociaux) : logo du club,
 * nom du nageur, chiffres de la saison, plus forte progression. Dessinée sur ce téléphone, rien n'est envoyé.
 */

const W = 1080;
const H = 1350;
const BLUE = '#002ca4';
const GREEN = '#015b1c';
const INK = '#14254d';
const MUTED = '#4a5568';
const DISPLAY = '"Barlow Condensed", "Barlow", system-ui, sans-serif';
const TEXT = '"Barlow", system-ui, sans-serif';

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** Réduit la police jusqu'à ce que le texte tienne dans `max` pixels. */
function fit(g: CanvasRenderingContext2D, text: string, weight: number, size: number, family: string, max: number): void {
  let s = size;
  g.font = `${weight} ${s}px ${family}`;
  while (s > 20 && g.measureText(text).width > max) {
    s -= 2;
    g.font = `${weight} ${s}px ${family}`;
  }
}

const plain = (t: string) => t.replace(/\u00a0/g, ' ');

export async function seasonRecapImage(recap: SeasonRecap, swimmer: Swimmer): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d')!;
  await document.fonts?.ready;

  // Fond : blanc, bandeau bleu du club en haut avec une vague
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, W, H);
  const band = g.createLinearGradient(0, 0, W, 460);
  band.addColorStop(0, BLUE);
  band.addColorStop(1, '#1f4fd1');
  g.fillStyle = band;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(W, 0);
  g.lineTo(W, 405);
  g.bezierCurveTo(W * 0.7, 470, W * 0.3, 390, 0, 450);
  g.closePath();
  g.fill();

  // Logo dans une pastille blanche
  try {
    const logo = await loadImage('./brand/esn-competition.png');
    const lw = 250;
    const lh = (lw * logo.height) / logo.width;
    g.fillStyle = '#ffffff';
    roundRect(g, 64, 56, lw + 40, lh + 32, 28);
    g.fill();
    g.drawImage(logo, 84, 72, lw, lh);
  } catch {
    /* sans logo */
  }

  g.textAlign = 'left';
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.font = `600 40px ${TEXT}`;
  g.fillText(`${recap.ongoing ? 'Ma saison' : 'Bilan de la saison'} ${seasonShort(recap.season)}`, 64, 285);
  g.fillStyle = '#ffffff';
  fit(g, `${swimmer.firstName} ${swimmer.lastName}`, 800, 92, DISPLAY, W - 128);
  g.fillText(`${swimmer.firstName} ${swimmer.lastName}`, 64, 370);

  // Chiffres : 2 rangées de 3 tuiles
  const tiles: { label: string; value: string; sub?: string }[] = [
    { label: 'Compétitions', value: String(recap.meets) },
    { label: 'Courses', value: String(recap.races) },
    { label: 'Records perso', value: String(recap.pbs) },
    { label: 'Temps gagné', value: recap.gainedCs ? plain(gainedLabel(recap.gainedCs)) : '–', sub: 'sur ses records' },
    // Sans médaille : la distance nagée plutôt qu'un « 0 »
    recap.medals.total
      ? { label: 'Médailles', value: String(recap.medals.total), sub: `${recap.medals.gold} or · ${recap.medals.silver} argent · ${recap.medals.bronze} bronze` }
      : { label: 'Distance', value: `${(recap.meters / 1000).toLocaleString('fr-BE', { maximumFractionDigits: 1 })} km`, sub: 'en compétition' },
    recap.best
      ? { label: 'Meilleure course', value: `${recap.best.points} pts`, sub: plain(eventLabel(recap.best.swim.distance, recap.best.swim.stroke)) }
      : { label: 'Meilleure course', value: '–' },
  ];
  const tw = (W - 128 - 2 * 24) / 3;
  const th = 190;
  tiles.forEach((t, i) => {
    const x = 64 + (i % 3) * (tw + 24);
    const y = 500 + Math.floor(i / 3) * (th + 20);
    g.fillStyle = '#f2f5fc';
    roundRect(g, x, y, tw, th, 28);
    g.fill();
    g.fillStyle = MUTED;
    g.font = `600 30px ${TEXT}`;
    g.fillText(t.label, x + 28, y + 52);
    g.fillStyle = INK;
    fit(g, t.value, 800, 84, DISPLAY, tw - 56);
    g.fillText(t.value, x + 28, y + 130);
    if (t.sub) {
      g.fillStyle = MUTED;
      fit(g, t.sub, 500, 26, TEXT, tw - 56);
      g.fillText(t.sub, x + 28, y + 168);
    }
  });

  // Encadré : plus forte progression, puis meilleur rang belge
  let y = 500 + 2 * (th + 20) + 4;
  const box = (title: string, main: string, sub: string, color: string) => {
    g.fillStyle = color;
    roundRect(g, 64, y, W - 128, 140, 28);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.font = `600 30px ${TEXT}`;
    g.fillText(title, 96, y + 44);
    g.fillStyle = '#ffffff';
    fit(g, main, 800, 60, DISPLAY, W - 192);
    g.fillText(main, 96, y + 96);
    g.fillStyle = 'rgba(255,255,255,0.9)';
    fit(g, sub, 500, 28, TEXT, W - 192);
    g.fillText(sub, 96, y + 126);
    y += 154;
  };
  if (recap.progress) {
    const p = recap.progress;
    box(
      'Plus forte progression',
      `${plain(eventLabel(p.distance, p.stroke))} : ${formatTime(p.fromCs)} → ${formatTime(p.toCs)}`,
      `−${p.pct.toLocaleString('fr-BE', { maximumFractionDigits: 1 })} % · bassin de ${plain(courseLabel(p.course))}`,
      GREEN,
    );
  }
  if (recap.rank && y + 140 <= H - 125) {
    const r = recap.rank;
    box(`Meilleur classement belge`, `${rankLabel(r.rank)}${r.of ? ` sur ${r.of}` : ''} · ${plain(eventLabel(r.distance, r.stroke))}`, plain(r.label), BLUE);
  }

  // Pied : application et club
  g.fillStyle = MUTED;
  g.font = `500 28px ${TEXT}`;
  g.textAlign = 'center';
  g.fillText(recap.ongoing ? 'Saison en cours · ESN Compétition' : 'ESN Compétition', W / 2, H - 84);
  g.fillStyle = BLUE;
  g.font = `700 30px ${TEXT}`;
  g.fillText('Ecole Seraing Natation', W / 2, H - 44);

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('image'))), 'image/png'));
}
