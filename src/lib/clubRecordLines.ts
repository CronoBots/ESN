import type { AppData, Course, Stroke, Swim, Swimmer } from '../store/types';
import { fullName, hasClubMembers } from '../store/hooks';
import { ageAt, bandForAge, clubRecords, recordKey, type ClubRecord } from './clubRecords';
import { holderSwimmer, officialBest } from './officialRecords';
import { courseLabel } from './events';
import { listName } from './text';

/** Ligne « Record du club » d'une épreuve : temps relevé ou record de la liste officielle du club. */
export interface ClubRecordLine {
  /** « à 12 ans », « tous âges ». */
  label: string;
  key: string;
  timeCs: number;
  who: string;
  year?: string;
  /** Bassin du record de la liste quand ce n'est pas celui de la page. */
  pool?: string;
  own: boolean;
  /** Ligne correspondante dans les records du club (bonne liste, catégorie et épreuve). */
  to: string;
  /** Course du record (absente : record de la liste officielle). */
  swim?: Swim;
}

/** Records du club sur une épreuve pour un nageur : à son âge cette année, puis tous âges. */
export function clubRecordLines(
  data: Pick<AppData, 'swims' | 'swimmers' | 'officialRecords'>,
  swimmer: Swimmer,
  course: Course,
  distance: number,
  stroke: Stroke,
): ClubRecordLine[] {
  if (!swimmer.member || !hasClubMembers(data.swimmers)) return [];
  const band = bandForAge(ageAt({ date: `${new Date().getFullYear()}-01-01` }, swimmer));
  const k = recordKey(distance, stroke);
  // Record de la liste officielle du club s'il est plus rapide que les temps relevés (tous bassins, comme la liste)
  const pick = (bandId: string, rec: ClubRecord | undefined): Omit<ClubRecordLine, 'label'> | undefined => {
    const off = officialBest(data.officialRecords, swimmer.gender, bandId, distance, stroke);
    if (off && (!rec || off.timeCs < rec.swim.timeCs))
      return {
        key: `liste-${bandId}`,
        timeCs: off.timeCs,
        who: holderSwimmer(off, data.swimmers) ? fullName(holderSwimmer(off, data.swimmers)!) : listName(off.holder),
        year: off.date?.slice(0, 4),
        pool: off.course && off.course !== course ? courseLabel(off.course) : undefined,
        own: holderSwimmer(off, data.swimmers)?.id === swimmer.id,
        to: `/club-records?vue=liste&sexe=${swimmer.gender}&cat=${off.section}&epreuve=${distance}-${stroke}`,
      };
    return rec
      ? {
          key: rec.swim.id,
          swim: rec.swim,
          timeCs: rec.swim.timeCs,
          who: fullName(rec.swimmer),
          year: rec.swim.date.slice(0, 4),
          own: rec.swimmer.id === swimmer.id,
          to: `/club-records?vue=${course}&sexe=${swimmer.gender}&age=${bandId}&epreuve=${distance}-${stroke}`,
        }
      : undefined;
  };
  const out: ClubRecordLine[] = [];
  const atAge = band ? pick(band.id, clubRecords(data.swims, data.swimmers, { course, gender: swimmer.gender, band }).get(k)) : undefined;
  if (band && atAge) out.push({ label: `à ${band.label}`, ...atAge });
  const all = pick('all', clubRecords(data.swims, data.swimmers, { course, gender: swimmer.gender }).get(k));
  if (all && all.key !== atAge?.key) out.push({ label: 'tous âges', ...all });
  return out;
}
