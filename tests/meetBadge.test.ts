import { describe, expect, it } from 'vitest';
import { meetBadge, ongoingBadge } from '../src/lib/dates';

describe('badge d’une compétition', () => {
  it('« En cours » dès le premier jour, jamais « Hier » pendant une compétition de plusieurs jours', () => {
    // Compétition du vendredi 20 au dimanche 22 : le samedi, elle a commencé « hier »
    expect(meetBadge('2099-11-20', '2099-11-21')).toBe('En cours');
    expect(meetBadge('2099-11-21', '2099-11-21')).toBe('En cours');
    // Pas encore commencée : date relative, avec une majuscule
    expect(meetBadge('2099-11-22', '2099-11-21')).toBe('Demain');
    expect(meetBadge('2099-11-24', '2099-11-21')).toBe('Dans 3 jours');
  });

  it('section « En cours » : « Jour 2 sur 3 » sur plusieurs jours, « Aujourd’hui » sur un seul', () => {
    expect(ongoingBadge('2099-11-20', '2099-11-22', '2099-11-20')).toBe('Jour 1 sur 3');
    expect(ongoingBadge('2099-11-20', '2099-11-22', '2099-11-21')).toBe('Jour 2 sur 3');
    expect(ongoingBadge('2099-11-20', '2099-11-22', '2099-11-22')).toBe('Jour 3 sur 3');
    // Changement d’heure (fin octobre) : toujours le bon jour
    expect(ongoingBadge('2099-10-24', '2099-10-26', '2099-10-26')).toBe('Jour 3 sur 3');
    expect(ongoingBadge('2099-11-21', undefined, '2099-11-21')).toBe('Aujourd’hui');
    expect(ongoingBadge('2099-11-21', '2099-11-21', '2099-11-21')).toBe('Aujourd’hui');
  });
});
