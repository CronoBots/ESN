import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Roll } from '../src/components/Roll';
import { celebrate } from '../src/lib/confetti';
import { haptic, navTransition, reducedMotion } from '../src/lib/motion';

describe('mouvement : sans navigateur, tout reste lisible et rien ne casse', () => {
  it('chiffres du tableau d’affichage : le texte seul au premier rendu', () => {
    expect(renderToStaticMarkup(createElement(Roll, { text: '38e', id: 'essai' }))).toBe('38e');
  });

  it('confettis, tic et transition : sans effet hors navigateur', () => {
    expect(() => celebrate(null)).not.toThrow();
    expect(() => haptic()).not.toThrow();
    expect(reducedMotion()).toBe(false);
    let shown = false;
    navTransition('push', () => {
      shown = true;
    });
    // Sans View Transitions : l'écran change tout de suite
    expect(shown).toBe(true);
  });
});
