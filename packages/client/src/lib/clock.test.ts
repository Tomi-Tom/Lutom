import { describe, expect, it } from 'vitest';

import { CLOCK_RESYNC_MS, nextClockOffset, remainingTurnMs } from './store.js';

describe('décalage d’horloge', () => {
  it('s’ancre sur la première mesure', () => {
    expect(nextClockOffset(null, 1_000_000, 900_000)).toBe(100_000);
  });

  it('ignore les variations de latence', () => {
    const anchored = nextClockOffset(null, 1_000_000, 900_000);
    const jittered = nextClockOffset(anchored, 1_000_500, 900_000);
    expect(jittered).toBe(anchored);
  });

  it('se réancre quand l’écart devient visible', () => {
    const anchored = nextClockOffset(null, 1_000_000, 900_000);
    const drifted = nextClockOffset(anchored, 1_000_000 + CLOCK_RESYNC_MS + 1, 900_000);
    expect(drifted).toBe(100_000 + CLOCK_RESYNC_MS + 1);
  });
});

describe('temps restant au tour', () => {
  it('compare l’échéance à l’horloge du serveur, jamais à celle de la machine', () => {
    // Machine en retard de 100 s : sans correction, le tour paraîtrait durer
    // 130 s au lieu de 30.
    const offset = nextClockOffset(null, 1_000_000, 900_000);
    expect(remainingTurnMs(1_030_000, offset, 900_000)).toBe(30_000);
  });

  it('ne descend jamais sous zéro', () => {
    expect(remainingTurnMs(1_000_000, 0, 1_005_000)).toBe(0);
  });

  it('vaut zéro hors partie', () => {
    expect(remainingTurnMs(null, 4_200, 900_000)).toBe(0);
  });

  it('tolère une horloge pas encore ancrée', () => {
    expect(remainingTurnMs(1_000_000, null, 990_000)).toBe(10_000);
  });
});
