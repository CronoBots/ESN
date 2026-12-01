import { describe, expect, it } from 'vitest';
import { clubRecords, recordHolders } from '../src/lib/clubRecords';
import { membersSignature } from '../src/lib/memberIndex';
import type { Swim, Swimmer } from '../src/store/types';

/* Calculs des records gardés par instantané des données ; nageurs fictifs. */
const sw = (p: Partial<Swimmer>): Swimmer => ({ relation: 'followed', member: true, gender: 'F', birthYear: 2014, createdAt: 0, ...p }) as Swimmer;
const swim = (p: Partial<Swim>): Swim =>
  ({ context: 'competition', course: 'SCM', distance: 50, stroke: 'FREE', status: 'OK', round: 'TIM', timing: 'electronic', createdAt: 0, updatedAt: 0, ...p }) as Swim;

const lea = sw({ id: 'a', firstName: 'Léa', lastName: 'Dupont' });
const zoe = sw({ id: 'b', firstName: 'Zoé', lastName: 'Martin' });
const swims = [swim({ id: '1', swimmerId: 'a', date: '2026-10-10', timeCs: 3500 }), swim({ id: '2', swimmerId: 'b', date: '2026-10-10', timeCs: 3600 })];

describe('records du club gardés tant que courses et membres ne changent pas', () => {
  it('suivre un nageur ne change pas la signature des membres, mais la fiche rendue est celle du moment', () => {
    const before = [lea, zoe];
    const after = [{ ...lea, favorite: true }, zoe]; // cœur touché : nouvelle liste, mêmes membres
    expect(membersSignature(after)).toBe(membersSignature(before));
    expect(clubRecords(swims, before, { course: 'SCM', gender: 'F' }).get('50-FREE')?.swimmer.favorite).toBeUndefined();
    expect(clubRecords(swims, after, { course: 'SCM', gender: 'F' }).get('50-FREE')?.swimmer).toBe(after[0]);
  });

  it('un membre qui change (ancien membre, autre année) recalcule ; détenteurs déduits des mêmes records', () => {
    const changed = [lea, { ...zoe, former: true }];
    expect(membersSignature(changed)).not.toBe(membersSignature([lea, zoe]));
    expect([...recordHolders(swims, [lea, zoe])].sort()).toEqual(['a']);
    // Plus rapide pour son âge seulement : détentrice du record de sa tranche d'âge
    const older = { ...zoe, birthYear: 2010 };
    expect([...recordHolders(swims, [lea, older])].sort()).toEqual(['a', 'b']);
  });
});
