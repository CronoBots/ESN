import { navigate } from '../router';
import { Icon } from './Icon';
import { RefreshButton } from './Refresh';

/**
 * Boutons en haut à droite de chaque onglet : « Actualiser » puis l'engrenage des Réglages (les réglages ne
 * prennent plus de place dans la barre d'onglets : on y va rarement ; sur ordinateur, ils sont dans la barre latérale).
 */
export function HeadActions() {
  return (
    <>
      <RefreshButton />
      <button type="button" className="refresh-btn head-settings" onClick={() => navigate('/settings')} aria-label="Réglages" title="Réglages : nageurs suivis, notifications, partage">
        <Icon name="gear" />
      </button>
    </>
  );
}
