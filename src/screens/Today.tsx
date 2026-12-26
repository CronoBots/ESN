import { useMemo, useState } from 'react';
import { actions, useData } from '../store/store';
import { hasClubMembers, mySwimmers, swimsOf, usePbFlags } from '../store/hooks';
import { Avatar, Empty, NavBar, Section } from '../components/ui';
import { Icon, type IconName } from '../components/Icon';
import { navigate } from '../router';
import { HeadActions, openClubSection } from '../components/HeadActions';
import { LiveBanner } from '../components/LiveBanner';
import { ClubReminders } from '../components/ClubNews';
import { NextMeetCard } from '../components/NextMeet';
import { AgendaDays } from '../components/Agenda';
import { ClubEventCard, useClubCalendar } from '../components/ClubCalendar';
import { MeetHighlightsCard } from '../components/MeetTimeline';
import { ClubKeyPrompt } from '../components/ClubKey';
import { useWide } from '../components/Desk';
import { agendaItems, type AgendaItem } from '../lib/agenda';
import { clubEventFor, sessionStart, upcomingClubEvents, type ClubCalendar, type ClubEvent } from '../lib/clubCalendar';
import { addDays, formatLongDay, sportAge, todayISO } from '../lib/dates';
import { chronoCompare, countsForRecords, isValidResult, meetTimeline, pointsFor, type TimelineEntry } from '../lib/stats';
import { topRanks } from '../lib/profile';
import { rankLabel } from '../lib/rankings';
import { capitalize } from '../lib/text';
import { ClubWeekendCard } from './ClubWeekend';
import { InstallBanner } from './Install';
import { groupName, openFollow, openFollowPicker } from './Club';
import type { Meet, Swim, Swimmer } from '../store/types';

const NB = '\u00a0';
const andList = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}` : (names[0] ?? ''));

/** Ordre d'une liste fusionnée (plusieurs nageurs suivis) : jour, compétitions et stages d'abord, puis l'heure. */
const RANK: Record<AgendaItem['kind'], number> = { meet: 0, stage: 1, training: 2 };
const byDayThenTime = (a: AgendaItem, b: AgendaItem) =>
  a.start.localeCompare(b.start) || RANK[a.kind] - RANK[b.kind] || (sessionStart(a.time) ?? 0) - (sessionStart(b.time) ?? 0);

/**
 * Onglet Accueil : ce qui se passe maintenant pour les nageurs suivis, dans l'ordre où on le cherche. Le direct,
 * ce qu'il ne faut pas manquer (absence à signaler, séance exceptionnelle, nouveautés du club), la prochaine
 * compétition avec le programme de chacun, la semaine (entraînements de leur groupe, stages), les derniers
 * résultats, puis les nageurs en un coup d'œil (leur fiche complète : onglet Nageur).
 */
export function Today() {
  const data = useData();
  const wide = useWide();
  const today = todayISO();
  const mine = useMemo(() => mySwimmers(data.swimmers), [data.swimmers]);
  const clubMode = hasClubMembers(data.swimmers);
  // Le club a changé de clé et ce téléphone ne l'a pas reçue : lien d'invitation à rouvrir
  const expired = !!data.settings.club?.expired;
  const names = mine.length > 0 && mine.length <= 3 ? ` · ${andList(mine.map((s) => s.firstName))}` : '';
  return (
    <>
      <NavBar title="Accueil" subtitle={`${capitalize(formatLongDay(today))}${names}`} crest wide={wide} action={<HeadActions />} />
      <div className={`page${wide ? ' wide' : ''}`}>
        {expired && (
          <Section title="Accès au club" footer="Vos nageurs suivis et leurs résultats restent sur ce téléphone ; la liste du club et ses mises à jour reviennent avec le lien.">
            <ClubKeyPrompt renew />
          </Section>
        )}
        {mine.length ? <MySwimmersToday swimmers={mine} /> : <Welcome clubMode={clubMode} />}
      </div>
    </>
  );
}

/** Aucun nageur suivi : les choisir, et en attendant la vie du club (direct, semaine, dernier week-end). */
function Welcome({ clubMode }: { clubMode: boolean }) {
  const data = useData();
  const cal = useClubCalendar();
  const today = todayISO();
  const week = useMemo(() => {
    const events = upcomingClubEvents(cal, data.meets, today);
    const clubMeets = data.meets.filter((m) => data.swims.some((s) => s.meetId === m.id));
    // Tout le club : compétitions et stages (les entraînements dépendent du groupe)
    return agendaItems({ cal, meets: clubMeets, events }, today, addDays(today, 6)).filter((it) => it.kind !== 'training');
  }, [cal, data.meets, data.swims, today]);
  return (
    <>
      <div className="card" style={{ marginTop: 8 }}>
        <Empty
          icon="person"
          title={clubMode ? 'Quels nageurs suivre ?' : 'Aucun nageur suivi'}
          text="Choisissez dans la liste du club les nageurs à suivre (vos enfants, leurs coéquipiers…) : leur programme, leurs résultats et les rappels du club s’afficheront ici."
          action={
            <button className="btn" onClick={() => (clubMode ? openFollowPicker() : openFollow())}>
              <Icon name="heart" /> Choisir les nageurs suivis
            </button>
          }
        />
      </div>
      <LiveBanner />
      {week.length > 0 && (
        <Section title="Cette semaine au club" action={<AgendaLink />}>
          <AgendaDays items={week} cal={cal} from={today} />
        </Section>
      )}
      <ClubWeekendCard />
    </>
  );
}

function AgendaLink() {
  return (
    <button className="section-link" onClick={() => navigate('/agenda')}>
      Agenda
    </button>
  );
}

function MySwimmersToday({ swimmers }: { swimmers: Swimmer[] }) {
  const data = useData();
  const cal = useClubCalendar();
  const today = todayISO();
  const ids = useMemo(() => new Set(swimmers.map((s) => s.id)), [swimmers]);

  // Compétitions où un nageur suivi est engagé (programme publié), et ses courses
  const entered = useMemo(() => {
    const m = new Map<string, Swim[]>();
    for (const s of data.swims) if (s.meetId && ids.has(s.swimmerId)) m.set(s.meetId, [...(m.get(s.meetId) ?? []), s]);
    return m;
  }, [data.swims, ids]);

  // Prochaine compétition (ou celle en cours), avec le programme de chacun
  const next = useMemo(() => {
    const meet = data.meets
      .filter((m) => (m.endDate ?? m.startDate) >= today && entered.has(m.id))
      .sort((a, b) => (a.startDate < b.startDate ? -1 : 1))[0];
    if (!meet) return undefined;
    const swims = entered.get(meet.id)!;
    const entries = swimmers
      .map((swimmer) => ({ swimmer, swims: swims.filter((s) => s.swimmerId === swimmer.id).sort(chronoCompare) }))
      .filter((e) => e.swims.length);
    return { meet, entries };
  }, [data.meets, entered, swimmers, today]);

  // Pas encore de programme publié : la prochaine compétition du calendrier du club pour leurs groupes
  const clubEvents = useMemo(
    () => upcomingClubEvents(cal, data.meets, today).filter((ev) => swimmers.some((sw) => clubEventFor(ev, sw))),
    [cal, data.meets, swimmers, today],
  );
  const clubNext: ClubEvent | undefined = next ? undefined : clubEvents[0];

  // La semaine : entraînements de leur groupe, stages, compétitions (sans répéter la carte du dessus)
  const week = useMemo(() => {
    const to = addDays(today, 6);
    const myMeets: Meet[] = data.meets.filter((m) => entered.has(m.id));
    const merged = new Map<string, AgendaItem>();
    for (const sw of swimmers)
      for (const it of agendaItems({ cal, meets: myMeets, events: clubEvents, who: sw }, today, to)) {
        const prev = merged.get(it.key);
        // Séance commune à deux groupes suivis : une ligne, les deux groupes
        if (prev) merged.set(it.key, { ...prev, groups: [...new Set([...prev.groups, ...it.groups])] });
        else merged.set(it.key, it);
      }
    return [...merged.values()].filter((it) => !(next && it.meet?.id === next.meet.id) && !(clubNext && it.event === clubNext)).sort(byDayThenTime);
  }, [cal, data.meets, entered, clubEvents, swimmers, next, clubNext, today]);

  // Compétition en cours : ses résultats sont dans sa carte ; « Derniers résultats » montre la précédente
  const currentId = next && next.meet.startDate <= today ? next.meet.id : undefined;
  const swum = useMemo(() => data.swims.some((s) => ids.has(s.swimmerId) && s.meetId !== currentId && s.date <= today && isValidResult(s)), [data.swims, ids, currentId, today]);

  return (
    <div className="home-cols">
      <div className="col">
        <LiveBanner />
        <NewLayoutCard today={today} />
        <ClubReminders swimmers={swimmers} />
        <InstallBanner />
        {/* La carte ouvre la compétition ; la liste complète est dans l'Agenda (lien de « Cette semaine ») */}
        {next && (
          <Section title={next.meet.startDate <= today ? 'Compétition en cours' : 'Prochaine compétition'}>
            <NextMeetCard meet={next.meet} entries={next.entries} />
          </Section>
        )}
        {clubNext && cal && (
          <Section title={clubNext.start <= today ? 'Compétition en cours' : 'Prochaine compétition'}>
            <ClubEventCard ev={clubNext} cal={cal} />
          </Section>
        )}
        <WeekSection week={week} cal={cal} today={today} noGroup={swimmers.filter((sw) => !sw.group).map((sw) => sw.firstName)} />
      </div>
      <div className="col">
        {swum && (
          <Section
            title="Derniers résultats"
            action={
              <button className="section-link" onClick={() => navigate('/resultats?vue=mine')}>
                Tout voir
              </button>
            }
          >
            <LastResults swimmers={swimmers} skip={currentId} />
          </Section>
        )}
        <Section
          title={swimmers.length > 1 ? 'Mes nageurs' : 'Mon nageur'}
          action={
            <button className="section-link" onClick={() => openFollow()}>
              Modifier
            </button>
          }
        >
          <div className="my-swimmers">
            {swimmers.map((sw) => (
              <SwimmerCard key={sw.id} swimmer={sw} />
            ))}
          </div>
        </Section>
      </div>
    </div>
  );
}

/** Jusqu'à fin février 2027 : la nouvelle organisation en un coup d'œil, pour les familles habituées à l'ancienne. */
const NEW_LAYOUT_KEY = 'esn-vu-nouveaux-onglets';
const NEW_LAYOUT_TABS: { icon: IconName; label: string; text: string }[] = [
  { icon: 'home', label: 'Accueil', text: 'aujourd’hui et cette semaine' },
  { icon: 'calendar', label: 'Agenda', text: 'entraînements et compétitions à venir' },
  { icon: 'trophy', label: 'Résultats', text: 'temps, records et classements' },
  { icon: 'person', label: 'Nageur', text: 'la fiche complète de votre nageur' },
  { icon: 'users', label: 'Club', text: 'infos, horaires, équipement, contact' },
];

function NewLayoutCard({ today }: { today: string }) {
  const [seen, setSeen] = useState(() => {
    try {
      return localStorage.getItem(NEW_LAYOUT_KEY) === '1';
    } catch {
      return true;
    }
  });
  if (seen || today > '2027-02-28') return null;
  const close = () => {
    setSeen(true);
    try {
      localStorage.setItem(NEW_LAYOUT_KEY, '1');
    } catch {
      /* stockage indisponible : la carte reviendra à la prochaine ouverture */
    }
  };
  return (
    <section className="card new-layout" aria-label="Nouvelle organisation de l’application">
      <div className="new-layout-head">
        <Icon name="sparkles" />
        <b>L’application est réorganisée</b>
      </div>
      <ul>
        {NEW_LAYOUT_TABS.map((t) => (
          <li key={t.label}>
            <Icon name={t.icon} />
            <span>
              <b>{t.label}</b> : {t.text}
            </span>
          </li>
        ))}
      </ul>
      <p className="small muted">Réglages (nageurs suivis, notifications) : l’engrenage en haut à droite.</p>
      <button className="btn small" onClick={close}>
        Compris
      </button>
    </section>
  );
}

function WeekSection({ week, cal, today, noGroup }: { week: AgendaItem[]; cal: ClubCalendar | null; today: string; noGroup: string[] }) {
  // Au plus 6 lignes : la suite est dans l'Agenda
  const shown = week.slice(0, 6);
  return (
    <Section title="Cette semaine" action={<AgendaLink />}>
      {shown.length ? (
        <AgendaDays items={shown} cal={cal} from={today} />
      ) : (
        <div className="card pad muted small">
          Rien d’annoncé d’ici 7 jours.{noGroup.length ? '' : ' Les horaires habituels des groupes sont dans l’onglet Club.'}
        </div>
      )}
      {noGroup.length > 0 && (
        // Groupe inconnu (liste du club pas encore à jour) : ses entraînements ne peuvent pas s'afficher ici
        <button className="section-more" onClick={() => openClubSection('horaires')}>
          {noGroup.length > 1 ? `Groupes de ${noGroup.join(' et ')} pas encore connus` : `Groupe de ${noGroup[0]} pas encore connu`} : horaires de
          tous les groupes
        </button>
      )}
      {week.length > shown.length && (
        <button className="section-more" onClick={() => navigate('/agenda')}>
          {week.length - shown.length}
          {NB}autre{week.length - shown.length > 1 ? 's' : ''} dans l’Agenda
        </button>
      )}
    </Section>
  );
}

/**
 * Dernière compétition nagée par chaque nageur suivi (celle en cours exceptée : elle a sa carte au-dessus), une
 * carte par compétition : frères et sœurs à la même compétition sont réunis.
 */
function LastResults({ swimmers, skip }: { swimmers: Swimmer[]; skip?: string }) {
  const data = useData();
  const pbFlags = usePbFlags();
  const today = todayISO();
  const cards = useMemo(() => {
    const byMeet = new Map<string, { swimmer: Swimmer; entry: TimelineEntry }[]>();
    for (const swimmer of swimmers.slice(0, 4)) {
      const timeline = meetTimeline(swimsOf(data.swims, swimmer.id), data.meets, swimmer, pbFlags);
      const entry = [...timeline].reverse().find((e) => e.startDate <= today && (!skip || e.meet?.id !== skip) && e.swims.some(isValidResult));
      if (entry) byMeet.set(entry.key, [...(byMeet.get(entry.key) ?? []), { swimmer, entry }]);
    }
    // La plus récente d'abord ; deux compétitions au plus
    return [...byMeet.values()].sort((a, b) => (a[0].entry.startDate < b[0].entry.startDate ? 1 : -1)).slice(0, 2);
  }, [swimmers, data.swims, data.meets, pbFlags, skip, today]);
  return (
    <div className="stack" style={{ gap: 12 }}>
      {cards.map((items) => (
        <MeetHighlightsCard key={items[0].entry.key} items={items} pbFlags={pbFlags} />
      ))}
    </div>
  );
}

/** Un nageur suivi en un coup d'œil : groupe, âge, meilleurs points, meilleur classement belge ; ouvre sa fiche. */
function SwimmerCard({ swimmer }: { swimmer: Swimmer }) {
  const data = useData();
  const include = data.settings.includeTraining;
  const best = useMemo(() => {
    let pts: number | null = null;
    for (const s of swimsOf(data.swims, swimmer.id)) {
      if (!countsForRecords(s, include)) continue;
      const p = pointsFor(s, swimmer);
      if (p != null && (pts == null || p > pts)) pts = p;
    }
    return pts;
  }, [data.swims, swimmer, include]);
  const rank = useMemo(() => topRanks(data.rankings, swimmer.id, 1)[0], [data.rankings, swimmer.id]);
  const age = sportAge(swimmer.birthYear);
  const group = swimmer.member && !swimmer.former ? groupName(data.settings.club?.groups ?? [], swimmer.group) : undefined;
  return (
    <button
      className="card my-swimmer"
      onClick={() => {
        actions.selectSwimmer(swimmer.id);
        navigate('/nageur');
      }}
    >
      <span className="my-swimmer-head">
        <Avatar swimmer={swimmer} size={40} />
        <span className="grow">
          <b>{swimmer.firstName}</b>
          <small>{[group, age != null ? `${age}${NB}ans` : null].filter(Boolean).join(`${NB}· `)}</small>
        </span>
        <Icon name="chevronRight" className="chev" />
      </span>
      <span className="my-swimmer-stats">
        <span>
          <b className="tnum">{best ?? '–'}</b> pts
        </span>
        <span>{rank ? <><b className="tnum">{rankLabel(rank.rank)}</b> belge</> : 'Voir sa fiche'}</span>
      </span>
    </button>
  );
}
