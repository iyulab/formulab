import { describe, it, expect } from 'vitest';
import { cutting } from './cutting.js';

describe('cutting', () => {
  describe('RPM calculation', () => {
    it('should calculate RPM correctly', () => {
      // RPM = 1000 × Vc / (π × D)
      // Vc = 100 m/min, D = 10mm → RPM = 1000 × 100 / (π × 10) ≈ 3183
      const result = cutting({
        operation: 'turning',
        cuttingSpeed: 100,
        toolDiameter: 10,
        feedPerRev: 0.2,
        depthOfCut: 2,
      });

      expect(result.rpm).toBeCloseTo(3183, 0);
    });

    it('should handle larger diameter (lower RPM)', () => {
      const result = cutting({
        operation: 'turning',
        cuttingSpeed: 100,
        toolDiameter: 50,
        feedPerRev: 0.2,
        depthOfCut: 2,
      });

      // RPM = 1000 × 100 / (π × 50) ≈ 637
      expect(result.rpm).toBeCloseTo(637, 0);
    });
  });

  describe('turning operation', () => {
    it('should calculate feed rate for turning', () => {
      const result = cutting({
        operation: 'turning',
        cuttingSpeed: 100,
        toolDiameter: 10,
        feedPerRev: 0.2,
        depthOfCut: 2,
      });

      // Feed rate = RPM × f = 3183 × 0.2 ≈ 636.6 mm/min
      expect(result.feedRate).toBeCloseTo(636.6, 0);
    });

    it('should calculate MRR for turning', () => {
      const result = cutting({
        operation: 'turning',
        cuttingSpeed: 100,
        toolDiameter: 10,
        feedPerRev: 0.2,
        depthOfCut: 2,
      });

      // MRR = feedRate × ap / 1000 = 636.6 × 2 / 1000 ≈ 1.27 cm³/min
      expect(result.mrr).toBeCloseTo(1.27, 1);
    });
  });

  describe('milling operation', () => {
    it('should calculate feed rate for milling', () => {
      const result = cutting({
        operation: 'milling',
        cuttingSpeed: 150,
        toolDiameter: 20,
        feedPerTooth: 0.1,
        numberOfTeeth: 4,
        depthOfCut: 3,
        widthOfCut: 10,
      });

      // RPM = 1000 × 150 / (π × 20) ≈ 2387
      // Feed rate = RPM × fz × z = 2387 × 0.1 × 4 ≈ 954.9 mm/min
      expect(result.rpm).toBeCloseTo(2387, 0);
      expect(result.feedRate).toBeCloseTo(954.9, 0);
    });

    it('should calculate MRR for milling', () => {
      const result = cutting({
        operation: 'milling',
        cuttingSpeed: 150,
        toolDiameter: 20,
        feedPerTooth: 0.1,
        numberOfTeeth: 4,
        depthOfCut: 3,
        widthOfCut: 10,
      });

      // MRR = ae × ap × Vf / 1000 = 10 × 3 × 954.9 / 1000 ≈ 28.65 cm³/min
      expect(result.mrr).toBeCloseTo(28.65, 0);
    });
  });

  describe('drilling operation', () => {
    it('should calculate feed rate for drilling', () => {
      const result = cutting({
        operation: 'drilling',
        cuttingSpeed: 30,
        toolDiameter: 8,
        feedPerRev: 0.15,
      });

      // RPM = 1000 × 30 / (π × 8) ≈ 1194
      // Feed rate = RPM × f = 1194 × 0.15 ≈ 179.1 mm/min
      expect(result.rpm).toBeCloseTo(1194, 0);
      expect(result.feedRate).toBeCloseTo(179.1, 0);
    });

    it('should calculate MRR for drilling', () => {
      const result = cutting({
        operation: 'drilling',
        cuttingSpeed: 30,
        toolDiameter: 8,
        feedPerRev: 0.15,
      });

      // MRR = π/4 × D² × f × n / 1000
      // = π/4 × 64 × 0.15 × 1194 / 1000 ≈ 9.0 cm³/min
      expect(result.mrr).toBeCloseTo(9.0, 0);
    });
  });

  describe('edge cases', () => {
    it('should throw for zero tool diameter', () => {
      expect(() => cutting({
        operation: 'turning',
        cuttingSpeed: 100,
        toolDiameter: 0,
        feedPerRev: 0.2,
        depthOfCut: 2,
      })).toThrow(RangeError);
    });

    it('should throw for negative tool diameter', () => {
      expect(() => cutting({
        operation: 'turning',
        cuttingSpeed: 100,
        toolDiameter: -10,
        feedPerRev: 0.2,
        depthOfCut: 2,
      })).toThrow(RangeError);
    });

    it('should reject an explicit zero feed per rev', () => {
      expect(() => cutting({
        operation: 'turning',
        cuttingSpeed: 100,
        toolDiameter: 10,
        feedPerRev: 0,
        depthOfCut: 2,
      })).toThrow(RangeError);
    });

    it('should handle missing optional parameters', () => {
      const result = cutting({
        operation: 'milling',
        cuttingSpeed: 100,
        toolDiameter: 10,
      });

      expect(result.rpm).toBeGreaterThan(0);
      expect(result.feedRate).toBe(0);
    });
  });

  describe('real-world scenarios', () => {
    it('should handle aluminum high-speed cutting', () => {
      const result = cutting({
        operation: 'milling',
        cuttingSpeed: 300, // Aluminum allows high speed
        toolDiameter: 12,
        feedPerTooth: 0.08,
        numberOfTeeth: 3,
        depthOfCut: 5,
        widthOfCut: 6,
      });

      expect(result.rpm).toBeCloseTo(7958, 0);
      expect(result.feedRate).toBeGreaterThan(1500);
    });

    it('should handle steel moderate cutting', () => {
      const result = cutting({
        operation: 'turning',
        cuttingSpeed: 80, // Steel requires lower speed
        toolDiameter: 25,
        feedPerRev: 0.25,
        depthOfCut: 3,
      });

      expect(result.rpm).toBeCloseTo(1019, 0);
    });
  });
});

describe('cutting refusals carry their facts', () => {
  it('names the operation field that is not positive', () => {
    expect(() => cutting({
      operation: 'turning', cuttingSpeed: 100, toolDiameter: 10, feedPerRev: 0, depthOfCut: 2,
    })).toThrow(expect.objectContaining({ code: 'parameter_out_of_range', parameter: 'feedPerRev', exclusive_min: 0, got: 0 }));
  });
});

describe('cutting — milling engagement', () => {
  const mill = { operation: 'milling' as const, cuttingSpeed: 300, toolDiameter: 20, feedPerTooth: 0.1, numberOfTeeth: 4, depthOfCut: 5 };

  it('refuses a width of cut wider than the cutter, naming the diameter as its bound', () => {
    expect(() => cutting({ ...mill, widthOfCut: 50 }))
      .toThrow(expect.objectContaining({ code: 'parameter_out_of_range', parameter: 'widthOfCut', max: 20, got: 50 }));
  });

  it('accepts a full-width slot (width of cut = diameter)', () => {
    expect(cutting({ ...mill, widthOfCut: 20 }).mrr).toBeGreaterThan(0);
  });
});
