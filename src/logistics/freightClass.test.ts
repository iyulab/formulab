import { describe, it, expect } from 'vitest';
import { freightClass } from './freightClass.js';

describe('freightClass', () => {
  describe('density calculation', () => {
    it('should calculate density from weight and dimensions', () => {
      const result = freightClass({
        weight: 100, // lbs
        length: 24, // inches
        width: 24,
        height: 24,
      });

      // Volume = 24x24x24 = 13824 cu in = 8 cu ft
      // Density = 100 / 8 = 12.5 lbs/cu ft
      expect(result.density).toBeCloseTo(12.5, 1);
      expect(result.volumeCuFt).toBeCloseTo(8, 2);
    });
  });

  describe('freight class determination', () => {
    it('should return class 50 for high density', () => {
      const result = freightClass({
        weight: 500,
        length: 20,
        width: 20,
        height: 20,
      });

      // Density = 500 / 4.63 = 108 lbs/cu ft
      expect(result.freightClass).toBe(50);
      expect(result.className).toContain('Clean');
    });

    it('should return class 100 for medium density', () => {
      const result = freightClass({
        weight: 75,
        length: 24,
        width: 24,
        height: 24,
      });

      // Density = 75 / 8 = 9.375 lbs/cu ft (class 100)
      expect(result.freightClass).toBe(100);
    });

    it('should return class 400 for very low density', () => {
      const result = freightClass({
        weight: 5,
        length: 48,
        width: 48,
        height: 48,
      });

      // Density = 5 / 64 = 0.078 lbs/cu ft
      expect(result.freightClass).toBe(400);
    });
  });

  describe('density scale of NMFTA Docket 2025-1 (13 tiers, in force since 2025-07-19)', () => {
    // A 12 x 12 x 12 in box is exactly 1 cu ft, so the weight in lbs is the density.
    const classAt = (density: number): number =>
      freightClass({ weight: density, length: 12, width: 12, height: 12 }).freightClass;

    it('puts each tier boundary in the higher-density class (lower bound inclusive, upper bound exclusive)', () => {
      const boundaries: Array<[number, number]> = [
        [50, 50], [35, 55], [30, 60], [22.5, 65], [15, 70], [12, 85], [10, 92.5],
        [8, 100], [6, 125], [4, 175], [2, 250], [1, 300],
      ];
      for (const [density, expectedClass] of boundaries) {
        expect(classAt(density), `density ${density}`).toBe(expectedClass);
      }
    });

    it('puts a density just below each boundary in the next class up', () => {
      const justBelow: Array<[number, number]> = [
        [49.99, 55], [34.99, 60], [29.99, 65], [22.49, 70], [14.99, 85], [11.99, 92.5],
        [9.99, 100], [7.99, 125], [5.99, 175], [3.99, 250], [1.99, 300], [0.99, 400],
      ];
      for (const [density, expectedClass] of justBelow) {
        expect(classAt(density), `density ${density}`).toBe(expectedClass);
      }
    });

    it('never returns a class the scale retired (77.5, 110, 150, 200, 500)', () => {
      const retired = new Set([77.5, 110, 150, 200, 500]);
      for (let density = 0.05; density < 120; density += 0.05) {
        expect(retired.has(classAt(density)), `density ${density.toFixed(2)}`).toBe(false);
      }
    });

    it('classifies 8.75 lb/cu ft as class 100 (the old 18-tier table said 110)', () => {
      expect(classAt(8.75)).toBe(100);
    });

    it('classifies 14 lb/cu ft as class 85 (the old 18-tier table said 77.5)', () => {
      expect(classAt(14)).toBe(85);
    });
  });

  describe('class names', () => {
    it('should return appropriate class name', () => {
      const result = freightClass({
        weight: 100,
        length: 24,
        width: 24,
        height: 24,
      });

      expect(result.className.length).toBeGreaterThan(0);
    });
  });

  describe('edge cases', () => {
    it('should throw for zero weight', () => {
      expect(() => freightClass({
        weight: 0,
        length: 24,
        width: 24,
        height: 24,
      })).toThrow();
    });

    it('should throw for zero dimensions', () => {
      expect(() => freightClass({
        weight: 100,
        length: 0,
        width: 24,
        height: 24,
      })).toThrow();
    });
  });

  describe('real-world scenarios', () => {
    it('should classify electronics shipment', () => {
      // Light electronics in larger box for lower density
      const result = freightClass({
        weight: 25,
        length: 24,
        width: 20,
        height: 16,
      });

      // Electronics with lower density typically class 100-150
      expect(result.freightClass).toBeGreaterThanOrEqual(77.5);
      expect(result.freightClass).toBeLessThanOrEqual(200);
    });

    it('should classify furniture shipment', () => {
      const result = freightClass({
        weight: 100,
        length: 72,
        width: 36,
        height: 30,
      });

      // Furniture typically class 150-250
      expect(result.freightClass).toBeGreaterThanOrEqual(125);
    });

    it('should classify heavy machinery', () => {
      const result = freightClass({
        weight: 2000,
        length: 48,
        width: 48,
        height: 36,
      });

      // Dense machinery typically class 50-70
      expect(result.freightClass).toBeLessThanOrEqual(85);
    });
  });
});
