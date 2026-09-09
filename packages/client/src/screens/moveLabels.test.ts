import { describe, expect, it } from 'vitest';
import { HOME, STABLE, TRACK } from '@lutom/engine';
import { describeTarget } from './moveLabels.js';

describe('describeTarget', () => {
  it('dit l’écurie', () => {
    expect(describeTarget(STABLE)).toBe('à l’écurie');
  });
  it('dit le centre', () => {
    expect(describeTarget(HOME)).toBe('rentre au centre');
  });
  it('dit une marche d’échelle, comptée à partir de 1', () => {
    expect(describeTarget(TRACK)).toBe('échelle, marche 1');
  });
  it('dit une case du circuit, comptée à partir de 1', () => {
    expect(describeTarget(4)).toBe('case 5');
  });
});
