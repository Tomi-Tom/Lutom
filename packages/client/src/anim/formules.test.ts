import { describe, expect, it } from 'vitest';
import { DEFAULT_OPTIONS } from '@lutom/engine';
import { formuleActive, FORMULE_PAR_DEFAUT, FORMULES } from './formules.js';

describe('les trois formules', () => {
  it('sont exactement classique, courte et chez nous', () => {
    expect(FORMULES.map((formule) => formule.id)).toEqual(['classique', 'courte', 'chezNous']);
  });

  it('la formule par défaut est la course courte, réglée sur les options par défaut du moteur', () => {
    expect(FORMULE_PAR_DEFAUT.id).toBe('courte');
    expect(FORMULE_PAR_DEFAUT.options).toEqual(DEFAULT_OPTIONS);
  });

  it('reconnaît les options du moteur comme la formule courte', () => {
    expect(formuleActive(DEFAULT_OPTIONS)?.id).toBe('courte');
  });

  it('reconnaît la formule classique par ses options propres', () => {
    const classique = FORMULES.find((formule) => formule.id === 'classique')!;
    expect(formuleActive(classique.options)?.id).toBe('classique');
  });

  it('ne reconnaît aucune formule sur un mélange arbitraire', () => {
    expect(formuleActive({ ...DEFAULT_OPTIONS, barrage: true })).toBeNull();
  });

  it('la classique monte l’escalier au chiffre, les autres non (décision de Tom)', () => {
    const par = Object.fromEntries(FORMULES.map((formule) => [formule.id, formule.options]));
    expect(par.classique?.escalierAuChiffre).toBe(true);
    expect(par.classique?.victoireUnCheval).toBe(false);
    expect(par.courte?.escalierAuChiffre).toBe(false);
    expect(par.chezNous?.escalierAuChiffre).toBe(false);
    expect(DEFAULT_OPTIONS.escalierAuChiffre).toBe(false);
  });
});
