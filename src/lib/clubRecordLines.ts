import type { AppData, Course, Stroke, Swim, Swimmer } from '../store/types';
import { fullName, hasClubMembers } from '../store/hooks';
import { ageAt, bandForAge, clubRecords, recordKey, type ClubRecord } from './clubRecords';
import { holderSwimmer, officialBest } from './officialRecords';
import { courseLabel } from './events';
import { listName } from './text';

/** Ligne « Record du club » d'une épreuve : temps relevé ou record de la liste officielle du club. */
export interface ClubRecordLine {
  /** Catégorie du record : « filles 12 ans », « filles, tous âges ». */
  label: string;
  /** Record toutes catégories d'âge (« absolu ») : souvent nagé par un nageur plus âgé. */
  absolute: boolean;
  /** Âge du détenteur l'année du record, s'il est connu. */
  age?: number;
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

/** Records du club sur une épreuve pour un nageur : à son âge l'année donnée (cette année par défaut), puis tous âges. */
export function clubRecordLines(
  data: Pick<AppData, 'swims' | 'swimmers' | 'officialRecords'>,
  swimmer: Swimmer,
  course: Course,
  distance: number,
  stroke: Stroke,
  year = new Date().getFullYear(),
): ClubRecordLine[] {
  if (!swimmer.member || !hasClubMembers(data.swimmers)) return [];
  const band = bandForAge(ageAt({ date: `${year}-01-01` }, swimmer));
  const k = recordKey(distance, stroke);
  // Record de la liste officielle du club s'il est plus rapide que les temps relevés (tous bassins, comme la liste)
  const pick = (bandId: string, rec: ClubRecord | undefined): Omit<ClubRecordLine, 'label' | 'absolute'> | undefined => {
    const off = officialBest(data.officialRecords, swimmer.gender, bandId, distance, stroke);
    if (off && (!rec || off.timeCs < rec.swim.timeCs)) {
      const holder = holderSwimmer(off, data.swimmers);
      return {
        key: `liste-${bandId}`,
        timeCs: off.timeCs,
        who: holder ? fullName(holder) : listName(off.holder),
        age: holder && off.date ? ageAt({ date: off.date }, holder) : undefined,
        year: off.date?.slice(0, 4),
        pool: off.course && off.course !== course ? courseLabel(off.course) : undefined,
        own: holder?.id === swimmer.id,
        to: `/club-records?vue=liste&sexe=${swimmer.gender}&cat=${off.section}&epreuve=${distance}-${stroke}`,
      };
    }
    return rec
      ? {
          key: rec.swim.id,
          swim: rec.swim,
          timeCs: rec.swim.timeCs,
          who: fullName(rec.swimmer),
          age: rec.age,
          year: rec.swim.date.slice(0, 4),
          own: rec.swimmer.id === swimmer.id,
          to: `/club-records?vue=${course}&sexe=${swimmer.gender}&age=${bandId}&epreuve=${distance}-${stroke}`,
        }
      : undefined;
  };
  const out: ClubRecordLine[] = [];
  const who = swimmer.gender === 'F' ? 'filles' : 'garçons';
  const atAge = band ? pick(band.id, clubRecords(data.swims, data.swimmers, { course, gender: swimmer.gender, band }).get(k)) : undefined;
  if (band && atAge) out.push({ label: `${who} ${band.label}`, absolute: false, ...atAge });
  const all = pick('all', clubRecords(data.swims, data.swimmers, { course, gender: swimmer.gender }).get(k));
  // Record absolu détenu dans cette catégorie (« 18 ans et plus ») : une seule ligne, « tous âges »
  const same = (a: typeof all, b: typeof all) => !!a && !!b && (a.key === b.key || (!a.swim && !b.swim && a.timeCs === b.timeCs && a.who === b.who && a.year === b.year));
  if (band && atAge && all && all.key !== atAge.key && same(all, atAge)) out.pop();
  if (all && all.key !== atAge?.key) out.push({ label: `${who}, tous âges`, absolute: true, ...all });
  return out;
}
