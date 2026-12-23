import { describe, it, expect } from 'vitest';
import { sheetStrength } from './sheetStrength.js';
import { pressTonnage } from './pressTonnage.js';
import type { SheetStrengthMaterial } from './types.js';

describe('sheetStrength', () => {
  // The published table in kgf/mm2 (shear, tensile), upper end of a range; 1 kgf = 9.80665 N.
  it.each([
    ['stainlessSteel', 52, 70],
    ['aluminumSoft', 11, 12],
    ['aluminumHard', 16, 22],
  ] as const)('gives the tabulated figures for %s', (material, shear, tensile) => {
    const r = sheetStrength(material);
    expect(Math.abs(r.shearStrength - shear * 9.80665)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(r.tensileStrength - tensile * 9.80665)).toBeLessThanOrEqual(0.5);
  });

  it('gives cold-rolled steel the tabulated minimum shear, and a tensile strength inside the DC01 band', () => {
    const r = sheetStrength('coldRolledSteel');
    expect(r.shearStrength).toBe(255);
    expect(r.tensileStrength).toBeGreaterThanOrEqual(275);
    expect(r.tensileStrength).toBeLessThanOrEqual(410);
  });

  it('gives 6061-T6 its typical 30 ksi shear and 45 ksi tensile', () => {
    const r = sheetStrength('aluminum6061T6');
    expect(r.shearStrength).toBeCloseTo(30 * 6.894757, 0);
    expect(r.tensileStrength).toBeCloseTo(45 * 6.894757, 0);
  });

  it('feeds pressTonnage: a 50 mm hole in 2 mm cold-rolled steel needs more than a 10 t press', () => {
    const r = pressTonnage({ operation: 'blanking', thickness: 2, cuttingPerimeter: 157.1, ...sheetStrength('coldRolledSteel') });
    expect(r.blankingForce).toBeCloseTo(80.12, 2);
    expect(r.requiredTonnage).toBeCloseTo(10.21, 2);
    expect(r.recommendedPress).toBe(20);
  });

  it('hands out a copy, so a caller cannot change the table', () => {
    sheetStrength('aluminumSoft').shearStrength = 1;
    expect(sheetStrength('aluminumSoft').shearStrength).toBe(108);
  });

  it.each(['titanium', 'toString'])('refuses %s', (material) => {
    expect(() => sheetStrength(material as SheetStrengthMaterial))
      .toThrow(expect.objectContaining({ code: 'unknown_option', parameter: 'material', got: material }));
  });
});
