import { useEffect, useState, useSyncExternalStore } from 'react';
import { formatDate, formatLongDay } from '../lib/dates';
import { capitalize } from '../lib/text';
import { isUnseen, visibleReleases, type NewsItem, type Release } from '../lib/whatsNew';
import { navigate } from '../router';
import { useData } from '../store/store';
import { Icon } from './Icon';
import { overlay, Row, SheetLayout } from './ui';

/** Date de la dernière mise à jour présentée sur cet appareil. */
const SEEN_KEY = 'esn-nouveautes-presentees';
/** Repli si le stockage est indisponible : vu pour cette ouverture seulement. */
let memory: string | null = null;
const listeners = new Set<() => void>();

function readSeen(): string | null {
  try {
    return localStorage.getItem(SEEN_KEY) ?? memory;
  } catch {
    return memory;
  }
}

function markSeen(date: string) {
  memory = date;
  try {
    localStorage.setItem(SEEN_KEY, date);
  } catch {
    /* stockage indisponible : la présentation reviendra à la prochaine ouverture */
  }
  for (const l of listeners) l();
}

function useWhatsNew() {
  const releases = visibleReleases(!!useData().settings.club?.contact);
  const seen = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    readSeen,
    () => null,
  );
  return { releases, latest: releases[0], unseen: isUnseen(releases[0].date, seen) };
}

function NewsRow({ item, onOpen }: { item: NewsItem; onOpen?: () => void }) {
  const body = (
    <>
      <span className="whats-new-icon" aria-hidden="true">
        <Icon name={item.icon} />
      </span>
      <span className="grow">
        <b>{item.title}</b>
        <small>{item.text}</small>
      </span>
      {item.to && <Icon name="chevronRight" className="chev" />}
    </>
  );
  if (!item.to) return <div className="whats-new-row">{body}</div>;
  return (
    <button
      className="whats-new-row"
      onClick={() => {
        onOpen?.();
        navigate(item.to!);
      }}
    >
      {body}
    </button>
  );
}

function ReleaseList({ releases, close }: { releases: Release[]; close: () => void }) {
  return releases.map((r) => (
    <section key={r.date} className="whats-new-release">
      <h3>{capitalize(formatLongDay(r.date))}</h3>
      <div className="card whats-new-list">
        {r.items.map((i) => (
          <NewsRow key={i.title} item={i} onOpen={close} />
        ))}
      </div>
    </section>
  ));
}

/** Liste complète, ouverte à la demande. */
function WhatsNewSheet({ close }: { close: () => void }) {
  const { releases } = useWhatsNew();
  return (
    <SheetLayout title="Nouveautés" onCancel={close} cancelLabel="Fermer">
      <ReleaseList releases={releases} close={close} />
    </SheetLayout>
  );
}

/** Présentation de la dernière mise à jour : trois nouveautés, puis toute la liste dans la même fenêtre. */
function WhatsNewIntro({ close }: { close: () => void }) {
  const { releases, latest } = useWhatsNew();
  const [all, setAll] = useState(false);
  const total = releases.reduce((n, r) => n + r.items.length, 0);
  return (
    <>
      <div className="sheet-head whats-new-head">
        <div className="grow">
          <h2 className="sheet-title">Quoi de neuf ?</h2>
          <p>Mise à jour du {formatDate(latest.date)}</p>
        </div>
        <button className="whats-new-close" aria-label="Fermer les nouveautés" onClick={close}>
          <Icon name="close" />
        </button>
      </div>
      <div className="sheet-body whats-new-body">
        {all ? (
          <ReleaseList releases={releases} close={close} />
        ) : (
          <div className="card whats-new-list">
            {latest.items.slice(0, 3).map((i) => (
              <NewsRow key={i.title} item={i} onOpen={close} />
            ))}
            {total > 3 && (
              <button className="whats-new-all" onClick={() => setAll(true)}>
                {`Voir les ${total}\u00a0nouveautés`}
              </button>
            )}
          </div>
        )}
      </div>
      <div className="whats-new-foot">
        <button className="btn" onClick={close}>
          Continuer
        </button>
        <p>À revoir quand vous voulez, en bas de l’Accueil et dans Réglages.</p>
      </div>
    </>
  );
}

/** Premiers pas dans l'application : pas de fenêtre de nouveautés par-dessus, elle attend la prochaine ouverture. */
let firstSteps = false;
export function useFirstSteps() {
  useEffect(() => {
    firstSteps = true;
  }, []);
}

/** Accueil : la présentation s'ouvre d'elle-même par-dessus la page, une seule fois par mise à jour. */
export function WhatsNewAuto() {
  const { latest, unseen } = useWhatsNew();
  const date = latest.date;
  useEffect(() => {
    if (!unseen || firstSteps) return;
    // Une autre fenêtre est ouverte (invitation, recherche…) : on attend qu'elle se ferme
    const t = setInterval(() => {
      if (document.hidden || document.querySelector('.sheet, .action-sheet')) return;
      clearInterval(t);
      markSeen(date);
      overlay.sheet((close) => <WhatsNewIntro close={close} />);
    }, 700);
    return () => clearInterval(t);
  }, [unseen, date]);
  return null;
}

/** La liste, à revoir à tout moment : bas de l'Accueil et Réglages (`plain` : déjà dans une liste). */
export function WhatsNewRow({ plain = false }: { plain?: boolean }) {
  const { latest } = useWhatsNew();
  const open = () => {
    markSeen(latest.date);
    overlay.sheet((close) => <WhatsNewSheet close={close} />);
  };
  const row = <Row icon="sparkles" iconBg="#2357d0" title="Nouveautés de l’application" sub={`Mise à jour du ${formatDate(latest.date)}`} chevron onClick={open} />;
  return plain ? row : <div className="list whats-new-line">{row}</div>;
}
