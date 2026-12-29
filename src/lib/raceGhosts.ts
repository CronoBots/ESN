import type { AppData, Course, Stroke, Swim, Swimmer } from '../store/types';
import { clubRecordLines } from './clubRecordLines';
import { gridLabel, levelStatus, type LevelStatus } from './levels';

/** Repère transparent : un temps à battre qui nage dans son propre couloir. */
export interface Ghost {
  id: string;
  /** « Requin 12 ans », « Club filles 12 ans ». */
  label: string;
  /** Nom court du bouton : « Club 12 ans ». */
  short: string;
  /** Détenteur du record du club : son nom dans le couloir, la catégorie (« 11 ans ») en petit à côté. */
  holder?: { name: string; tag: string };
  /** Nom complet dans la liste, avec la catégorie du record. */
  title: string;
  /** Lettre(s) dans la pastille. */
  mark: string;
  detail: string;
  cs: number;
  /** Course du record, avec ses passages publiés. */
  swim?: Swim;
}

/** Temps à battre pour un nageur sur une épreuve : niveaux FFBN et records du club, à son âge l'année donnée. */
export function raceGhosts(
  data: Pick<AppData, 'swims' | 'swimmers' | 'officialRecords'>,
  swimmer: Swimmer,
  { course, distance, stroke }: { course: Course; distance: number; stroke: Stroke },
  year: number,
): { ghosts: Ghost[]; levelInfo: LevelStatus | null } {
  const ghosts: Ghost[] = [];
  const status = levelStatus(swimmer, course, distance, stroke, year);
  if (status) {
    const who = gridLabel(status.gender, status.age);
    // Grille de l'âge du nageur suivi, écrite sur le bouton et dans le couloir
    const age = status.age >= 19 ? '19 ans et +' : `${status.age} ans`;
    for (const l of status.levels) ghosts.push({ id: l.level, label: `${l.level} ${age}`, short: `${l.level} ${age}`, title: `${l.level}, ${who.replace(' de ', ' ')}`, mark: l.level[0], detail: `niveau FFBN, ${who}`, cs: l.cs });
  }
  for (const r of clubRecordLines(data, swimmer, course, distance, stroke, year)) {
    ghosts.push({
      id: r.absolute ? 'club-all' : 'club-age',
      label: r.absolute ? `Club tous âges${r.age ? ` (${r.age} ans)` : ''}` : `Club ${r.label}`,
      short: r.absolute ? 'Club tous âges' : `Club ${r.label.replace(/^(filles|garçons) /, '')}`,
      title: `Record du club, ${r.label}`,
      holder: r.who ? { name: r.who, tag: r.absolute ? `Tous âges${r.age ? ` · ${r.age} ans` : ''}` : r.label.replace(/^(filles|garçons) /, '') } : undefined,
      mark: 'ESN',
      detail: [r.who, r.age ? `à ${r.age} ans` : null, r.year, r.pool ? `en bassin de ${r.pool}` : null].filter(Boolean).join(', '),
      cs: r.timeCs,
      swim: r.swim,
    });
  }
  return { ghosts, levelInfo: status };
}
