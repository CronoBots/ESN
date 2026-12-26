import { deName } from '../lib/text';
import { useData } from '../store/store';
import { swimsOf, useSelectedSwimmer } from '../store/hooks';
import { Empty, NavBar } from '../components/ui';
import { AllroundCard, QualifyingGoals } from '../components/Qualifying';
import { SwimmerChips } from '../components/SwimmerChips';
import { byPointer, DeskPair, useWide } from '../components/Desk';

/** Championnats : toutes les limites atteintes ou à portée, et le total de points des championnats par âge. */
export function ChampionshipsScreen() {
  const data = useData();
  const swimmer = useSelectedSwimmer();
  const wide = useWide();
  if (!swimmer) return <Empty icon="person" title="Aucun nageur suivi" />;
  const swims = swimsOf(data.swims, swimmer.id);
  const goals = <QualifyingGoals swimmer={swimmer} swims={swims} all />;
  const allround = <AllroundCard swimmer={swimmer} swims={swims} />;
  const foot = (
    <div className="section-foot">
      Les temps limites de chaque épreuve sont aussi sur sa fiche (onglet Nageur › Meilleurs temps, {byPointer('cliquez sur', 'touchez')} une épreuve).
    </div>
  );
  return (
    <>
      <NavBar title="Championnats" subtitle={swimmer.firstName ? `Temps limites ${deName(swimmer.firstName)}` : 'Temps limites'} back="/nageur" wide={wide} />
      <div className={`page${wide ? ' wide' : ''}`}>
        <SwimmerChips swimmer={swimmer} />
        {wide ? (
          // Ordinateur : temps limites à gauche, total de points des championnats par âge à droite
          <DeskPair
            left={
              <>
                {goals}
                {foot}
              </>
            }
            right={allround}
          />
        ) : (
          <>
            {goals}
            {allround}
            {foot}
          </>
        )}
      </div>
    </>
  );
}
