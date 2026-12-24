import { useMemo, useState } from 'react';
import { encode } from 'uqr';

/** Adresse de l'application (sans page ni paramètre). */
export function appUrl(): string {
  return `${location.origin}${location.pathname}`;
}

/** Lien d'invitation : adresse de l'application avec la clé du club gardée sur ce téléphone. */
function inviteLink(): string {
  return inviteUrl(getState().settings.club?.code, appUrl());
}

/** Lien de la démonstration (nageurs fictifs, aucune donnée du club) : à montrer à d'autres clubs. */
export function demoUrl(): string {
  return `${appUrl()}?demo`;
}
import { SheetLayout, overlay } from './ui';
import { getState } from '../store/store';
import { inviteUrl } from '../lib/clubKey';
import { isDemo } from '../lib/demo';
import { Icon } from './Icon';

/** QR code dessiné en SVG (un seul tracé, bords nets, marge blanche réglementaire de 4 modules). */
function QrCode({ text, label }: { text: string; label: string }) {
  const { path, size } = useMemo(() => {
    const qr = encode(text, { ecc: 'M', border: 0 });
    let d = '';
    qr.data.forEach((row, y) =>
      row.forEach((on, x) => {
        if (on) d += `M${x + 4} ${y + 4}h1v1h-1z`;
      }),
    );
    return { path: d, size: qr.size + 8 };
  }, [text]);
  return (
    <svg className="qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#0b1630" />
    </svg>
  );
}

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });

/** Affiche à imprimer ou à envoyer : logo du club, QR code, consigne (PNG 1200 × 1600). */
async function qrPoster(link: string): Promise<Blob> {
  const qr = encode(link, { ecc: 'M', border: 0 });
  const W = 1200;
  const H = 1600;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, W, H);
  const logo = await loadImage('./brand/esn-competition.png');
  const lw = 560;
  const lh = (lw * logo.height) / logo.width;
  g.drawImage(logo, (W - lw) / 2, 90, lw, lh);
  const size = 860;
  const n = qr.size + 8;
  const m = size / n;
  const x0 = (W - size) / 2;
  const y0 = 90 + lh + 50;
  g.fillStyle = '#0b1630';
  qr.data.forEach((row, y) =>
    row.forEach((on, x) => {
      if (on) g.fillRect(Math.floor(x0 + (x + 4) * m), Math.floor(y0 + (y + 4) * m), Math.ceil(m), Math.ceil(m));
    }),
  );
  await document.fonts?.ready;
  g.textAlign = 'center';
  g.fillStyle = '#14254d';
  g.font = '700 60px "Barlow Condensed", "Barlow", system-ui, sans-serif';
  g.fillText('Scannez pour ouvrir l’application', W / 2, y0 + size + 80);
  g.fillStyle = '#4a5568';
  g.font = '400 38px "Barlow", system-ui, sans-serif';
  g.fillText('Résultats, records et progression des nageurs de l’ESN', W / 2, y0 + size + 140);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('image'))), 'image/png'));
}

function ShareSheet({ close, demo = isDemo() }: { close: () => void; demo?: boolean }) {
  const link = demo ? demoUrl() : inviteLink();
  const [copied, setCopied] = useState(false);
  // Sans clé sur ce téléphone (accès à renouveler), le lien n'ouvrirait pas l'application
  if (!demo && (!getState().settings.club?.code || getState().settings.club?.expired))
    return (
      <SheetLayout title="Partager aux parents" onCancel={close} cancelLabel="Fermer">
        <div className="invite">
          <p className="invite-lead">Ce téléphone n’a pas de lien d’invitation à jour : rouvrez celui reçu d’un parent du club (onglet Club), puis revenez ici pour le partager.</p>
        </div>
      </SheetLayout>
    );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      overlay.toast('Lien copié', '🔗');
    } catch {
      overlay.toast('Copie impossible : touchez longuement le lien pour le copier', '⚠️');
    }
  };
  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'ESN Compétition',
          text: demo
            ? 'Découvrez ESN Compétition, l’application compétition de l’ESN Seraing (démo avec des nageurs fictifs) :'
            : 'Les résultats, records et la progression des nageurs de l’ESN, dans l’application ESN Compétition :',
          url: link,
        });
        return;
      } catch (e) {
        if ((e as Error)?.name === 'AbortError') return;
      }
    }
    await copy();
  };

  const saveImage = async () => {
    try {
      const blob = await qrPoster(link);
      const file = new File([blob], 'qr-code-esn-competition.png', { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: 'QR code ESN Compétition' });
          return;
        } catch (e) {
          if ((e as Error)?.name === 'AbortError') return;
        }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch {
      overlay.toast('Image indisponible pour le moment', '⚠️');
    }
  };

  return (
    <SheetLayout title={demo ? 'Partager la démo' : 'Partager aux parents'} onCancel={close} cancelLabel="Fermer">
      <div className="invite">
        <QrCode text={link} label={demo ? 'QR code de la démo d’ESN Compétition' : 'QR code d’ESN Compétition'} />
        <p className="invite-lead">
          {demo
            ? 'Montrez l’application à un autre club, à un entraîneur ou à un nouveau parent : ce lien ouvre la démo, avec des nageurs fictifs et aucune donnée du club.'
            : 'Montrez ce QR code à un autre parent du club : il le scanne avec l’appareil photo de son téléphone et arrive aussitôt sur les nageurs de l’ESN.'}
        </p>
        <button className="btn block" onClick={share}>
          <Icon name="share" /> Partager le lien
        </button>
        <button className="btn ghost block" onClick={copy}>
          <Icon name={copied ? 'check' : 'link'} /> {copied ? 'Lien copié' : 'Copier le lien'}
        </button>
        <button className="btn ghost block" onClick={saveImage}>
          <Icon name="download" /> Image du QR code
        </button>
        <p className="invite-link" aria-label={demo ? 'Lien de la démo' : 'Lien d’invitation'}>
          {link}
        </p>
        <div className="section-foot">
          {demo
            ? 'Ce lien ne contient pas la clé du club : il peut circuler librement. Les familles du club reçoivent leur lien d’invitation d’un autre parent.'
            : 'Ce lien contient la clé du club : il ouvre l’application, sans compte ni mot de passe. Ne le partagez qu’avec des familles du club (groupe WhatsApp du club, e-mail aux parents), jamais sur un site ou un réseau public.'}
        </div>
      </div>
    </SheetLayout>
  );
}

/** Partager l'application : QR code, lien et affiche de l'adresse du site. */
export function openShareApp() {
  overlay.sheet((close) => <ShareSheet close={close} />);
}

/** Partager la démonstration (lien sans clé), depuis l'application du club comme depuis la démo. */
export function openShareDemo() {
  overlay.sheet((close) => <ShareSheet close={close} demo />);
}
