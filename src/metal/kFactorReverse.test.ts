import { describe, it, expect } from 'vitest';
import { kFactorReverse, kFactorReverseRange } from './kFactorReverse.js';
import { bendAllowance } from './bendAllowance.js';

describe('kFactorReverse', () => {
  // Golden guard. `kFactorReverse` is the exact inverse of `bendAllowance`, yet
  // every case below was previously asserted only qualitatively (>0, or a loose
  // 0.3-0.6 band) — the same vacuous-test pattern that let a ~36% physics error
  // hide in `pressFit`. These tests run the forward calc with a KNOWN K, take its
  // flat length, and require the reverse to recover that exact K. A sign or algebra
  // error in the inverse would break the round-trip regardless of the loose bands.
  describe('golden values (inverse of bendAllowance)', () => {
    const cases = [
      { thickness: 2, insideRadius: 3, bendAngle: 90, kFactor: 0.33, legA: 50, legB: 40 },
      { thickness: 5, insideRadius: 8, bendAngle: 90, kFactor: 0.44, legA: 100, legB: 60 },
      { thickness: 1.5, insideRadius: 2, bendAngle: 45, kFactor: 0.40, legA: 40, legB: 30 },
      { thickness: 3, insideRadius: 4, bendAngle: 120, kFactor: 0.45, legA: 100, legB: 80 },
    ];

    for (const c of cases) {
      it(`recovers K=${c.kFactor} (T=${c.thickness}, R=${c.insideRadius}, ${c.bendAngle}deg)`, () => {
        const fwd = bendAllowance({
          thickness: c.thickness,
          bendAngle: c.bendAngle,
          insideRadius: c.insideRadius,
          kFactor: c.kFactor,
        });
        const measuredFlatLength = c.legA + c.legB - fwd.bendDeduction!;
        const result = kFactorReverse({
          thickness: c.thickness,
          bendAngle: c.bendAngle,
          insideRadius: c.insideRadius,
          measuredFlatLength,
          legA: c.legA,
          legB: c.legB,
        });
        expect(result.kFactor).toBeCloseTo(c.kFactor, 6);
      });
    }

    it('matches a hand-worked value (K=0.33 at flat 85.74911mm)', () => {
      // T=2, R=3, 90deg: BA=(pi/2)(3+0.33*2)=5.74911; OSSB=(3+2)tan45=5;
      // BD=2*5-5.74911=4.25089; flat=50+40-4.25089=85.74911.
      const result = kFactorReverse({
        thickness: 2,
        bendAngle: 90,
        insideRadius: 3,
        measuredFlatLength: 85.74911,
        legA: 50,
        legB: 40,
      });
      expect(result.kFactor).toBeCloseTo(0.33, 4);
    });
  });

  describe('basic K-factor calculation', () => {
    it('should reverse calculate K-factor from measured flat length', () => {
      const result = kFactorReverse({
        thickness: 2,
        bendAngle: 90,
        insideRadius: 3,
        measuredFlatLength: 75,
        legA: 50,
        legB: 30,
      });

      expect(result.kFactor).toBeGreaterThan(0);
      expect(result.kFactor).toBeLessThan(1);
    });

    it('should return typical K-factor range for standard bend', () => {
      // For R=3, T=2, K≈0.44
      // OSSB = (3+2) × tan(45°) = 5
      // BA = (π/2) × (3 + 0.44 × 2) ≈ 6.1
      // BD = 2×5 - 6.1 = 3.9
      // measuredFlatLength = 50 + 30 - 3.9 = 76.1
      const result = kFactorReverse({
        thickness: 2,
        bendAngle: 90,
        insideRadius: 3,
        measuredFlatLength: 76.1,
        legA: 50,
        legB: 30,
      });

      // Typical K-factor is between 0.3 and 0.5
      expect(result.kFactor).toBeGreaterThan(0.3);
      expect(result.kFactor).toBeLessThan(0.6);
    });
  });

  describe('different bend angles', () => {
    it('should calculate K-factor for 45 degree bend', () => {
      // For 45° bend, R=3, T=2, K≈0.44
      // halfAngle = 22.5°, tan(22.5°) ≈ 0.414
      // OSSB = (3+2) × 0.414 ≈ 2.07
      // BA = (π/4) × (3 + 0.44 × 2) ≈ 3.05
      // BD = 2×2.07 - 3.05 ≈ 1.09
      // measuredFlatLength = 50 + 30 - 1.09 ≈ 78.9
      const result = kFactorReverse({
        thickness: 2,
        bendAngle: 45,
        insideRadius: 3,
        measuredFlatLength: 78.9,
        legA: 50,
        legB: 30,
      });

      expect(result.kFactor).toBeGreaterThan(0);
    });

    it('should calculate K-factor for 120 degree bend', () => {
      const result = kFactorReverse({
        thickness: 2,
        bendAngle: 120,
        insideRadius: 3,
        measuredFlatLength: 72,
        legA: 50,
        legB: 30,
      });

      expect(result.kFactor).toBeGreaterThan(0);
    });
  });

  describe('thickness variations', () => {
    it('should work with thin material', () => {
      const result = kFactorReverse({
        thickness: 1,
        bendAngle: 90,
        insideRadius: 1.5,
        measuredFlatLength: 38,
        legA: 25,
        legB: 15,
      });

      expect(result.kFactor).toBeGreaterThan(0);
    });

    it('should work with thick material', () => {
      // For thick material with R=8, T=5, K≈0.44
      // OSSB = (8+5) × tan(45°) = 13
      // BA = (π/2) × (8 + 0.44 × 5) ≈ 16.0
      // BD = 2×13 - 16 = 10
      // measuredFlatLength = 100 + 60 - 10 = 150
      const result = kFactorReverse({
        thickness: 5,
        bendAngle: 90,
        insideRadius: 8,
        measuredFlatLength: 150,
        legA: 100,
        legB: 60,
      });

      expect(result.kFactor).toBeGreaterThan(0);
    });
  });

  describe('radius variations', () => {
    it('should handle tight radius bend', () => {
      // For R=T=2, K≈0.44
      // OSSB = (2+2) × tan(45°) = 4
      // BA = (π/2) × (2 + 0.44 × 2) ≈ 4.5
      // BD = 2×4 - 4.5 = 3.5
      // measuredFlatLength = 50 + 30 - 3.5 = 76.5
      const result = kFactorReverse({
        thickness: 2,
        bendAngle: 90,
        insideRadius: 2, // Equal to thickness
        measuredFlatLength: 76.5,
        legA: 50,
        legB: 30,
      });

      expect(result.kFactor).toBeGreaterThan(0);
    });

    it('should handle large radius bend', () => {
      // 73.12 mm is the flat length bendAllowance() gives for K = 0.45 (BD = 6.88). The old fixture,
      // 78 mm, implied K = 2.0 — a neutral axis outside the sheet — and passed a `> 0` assertion.
      const result = kFactorReverse({
        thickness: 2,
        bendAngle: 90,
        insideRadius: 10,
        measuredFlatLength: 73.12,
        legA: 50,
        legB: 30,
      });

      expect(result.kFactor).toBeCloseTo(0.45, 2);
    });
  });

  describe('real-world scenarios', () => {
    it('should determine K-factor for aluminum bracket', () => {
      // For 90° bend with R=2, T=1.5, K≈0.42
      // OSSB = (2+1.5) × tan(45°) = 3.5
      // BA = (π/2) × (2 + 0.42 × 1.5) ≈ 4.13
      // BD = 2×3.5 - 4.13 = 2.87
      // measuredFlatLength = 40 + 30 - 2.87 = 67.13
      const result = kFactorReverse({
        thickness: 1.5,
        bendAngle: 90,
        insideRadius: 2,
        measuredFlatLength: 67.1,
        legA: 40,
        legB: 30,
      });

      // Aluminum typically has K-factor around 0.40-0.42
      expect(result.kFactor).toBeGreaterThan(0.35);
      expect(result.kFactor).toBeLessThan(0.50);
    });

  });

  describe('kFactorReverseRange', () => {
    // Hand-worked against the same T=2, R=3, 90deg case as the golden test
    // above (measuredFlatLength=85.74911, K nominal ~0.33). kFactor is
    // exactly linear in (insideRadius, measuredFlatLength, legA, legB) at
    // fixed thickness/bendAngle -- confirmed by expanding the formula --
    // so the corner-case delta is exact, not an approximation:
    //   d(kFactor)/d(R)   = (2/angleRad - 1)/T = (4/pi - 1)/2  ~= 0.13662
    //   d(kFactor)/d(mfl) = 1/(angleRad*T)     = 2/pi/2        ~= 0.31831
    //   d(kFactor)/d(legA) = d/d(legB)         = -1/(angleRad*T) ~= -0.31831
    // Worst-case direction at +-0.02mm: max at R+.02/mfl+.02/legA-.02/legB-.02,
    // min at the opposite signs. Total delta = 0.02*(0.13662+0.31831*3) ~= 0.02183.
    it('brackets the golden K=0.33 case within the hand-derived linear delta', () => {
      const result = kFactorReverseRange({
        thickness: 2,
        bendAngle: 90,
        insideRadius: 3,
        measuredFlatLength: 85.74911,
        legA: 50,
        legB: 40,
      });
      expect(result.kFactor).toBeCloseTo(0.33, 4);
      expect(result.kFactorMax).toBeCloseTo(0.35183, 3);
      expect(result.kFactorMin).toBeCloseTo(0.30817, 3);
      // The nominal value is exactly what plain kFactorReverse returns.
      expect(result.kFactor).toBe(kFactorReverse({
        thickness: 2, bendAngle: 90, insideRadius: 3,
        measuredFlatLength: 85.74911, legA: 50, legB: 40,
      }).kFactor);
    });

    it('respects a caller-supplied instrument uncertainty (vernier caliper, +-0.05mm)', () => {
      const tight = kFactorReverseRange({
        thickness: 2, bendAngle: 90, insideRadius: 3,
        measuredFlatLength: 85.74911, legA: 50, legB: 40,
      }, 0.02);
      const loose = kFactorReverseRange({
        thickness: 2, bendAngle: 90, insideRadius: 3,
        measuredFlatLength: 85.74911, legA: 50, legB: 40,
      }, 0.05);
      const tightWidth = tight.kFactorMax - tight.kFactorMin;
      const looseWidth = loose.kFactorMax - loose.kFactorMin;
      // Linear in the uncertainty half-width, so 0.05/0.02 = 2.5x wider.
      expect(looseWidth).toBeCloseTo(tightWidth * 2.5, 4);
    });

    it('always brackets the nominal value (min <= value <= max)', () => {
      const cases = [
        // Flat lengths from bendAllowance() at K = 0.40 and 0.45; the old 68 and 155 mm implied K = −0.57 and 5.4.
        { thickness: 1.5, insideRadius: 2, bendAngle: 45, legA: 40, legB: 30, measuredFlatLength: 69.14 },
        { thickness: 5, insideRadius: 8, bendAngle: 150, legA: 100, legB: 60, measuredFlatLength: 89.8 },
      ];
      for (const c of cases) {
        const r = kFactorReverseRange(c);
        expect(r.kFactorMin).toBeLessThanOrEqual(r.kFactor);
        expect(r.kFactor).toBeLessThanOrEqual(r.kFactorMax);
      }
    });

    // T 2, R 3, 90°, legs 40 + 40: K = 0 and K = 1 give flat lengths 74.712 and 77.854 mm.
    const edge = { thickness: 2, bendAngle: 90, insideRadius: 3, legA: 40, legB: 40 };

    it('accepts a flat length just inside the bend\'s range, even when the uncertainty band reaches past K = 0 or 1', () => {
      for (const measuredFlatLength of [74.72, 74.75, 77.8, 77.84]) {
        const r = kFactorReverseRange({ ...edge, measuredFlatLength });
        expect(r.kFactor).toBeGreaterThanOrEqual(0);
        expect(r.kFactor).toBeLessThanOrEqual(1);
        expect(r.kFactorMin).toBeLessThanOrEqual(r.kFactor);
        expect(r.kFactor).toBeLessThanOrEqual(r.kFactorMax);
      }
    });

    it('refuses a flat length outside the bend\'s range with the bounds of the inputs as entered', () => {
      expect(() => kFactorReverseRange({ ...edge, measuredFlatLength: 74.7 })).toThrow(RangeError);
      let caught: unknown;
      try { kFactorReverseRange({ ...edge, measuredFlatLength: 74.7 }); } catch (e) { caught = e; }
      expect(caught).toMatchObject({
        code: 'parameter_out_of_range', parameter: 'measuredFlatLength', got: 74.7,
        min: expect.closeTo(74.712, 3), max: expect.closeTo(77.854, 3),
      });
    });

    it('bands a sharp bend (inside radius 0), whose radius cannot be measured below zero', () => {
      // Flat length at K = 0.4: 80 − 2·2·tan 45° + (π/2)·0.8.
      const r = kFactorReverseRange({ thickness: 2, bendAngle: 90, insideRadius: 0, legA: 40, legB: 40, measuredFlatLength: 76 + (Math.PI / 2) * 0.8 });
      expect(r.kFactor).toBeCloseTo(0.4, 6);
      expect(r.kFactorMin).toBeLessThan(0.4);
      expect(r.kFactorMax).toBeGreaterThan(0.4);
    });
  });

  describe('steel channel scenario', () => {
    it('should determine K-factor for steel channel', () => {
      // For 90° bend with R=4, T=3, K≈0.44
      // OSSB = (4+3) × tan(45°) = 7
      // BA = (π/2) × (4 + 0.44 × 3) ≈ 8.36
      // BD = 2×7 - 8.36 = 5.64
      // measuredFlatLength = 100 + 80 - 5.64 = 174.36
      const result = kFactorReverse({
        thickness: 3,
        bendAngle: 90,
        insideRadius: 4,
        measuredFlatLength: 174.4,
        legA: 100,
        legB: 80,
      });

      // Steel typically has K-factor around 0.44
      expect(result.kFactor).toBeGreaterThan(0.38);
      expect(result.kFactor).toBeLessThan(0.52);
    });
  });
});

// ERRORS.md guarantees no NaN/Infinity in output fields; these inputs used to
// produce them instead of throwing.
describe('kFactorReverse input domain', () => {
  it('rejects zero thickness that would make an output non-finite', () => {
    expect(() => kFactorReverse({ thickness: 0, bendAngle: 90, insideRadius: 2, measuredFlatLength: 95, legA: 50, legB: 50 })).toThrow(RangeError);
  });

  it('rejects a zero bend angle that would make an output non-finite', () => {
    expect(() => kFactorReverse({ thickness: 2, bendAngle: 0, insideRadius: 2, measuredFlatLength: 95, legA: 50, legB: 50 })).toThrow(RangeError);
  });

});

describe('kFactorReverse — measurements that do not belong to the bend', () => {
  it('throws when the measurements imply a K-factor outside [0, 1] (a 90° part entered as a 60° or 120° bend)', () => {
    // The same part (K = 0.45 at 90°, 73.12 mm) entered with the wrong angle implies K = −1.67 and 3.28.
    const part = { thickness: 2, insideRadius: 10, measuredFlatLength: 73.12, legA: 50, legB: 30 };
    expect(() => kFactorReverse({ ...part, bendAngle: 60 })).toThrow(RangeError);
    expect(() => kFactorReverse({ ...part, bendAngle: 120 })).toThrow(RangeError);
    expect(kFactorReverse({ ...part, bendAngle: 95 }).kFactor).toBeCloseTo(0.823, 2);
    expect(() => kFactorReverse({ thickness: 2, bendAngle: 90, insideRadius: 10, measuredFlatLength: 78, legA: 50, legB: 30 }))
      .toThrow(RangeError);
  });

  it('throws for a negative inside radius', () => {
    expect(() => kFactorReverse({ thickness: 2, bendAngle: 90, insideRadius: -1, measuredFlatLength: 76, legA: 50, legB: 30 }))
      .toThrow(RangeError);
  });
});
