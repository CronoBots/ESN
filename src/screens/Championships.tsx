import { deName } from '../lib/text';
import { useData } from '../store/store';
import { swimsOf, useSelectedSwimmer } from '../store/hooks';
import { Empty, NavBar } from '../components/ui';
import { AllroundCard, QualifyingGoals } from '../components/Qualifying';
import { SwimmerChips } from '../components/SwimmerChips';
import { byPointer } from '../components/Desk';

/** Championnats : toutes les limites atteintes ou à portée, et le total de points des championnats par âge. */
export function ChampionshipsScreen() {
  const data = useData();
  const swimmer = useSelectedSwimmer();
  if (!swimmer) return <Empty icon="person" title="Aucun nageur suivi" />;
  return (
    <>
      <NavBar title="Championnats" subtitle={swimmer.firstName ? `Temps limites ${deName(swimmer.firstName)}` : 'Temps limites'} back="/records" />
      <main className="page">
        <SwimmerChips swimmer={swimmer} />
        <QualifyingGoals swimmer={swimmer} swims={swimsOf(data.swims, swimmer.id)} all />
        <AllroundCard swimmer={swimmer} swims={swimsOf(data.swims, swimmer.id)} />
        <div className="section-foot">
          Les temps limites de chaque épreuve sont aussi sur sa fiche (onglet Records, {byPointer('cliquez sur', 'touchez')} une épreuve).
        </div>
      </main>
    </>
  );
}
