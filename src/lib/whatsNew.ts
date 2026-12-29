import type { IconName } from '../components/Icon';

/**
 * Nouveautés de l'application, de la plus récente à la plus ancienne (fenêtre de l'Accueil, Réglages › Nouveautés).
 * À compléter à chaque ajout visible par les familles : une phrase simple, jamais de nom de nageur ni de coordonnées.
 * Les trois premières nouveautés de la dernière mise à jour sont dans la fenêtre qui s'ouvre sur l'Accueil.
 */
export interface NewsItem {
  icon: IconName;
  title: string;
  text: string;
  /** Page à ouvrir ; absente : rien à ouvrir. */
  to?: string;
  /** Seulement si le contact de l'application est connu (familles du club). */
  contact?: boolean;
}

export interface Release {
  /** AAAA-MM-JJ */
  date: string;
  items: NewsItem[];
}

export const RELEASES: Release[] = [
  {
    date: '2026-12-29',
    items: [
      {
        icon: 'stopwatch',
        title: 'Revoir la course',
        text: 'Ouvrez un résultat : sa série se rejoue dans le bassin, avec les temps de passage officiels publiés. Ajoutez le record du club, Mistral, Trident ou Requin ; à l’arrivée, les médaillés s’illuminent en or, argent ou bronze.',
        to: '/resultats?vue=mine',
      },
      {
        icon: 'check',
        title: 'Uniquement des données officielles',
        text: '634 courses retrouvées, plus de 3 800 complétées avec leurs temps de passage publiés ; seules les heures données par l’organisateur sont affichées.',
      },
      {
        icon: 'pool',
        title: 'Course simulée',
        text: 'Votre nageur face aux records du club et aux niveaux FFBN.',
        to: '/course',
      },
      {
        icon: 'message',
        title: 'Une question ? Écrivez-nous',
        text: 'Par WhatsApp ou par téléphone, dans Réglages et Club.',
        to: '/settings',
        contact: true,
      },
      { icon: 'target', title: 'Temps à viser', text: 'Mistral, Trident et Requin, même pour une course jamais nagée.', to: '/levels' },
      { icon: 'trophy', title: 'Records du club plus clairs', text: 'Chaque record indique la catégorie et l’âge de son détenteur.', to: '/club-records' },
      { icon: 'sparkles', title: 'Bleu nuit et nouvelle icône', text: 'Le thème foncé est proposé par défaut ; le thème clair reste disponible dans Réglages.', to: '/settings' },
    ],
  },
  {
    date: '2026-12-27',
    items: [
      { icon: 'search', title: 'Recherche globale', text: 'Un nageur, une épreuve ou une compétition en quelques lettres : la loupe en haut des onglets.' },
      { icon: 'chart', title: 'Courbes interactives', text: 'Glissez le doigt sur une courbe de progression pour lire chaque temps.', to: '/progress' },
    ],
  },
  {
    date: '2026-12-26',
    items: [
      { icon: 'home', title: 'Cinq onglets', text: 'Accueil, Agenda, Résultats, Nageur et Club : chaque chose à sa place. Les réglages sont sous l’engrenage.' },
      { icon: 'calendar', title: 'Agenda de la saison', text: 'Entraînements, stages et compétitions par semaine, par mois ou sur toute la saison.', to: '/agenda' },
      { icon: 'bell', title: 'Rappel des entraînements', text: 'Une notification la veille ou le jour même, à choisir dans Réglages.', to: '/settings' },
    ],
  },
];

/** Nouveautés à montrer sur cet appareil (sans le contact quand il n'est pas connu). */
export function visibleReleases(hasContact: boolean, releases: Release[] = RELEASES): Release[] {
  return releases.map((r) => ({ ...r, items: r.items.filter((i) => hasContact || !i.contact) })).filter((r) => r.items.length);
}

/** La fenêtre s'ouvre tant que la dernière mise à jour n'a pas été présentée. */
export const isUnseen = (latest: string, seen: string | null) => !seen || seen < latest;
