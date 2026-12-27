import { navigate } from '../router';
import { Icon } from './Icon';
import { RefreshButton } from './Refresh';
import { openGlobalSearch } from './GlobalSearch';
import { smooth } from '../lib/motion';

/**
 * Boutons en haut à droite de chaque onglet : la recherche, « Actualiser » puis l'engrenage des Réglages (les réglages ne
 * prennent plus de place dans la barre d'onglets : on y va rarement ; sur ordinateur, ils sont dans la barre latérale).
 */
export function HeadActions() {
  return (
    <>
      <button type="button" className="refresh-btn head-search" onClick={openGlobalSearch} aria-label="Rechercher" aria-keyshortcuts="Control+K" title="Rechercher un nageur, une épreuve, une compétition (Ctrl+K)">
        <Icon name="search" />
        <span className="refresh-label">Rechercher</span>
        <kbd className="search-kbd" aria-hidden="true">
          Ctrl K
        </kbd>
      </button>
      <RefreshButton />
      <button type="button" className="refresh-btn head-settings" onClick={() => navigate('/settings')} aria-label="Réglages" title="Réglages : nageurs suivis, notifications, partage">
        <Icon name="gear" />
      </button>
    </>
  );
}

/** Ouvre l'onglet Club sur une de ses sections (horaires des groupes, infos…). */
export function openClubSection(id: string) {
  navigate('/esn');
  // L'onglet s'affiche puis la section est amenée à l'écran
  setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: smooth(), block: 'start' }), 350);
}
