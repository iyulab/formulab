import { describe, it, expect } from 'vitest';
import { autocorrelation } from './autocorrelation.js';

describe('autocorrelation', () => {
  it('matches the definition on a series small enough to compute by hand', () => {
    // [2, 4, 6, 8, 10]: mean 6, deviations −4 −2 0 2 4, Σd² = 40.
    // lag 1: (−4)(−2) + (−2)(0) + (0)(2) + (2)(4) = 16 → 0.4; lag 2: (−4)(0) + (−2)(2) + (0)(4) = −4 → −0.1.
    const r = autocorrelation({ values: [2, 4, 6, 8, 10], maxLag: 2 });
    expect(r.acf).toEqual([1, 0.4, -0.1]);
    expect(r.n).toBe(5);
  });

  it('gives 0.8090 at lag 1 for a drifting series (sum computed independently) and the 1.96/√n bound', () => {
    const drift = [10.0, 10.2, 10.5, 10.7, 10.6, 10.9, 11.2, 11.1, 11.4, 11.6, 11.5, 11.8, 12.0, 12.1, 11.9, 12.3, 12.5, 12.4, 12.7, 12.9];
    const r = autocorrelation({ values: drift });
    expect(r.acf[1]).toBeCloseTo(0.809, 3);
    expect(r.whiteNoiseBound).toBeCloseTo(1.96 / Math.sqrt(20), 5);
    expect(r.significantLags).toEqual([1]);
  });

  it('is strongly negative for readings that alternate about the mean', () => {
    const r = autocorrelation({ values: [10, 12, 10, 12, 10, 12, 10, 12, 10, 12] });
    expect(r.acf[1]).toBeLessThan(-0.8);
    expect(r.significantLags).toEqual([1]);
  });

  it('reports no significant lag for a series that does not depend on its past', () => {
    // A fixed permutation without a pattern: every |r_k| stays inside 1.96/√10 ≈ 0.62.
    const r = autocorrelation({ values: [5, 1, 4, 9, 2, 8, 3, 7, 6, 10], maxLag: 3 });
    expect(r.significantLags).toEqual([]);
  });

  it('defaults to lag 1 and does not depend on the unit of the readings', () => {
    const a = autocorrelation({ values: [1, 3, 2, 5, 4, 6] });
    const b = autocorrelation({ values: [1, 3, 2, 5, 4, 6].map((v) => v * 1000 + 50) });
    expect(a.acf).toHaveLength(2);
    expect(b.acf).toEqual(a.acf);
  });

  it('refuses a constant series with a coded degenerate_data refusal', () => {
    try {
      autocorrelation({ values: [5, 5, 5, 5] });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(RangeError);
      expect((e as { code?: string }).code).toBe('degenerate_data');
    }
  });

  it('refuses too few readings for the lag, a bad lag and a non-finite reading', () => {
    expect(() => autocorrelation({ values: [1, 2] })).toThrow(RangeError);
    try {
      autocorrelation({ values: [1, 2, 4, 3], maxLag: 3 });
      expect.unreachable();
    } catch (e) {
      expect((e as { code?: string; min?: number; got?: number }).code).toBe('insufficient_data');
      expect((e as { min?: number }).min).toBe(5);
      expect((e as { got?: number }).got).toBe(4);
    }
    expect(() => autocorrelation({ values: [1, 2, 3, 5, 4], maxLag: 0 })).toThrow(RangeError);
    expect(() => autocorrelation({ values: [1, 2, 3, 5, 4], maxLag: 1.5 })).toThrow(RangeError);
    expect(() => autocorrelation({ values: [1, 2, Number.NaN, 5] })).toThrow(RangeError);
  });
});
