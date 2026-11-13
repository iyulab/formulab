import { describe, it, expect } from 'vitest';
import { weibull } from './weibull.js';

describe('weibull', () => {
  describe('wearout failure mode (β > 1)', () => {
    it('should detect wearout failure with β > 1', () => {
      // Increasing failure rate → wearout
      const result = weibull({
        failureTimes: [100, 120, 130, 140, 150, 160, 170, 180, 190, 200],
      });

      expect(result.beta).toBeGreaterThan(1.05);
      expect(result.failureMode).toBe('wearout');
      expect(result.eta).toBeGreaterThan(0);
      expect(result.mttf).toBeGreaterThan(0);
      expect(result.r2).toBeGreaterThan(0.8);
    });
  });

  describe('random failure mode (β ≈ 1)', () => {
    it('should detect random failure with β ≈ 1', () => {
      // Exponential-like failure data → β ≈ 1
      const result = weibull({
        failureTimes: [5, 15, 40, 60, 100, 180, 250, 400, 600, 1000],
      });

      expect(result.beta).toBeGreaterThan(0);
      expect(result.eta).toBeGreaterThan(0);
    });
  });

  describe('infant mortality (β < 1)', () => {
    it('should detect infant mortality with β < 1', () => {
      // Early failures clustering → β < 1
      const result = weibull({
        failureTimes: [1, 2, 3, 5, 10, 50, 200, 500, 1000, 5000],
      });

      expect(result.beta).toBeLessThan(0.95);
      expect(result.failureMode).toBe('infant');
    });
  });

  describe('reliability prediction', () => {
    it('should calculate reliability at mission time', () => {
      const result = weibull({
        failureTimes: [100, 120, 130, 140, 150, 160, 170, 180, 190, 200],
        missionTime: 100,
      });

      expect(result.reliability).not.toBeNull();
      expect(result.reliability!).toBeGreaterThan(0);
      expect(result.reliability!).toBeLessThanOrEqual(1);
    });

    it('should return null reliability when no mission time', () => {
      const result = weibull({
        failureTimes: [100, 200, 300],
      });

      expect(result.reliability).toBeNull();
    });

    it('should return ~1 for very short mission time', () => {
      const result = weibull({
        failureTimes: [100, 120, 130, 140, 150, 160, 170, 180, 190, 200],
        missionTime: 1,
      });

      expect(result.reliability!).toBeGreaterThan(0.99);
    });
  });

  describe('B-life calculations', () => {
    it('should have B10 < B50 < eta for β > 1', () => {
      const result = weibull({
        failureTimes: [100, 120, 130, 140, 150, 160, 170, 180, 190, 200],
      });

      expect(result.b10Life).toBeLessThan(result.b50Life);
      expect(result.b50Life).toBeLessThan(result.eta);
    });

    it('should have B50 ≈ MTTF for β ≈ 3.5 (normal-like)', () => {
      // When β ≈ 3.5, Weibull approximates normal → B50 ≈ MTTF
      const result = weibull({
        failureTimes: [95, 97, 98, 99, 100, 101, 102, 103, 105, 106],
      });

      // Not exact but should be in same ballpark
      expect(Math.abs(result.b50Life - result.mttf) / result.mttf).toBeLessThan(0.2);
    });
  });

  describe('regression quality', () => {
    it('should have high R² for clean data', () => {
      // Data that follows Weibull distribution well
      const result = weibull({
        failureTimes: [100, 120, 130, 140, 150, 160, 170, 180, 190, 200],
      });

      expect(result.r2).toBeGreaterThan(0.9);
    });
  });

  describe('edge cases', () => {
    it('should handle minimum 2 data points', () => {
      const result = weibull({ failureTimes: [100, 200] });

      expect(result.beta).toBeGreaterThan(0);
      expect(result.eta).toBeGreaterThan(0);
      expect(result.r2).toBe(1); // Perfect fit with 2 points
    });

    it('should handle unsorted input', () => {
      const result1 = weibull({ failureTimes: [200, 100, 150] });
      const result2 = weibull({ failureTimes: [100, 150, 200] });

      expect(result1.beta).toBeCloseTo(result2.beta, 4);
      expect(result1.eta).toBeCloseTo(result2.eta, 2);
    });
  });
});

describe('weibull rejects inputs that would produce a non-finite result', () => {
  it('throws RangeError for a single failure time', () => {
    expect(() => weibull({ failureTimes: [100] })).toThrow(RangeError);
  });
  it('throws RangeError for a non-positive failure time', () => {
    expect(() => weibull({ failureTimes: [0, 120, 130] })).toThrow(RangeError);
  });
  it('throws RangeError for identical failure times', () => {
    expect(() => weibull({ failureTimes: [100, 100, 100] })).toThrow(RangeError);
  });
  it('throws RangeError for a negative missionTime', () => {
    expect(() => weibull({ failureTimes: [100, 120, 130], missionTime: -1 })).toThrow(RangeError);
  });
});

describe('weibull refusal codes', () => {
  it('names the first non-positive failure time', () => {
    expect(() => weibull({ failureTimes: [10, 0, 30] }))
      .toThrow(expect.objectContaining({ code: 'parameter_out_of_range', parameter: 'failureTimes[1]', exclusive_min: 0, got: 0 }));
  });
});

// Lawless (1982), the 23 ball bearings (millions of revolutions): the published maximum-likelihood fit is
// shape 2.102 and scale 81.88 — quoted to four digits, so the tolerance is the rounding of that quote.
const BEARINGS = [
  17.88, 28.92, 33.0, 41.52, 42.12, 45.6, 48.8, 51.84, 51.96, 54.12, 55.56, 67.8,
  68.64, 68.64, 68.88, 84.12, 93.12, 98.64, 105.12, 105.84, 127.92, 128.04, 173.4,
];

describe('weibull estimators', () => {
  it('reproduces the published maximum-likelihood fit of the 23 bearings', () => {
    const r = weibull({ failureTimes: BEARINGS, method: 'mle' });
    expect(r.beta).toBeCloseTo(2.102, 2);
    expect(r.eta).toBeCloseTo(81.88, 1);
    expect(r.method).toBe('mle');
    expect(r.failureCount).toBe(23);
    expect(r.suspensionCount).toBe(0);
    expect(r.failureMode).toBe('wearout');
  });

  it('keeps rank regression of Y on X as the default without suspensions', () => {
    const implicit = weibull({ failureTimes: BEARINGS });
    const explicit = weibull({ failureTimes: BEARINGS, method: 'rry' });
    expect(implicit.method).toBe('rry');
    expect(implicit).toEqual(explicit);
    // The long-standing value for these data: unchanged by the new options.
    expect(implicit.beta).toBeCloseTo(2.1819, 4);
  });

  it('rank regression of X on Y gives its own line, with the same plot positions', () => {
    const rrx = weibull({ failureTimes: BEARINGS, method: 'rrx' });
    expect(rrx.method).toBe('rrx');
    expect(rrx.beta).toBeCloseTo(2.2485, 3);
    // Regressing the other way never lowers the slope below Y-on-X when the correlation is below 1.
    expect(rrx.beta).toBeGreaterThan(weibull({ failureTimes: BEARINGS }).beta);
  });

  it('defaults to maximum likelihood when suspensions are given', () => {
    const r = weibull({ failureTimes: [16, 34, 53, 75, 93, 120], suspensions: [150, 150, 150, 150] });
    expect(r.method).toBe('mle');
    expect(r.failureCount).toBe(6);
    expect(r.suspensionCount).toBe(4);
  });

  it('matches an independent profile-likelihood maximisation with right-censored units', () => {
    // Reference: golden-section search over beta of the profile log-likelihood (eta in closed form) — beta 1.24384, eta 154.515.
    const r = weibull({ failureTimes: [16, 34, 53, 75, 93, 120], suspensions: [150, 150, 150, 150] });
    expect(r.beta).toBeCloseTo(1.2438, 3);
    expect(r.eta).toBeCloseTo(154.52, 1);
  });

  it('uses suspended units: running units that outlast the failures lengthen the life estimate', () => {
    const failures = [16, 34, 53, 75, 93, 120];
    const without = weibull({ failureTimes: failures, method: 'mle' });
    const withRunning = weibull({ failureTimes: failures, suspensions: [150, 150, 150, 150] });
    expect(withRunning.eta).toBeGreaterThan(without.eta);
  });

  it('satisfies the likelihood equations at the answer (censored)', () => {
    const failures = [16, 34, 53, 75, 93, 120];
    const suspended = [60, 100, 150, 150];
    const r = weibull({ failureTimes: failures, suspensions: suspended });
    const all = [...failures, ...suspended];
    const beta = r.beta;
    const sumPow = all.reduce((s, t) => s + t ** beta, 0);
    const sumPowLog = all.reduce((s, t) => s + t ** beta * Math.log(t), 0);
    const meanFailureLog = failures.reduce((s, t) => s + Math.log(t), 0) / failures.length;
    // beta is rounded to 4 digits in the result, so the residual is small but not zero.
    expect(Math.abs(sumPowLog / sumPow - 1 / beta - meanFailureLog)).toBeLessThan(1e-3);
    expect(r.eta).toBeCloseTo((sumPow / failures.length) ** (1 / beta), 0);
  });

  it('orders failures and suspensions together with Johnson adjusted ranks', () => {
    // Textbook case: failure 10, suspension 20, failures 30 and 40 give adjusted ranks 1, 2.3333, 3.6667 out of N = 4.
    const f = [1, 2.3333333333333335, 3.666666666666667].map((rank) => (rank - 0.3) / 4.4);
    const x = [10, 30, 40].map(Math.log);
    const y = f.map((v) => Math.log(Math.log(1 / (1 - v))));
    const n = 3;
    const sx = x.reduce((a, b) => a + b, 0);
    const sy = y.reduce((a, b) => a + b, 0);
    const sxy = x.reduce((a, v, i) => a + v * y[i], 0);
    const sxx = x.reduce((a, v) => a + v * v, 0);
    const slope = (n * sxy - sx * sy) / (n * sxx - sx * sx);
    const r = weibull({ failureTimes: [10, 30, 40], suspensions: [20], method: 'rry' });
    expect(r.beta).toBeCloseTo(slope, 3);
  });

  it('puts a failure before a suspension at the same time', () => {
    const tiedFirst = weibull({ failureTimes: [10, 30, 40], suspensions: [30], method: 'rry' });
    const laterSuspension = weibull({ failureTimes: [10, 30, 40], suspensions: [30.0000001], method: 'rry' });
    expect(tiedFirst.beta).toBeCloseTo(laterSuspension.beta, 4);
  });

  it('rank methods accept suspensions', () => {
    const rrx = weibull({ failureTimes: [16, 34, 53, 75, 93, 120], suspensions: [150, 150, 150, 150], method: 'rrx' });
    expect(rrx.method).toBe('rrx');
    expect(rrx.beta).toBeGreaterThan(0);
    expect(rrx.suspensionCount).toBe(4);
  });

  it('reports a plot-fit R² for maximum likelihood, never below zero', () => {
    const r = weibull({ failureTimes: BEARINGS, method: 'mle' });
    expect(r.r2).toBeGreaterThan(0.9);
    expect(r.r2).toBeLessThanOrEqual(1);
  });

  it('refuses the new inputs with coded errors', () => {
    expect(() => weibull({ failureTimes: [10, 20, 30], suspensions: [0] }))
      .toThrow(expect.objectContaining({ code: 'parameter_out_of_range', parameter: 'suspensions[0]' }));
    expect(() => weibull({ failureTimes: [10, 20, 30], suspensions: [5, -1] }))
      .toThrow(expect.objectContaining({ parameter: 'suspensions[1]' }));
    // @ts-expect-error — an option the type does not allow, as form data could deliver it
    expect(() => weibull({ failureTimes: [10, 20, 30], method: 'bayes' }))
      .toThrow(expect.objectContaining({ code: 'unknown_option', parameter: 'method', got: 'bayes' }));
    expect(() => weibull({ failureTimes: [10, 20, 30], suspensions: [Number.NaN] })).toThrow(RangeError);
  });

  it('stays finite when running units far beyond the failures anchor the fit', () => {
    // A unit still running far beyond the failures gives the likelihood a finite maximum even when the failures are close together.
    const r = weibull({ failureTimes: [100, 100.0001], suspensions: [1e9], method: 'mle' });
    expect(Number.isFinite(r.beta)).toBe(true);
    expect(Number.isFinite(r.eta)).toBe(true);
  });
});

describe('weibull maximum likelihood out of range', () => {
  it('refuses failure times so close together that the shape would exceed what the solver searches', () => {
    expect(() => weibull({ failureTimes: [100, 100.0001], method: 'mle' }))
      .toThrow(expect.objectContaining({ code: 'degenerate_data', parameter: 'failureTimes' }));
  });
});
