import { actions, useData } from '../store/store';
import { mySwimmers } from '../store/hooks';
import { Avatar, Segmented } from './ui';
import { Icon } from './Icon';
import type { Swimmer } from '../store/types';

/**
 * Choix du nageur, le même dans tous les écrans (Mon espace, Compétitions, Records, Niveaux…) : pastilles avec
 * photo, le nageur choisi en bleu. Affiché à partir de `min` nageurs suivis (2 par défaut : un seul, rien à
 * choisir). `onAdd` : bouton « + » pour suivre d'autres nageurs.
 */
export function SwimmerChips({ swimmer, onAdd, min = 2 }: { swimmer: Swimmer; onAdd?: () => void; min?: number }) {
  const data = useData();
  const swimmers = mySwimmers(data.swimmers, swimmer);
  if (swimmers.length < min) return null;
  return (
    <div className="switcher" role="tablist" aria-label="Choisir un nageur">
      {swimmers.map((s) => (
        <button key={s.id} role="tab" aria-selected={s.id === swimmer.id} className={s.id === swimmer.id ? 'active' : ''} onClick={() => actions.selectSwimmer(s.id)}>
          <Avatar swimmer={s} size={30} />
          <span className="name">{s.firstName}</span>
        </button>
      ))}
      {onAdd && (
        <button className="add" onClick={onAdd} aria-label="Suivre d’autres nageurs" title="Suivre d’autres nageurs">
          <Icon name="plus" />
        </button>
      )}
    </div>
  );
}

export type Scope = 'mine' | 'club';

/** Deux vues d'un onglet (Compétitions, Records), dans le même ordre et avec les mêmes mots : « Mes nageurs | Tout le club ». */
export function ScopeSwitch({ value, onChange, ariaLabel }: { value: Scope; onChange: (v: Scope) => void; ariaLabel: string }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <Segmented
        value={value}
        onChange={onChange}
        ariaLabel={ariaLabel}
        options={[
          { id: 'mine', label: 'Mes nageurs' },
          { id: 'club', label: 'Tout le club' },
        ]}
      />
    </div>
  );
}
