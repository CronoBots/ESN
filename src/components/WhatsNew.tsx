import { useSyncExternalStore } from 'react';
import { formatDate, formatLongDay } from '../lib/dates';
import { capitalize } from '../lib/text';
import { isUnseen, visibleReleases, type NewsItem, type Release } from '../lib/whatsNew';
import { navigate } from '../router';
import { useData } from '../store/store';
import { Icon } from './Icon';
import { overlay, Row, SheetLayout } from './ui';

/** Date de la dernière mise à jour vue sur cet appareil. */
const SEEN_KEY = 'esn-nouveautes-vues';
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
    /* stockage indisponible : la carte reviendra à la prochaine ouverture */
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

function WhatsNewSheet({ releases, close }: { releases: Release[]; close: () => void }) {
  return (
    <SheetLayout title="Nouveautés" onCancel={close} cancelLabel="Fermer">
      {releases.map((r) => (
        <section key={r.date} className="whats-new-release">
          <h3>{capitalize(formatLongDay(r.date))}</h3>
          <div className="card whats-new-list">
            {r.items.map((i) => (
              <NewsRow key={i.title} item={i} onOpen={close} />
            ))}
          </div>
        </section>
      ))}
    </SheetLayout>
  );
}

function openWhatsNew(releases: Release[]) {
  markSeen(releases[0].date);
  overlay.sheet((close) => <WhatsNewSheet releases={releases} close={close} />);
}

/** Accueil : la dernière mise à jour en trois nouveautés, tant qu'elle n'a pas été vue. */
export function WhatsNewCard() {
  const { releases, latest, unseen } = useWhatsNew();
  if (!unseen) return null;
  const total = releases.reduce((n, r) => n + r.items.length, 0);
  return (
    <section className="card whats-new" aria-labelledby="nouveautes">
      <header className="whats-new-head">
        <div className="grow">
          <h2 id="nouveautes">Quoi de neuf ?</h2>
          <p>Mise à jour du {formatDate(latest.date)}</p>
        </div>
        <button className="whats-new-close" aria-label="Masquer les nouveautés" onClick={() => markSeen(latest.date)}>
          <Icon name="close" />
        </button>
      </header>
      <div className="whats-new-list">
        {latest.items.slice(0, 3).map((i) => (
          <NewsRow key={i.title} item={i} />
        ))}
      </div>
      <button className="whats-new-all" onClick={() => openWhatsNew(releases)}>
        {`Voir les ${total}\u00a0nouveautés`}
      </button>
    </section>
  );
}

/** La même liste en une ligne : bas de l'Accueil une fois la carte vue, et Réglages (`always`). */
export function WhatsNewRow({ always = false }: { always?: boolean }) {
  const { releases, latest, unseen } = useWhatsNew();
  if (unseen && !always) return null;
  const row = <Row icon="sparkles" iconBg="#2357d0" title="Nouveautés de l’application" sub={`Mise à jour du ${formatDate(latest.date)}`} chevron onClick={() => openWhatsNew(releases)} />;
  return always ? row : <div className="list whats-new-line">{row}</div>;
}
