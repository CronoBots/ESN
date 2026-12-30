import { type MouseEvent } from 'react';
import {
  competitionCalendar,
  eventDetails,
  eventFile,
  eventLocation,
  googleEventUrl,
  googleSubscribeUrl,
  groupFeedName,
  groupFile,
  outlookEventUrl,
  outlookSubscribeUrl,
  stageCalendar,
  stageDetails,
  webcalUrl,
} from '../lib/agendaFile';
import type { ClubCalendar, ClubEvent, ClubStage } from '../lib/clubCalendar';
import { downloadFile } from '../lib/ics';
import { appleMapsUrl, googleMapsUrl, placeLabel, wazeUrl, type Place } from '../lib/places';
import { pushDevice } from '../lib/push';
import { overlay, Row } from './ui';

/*
 * Carte et agenda, comme sur les téléphones des familles : itinéraire vers la piscine (Plans, Google Maps ou Waze
 * au choix sur téléphone, Google Maps sur ordinateur) et ajout à l'agenda (calendrier de l'iPhone, Google Agenda,
 * Outlook ou fichier .ics). Les entraînements s'ajoutent par abonnement au calendrier du groupe, relu tout seul.
 */

/** Adresse d'un fichier publié avec le site (agenda/…), là où l'application est ouverte. */
export const siteFile = (path: string) => new URL(path, `${location.origin}${location.pathname.replace(/[^/]*$/, '')}`).href;

/** Ouvre un lien comme un vrai lien touché (nouvel onglet, application associée sur téléphone). */
function openLink(url: string, newTab = true) {
  const a = document.createElement('a');
  a.href = url;
  if (newTab) {
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
  }
  document.body.append(a);
  a.click();
  a.remove();
}

async function copyText(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    overlay.toast(done, '📋');
  } catch {
    overlay.toast('Copie impossible sur cet appareil', '⚠️');
  }
}

/** Itinéraire : choix de l'application sur téléphone, Google Maps sur ordinateur. */
export function openMap(p: Place) {
  const device = pushDevice();
  if (device === 'other') return openLink(googleMapsUrl(p));
  overlay.actions({
    title: p.name,
    message: p.address || undefined,
    actions: [
      ...(device === 'ios' ? [{ label: 'Plans', onSelect: () => location.assign(appleMapsUrl(p)) }] : []),
      { label: 'Google Maps', onSelect: () => openLink(googleMapsUrl(p)) },
      { label: 'Waze', onSelect: () => openLink(wazeUrl(p)) },
      ...(p.address ? [{ label: 'Copier l’adresse', onSelect: () => copyText(placeLabel(p), 'Adresse copiée') }] : []),
    ],
  });
}

/** Ligne « piscine » : nom, adresse, itinéraire. Le lien vers Google Maps reste valable partout. */
export function PlaceRow({ place, title, sub, iconBg = 'var(--accent)' }: { place: Place; title?: string; sub?: string; iconBg?: string }) {
  return (
    <Row
      icon="pin"
      iconBg={iconBg}
      title={title ?? place.name}
      sub={sub ?? ([title ? place.name : null, place.address || null].filter(Boolean).join(' · ') || 'Itinéraire')}
      href={googleMapsUrl(place)}
      external
      onClick={(e?: MouseEvent) => {
        if (pushDevice() === 'other') return;
        e?.preventDefault();
        openMap(place);
      }}
    />
  );
}

type Choice = { label: string; onSelect: () => void };

/** Menu « Ajouter au calendrier » d'un événement en journées entières (compétition, stage). */
function addAllDay(o: { title: string; file: string; ics: () => string; start: string; end?: string; location?: string; details: string }) {
  const device = pushDevice();
  const google: Choice = { label: 'Google Agenda', onSelect: () => openLink(googleEventUrl(o)) };
  const outlook: Choice = { label: 'Outlook', onSelect: () => openLink(outlookEventUrl(o)) };
  // iPhone : le fichier publié avec le site, ouvert par le navigateur, propose « Ajouter au calendrier »
  const iphone: Choice = { label: 'Calendrier de l’iPhone', onSelect: () => openLink(siteFile(o.file)) };
  const file: Choice = {
    label: device === 'other' ? 'Fichier .ics (Calendrier Windows, Apple…)' : 'Autre agenda (fichier .ics)',
    onSelect: () => {
      downloadFile(o.file.split('/').pop() ?? 'esn.ics', o.ics(), 'text/calendar;charset=utf-8');
      overlay.toast('Fichier du calendrier enregistré', '📅');
    },
  };
  overlay.actions({
    title: 'Ajouter au calendrier',
    message: o.title,
    actions: device === 'ios' ? [iphone, google, outlook] : device === 'android' ? [google, outlook, file] : [outlook, google, file],
  });
}

/** Compétition du calendrier du club : journées entières, piscine et point GPS, infos pratiques, rappel la veille. */
export function addCompetitionToCalendar(ev: ClubEvent, cal: ClubCalendar) {
  addAllDay({
    title: ev.name,
    file: eventFile(ev),
    ics: () => competitionCalendar(ev, cal),
    start: ev.start,
    end: ev.end,
    location: eventLocation(ev, cal),
    details: eventDetails(ev, cal),
  });
}

/** Stage du club. */
export function addStageToCalendar(st: ClubStage, cal: ClubCalendar) {
  addAllDay({ title: st.name, file: eventFile(st), ics: () => stageCalendar(st, cal), start: st.start, end: st.end, location: st.city, details: stageDetails(st, cal) });
}

/**
 * Abonnement au calendrier d'un groupe : entraînements (sans les congés), séances exceptionnelles, compétitions et
 * stages du groupe, relus tout seuls par l'agenda quand le club change un horaire.
 */
export function subscribeGroupCalendar(cal: ClubCalendar, group: string) {
  const device = pushDevice();
  const url = siteFile(groupFile(group));
  const name = groupFeedName(cal, group);
  const iphone: Choice = { label: 'Calendrier de l’iPhone', onSelect: () => openLink(webcalUrl(url), false) };
  const google: Choice = { label: 'Google Agenda', onSelect: () => openLink(googleSubscribeUrl(url)) };
  const outlook: Choice = { label: 'Outlook', onSelect: () => openLink(outlookSubscribeUrl(url, name)) };
  const copy: Choice = { label: 'Copier le lien du calendrier', onSelect: () => copyText(url, 'Lien du calendrier copié') };
  overlay.actions({
    title: `Calendrier du groupe ${group}`,
    message: 'Entraînements, compétitions et stages du groupe dans votre agenda, mis à jour tout seuls quand le club change un horaire.',
    actions: device === 'ios' ? [iphone, google, outlook, copy] : device === 'android' ? [google, outlook, copy] : [outlook, google, copy],
  });
}

/** Ligne « Ajouter … à mon calendrier » d'un groupe. */
export function GroupCalendarRow({ cal, group, title }: { cal: ClubCalendar; group: string; title?: string }) {
  return (
    <Row
      icon="calendar"
      iconBg="var(--brand-green)"
      title={title ?? `Ajouter les entraînements du groupe ${group} à mon calendrier`}
      sub="Entraînements, compétitions et stages, mis à jour tout seuls"
      chevron
      onClick={() => subscribeGroupCalendar(cal, group)}
    />
  );
}

