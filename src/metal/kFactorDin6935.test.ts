import { describe, it, expect } from 'vitest';
import { kFactorDin6935 } from './kFactorDin6935.js';
import { bendAllowance } from './bendAllowance.js';

describe('kFactorDin6935', () => {
  // DIN 6935:2010-01, Figure 7: the plotted curve passes k = 0.65 at r/s = 1, 0.8 at 2 and 1 at 5.
  it.each([
    [1, 0.65],
    [2, 0.8005],
    [5, 0.9995],
  ])('gives the plotted factor at r/s = %s', (ratio, k) => {
    const r = kFactorDin6935({ thickness: 2, insideRadius: 2 * ratio });
    expect(r.correctionFactor).toBeCloseTo(k, 4);
    expect(r.kFactor).toBeCloseTo(k / 2, 4);
    expect(r.radiusRatio).toBeCloseTo(ratio, 12);
  });

  // DIN 6935:2010-01, Clause 9, examples 1 and 2: the compensation value v the standard prints for a 90 degree
  // bend, v = pi/2 x (r + k x s / 2) - 2 (r + s); for the 45 degree opening the arc is 3 pi / 4.
  it.each([
    [6, 4, 90, -8.26],
    [20, 4, 90, -13.44],
    [20, 12, 90, -25.41],
    [20, 12, 135, -6.12],
    [10, 5, 135, -1.72],
  ])("reproduces the standard's worked example r = %s, s = %s, bend angle %s: v = %s", (r, s, bendAngle, v) => {
    const { kFactor } = kFactorDin6935({ thickness: s, insideRadius: r });
    const arc = ((bendAngle * Math.PI) / 180) * (r + kFactor * s);
    expect(arc - 2 * (r + s)).toBeCloseTo(v, 2);
  });

  it('is 1 (neutral axis at mid-thickness) above r/s = 5', () => {
    expect(kFactorDin6935({ thickness: 1, insideRadius: 5.01 })).toMatchObject({ kFactor: 0.5, correctionFactor: 1 });
    expect(kFactorDin6935({ thickness: 1, insideRadius: 400 }).kFactor).toBe(0.5);
  });

  it('depends on the ratio only, so inches and millimetres give the same factor', () => {
    const mm = kFactorDin6935({ thickness: 1.5875, insideRadius: 3.175 });
    const inch = kFactorDin6935({ thickness: 0.0625, insideRadius: 0.125 });
    expect(inch.kFactor).toBeCloseTo(mm.kFactor, 12);
  });

  it('feeds bendAllowance the arc the standard measures: angle x (r + k x s / 2)', () => {
    const thickness = 3;
    const insideRadius = 4;
    const { kFactor, correctionFactor } = kFactorDin6935({ thickness, insideRadius });
    const ba = bendAllowance({ thickness, insideRadius, bendAngle: 90, kFactor }).bendAllowance;
    expect(ba).toBeCloseTo((Math.PI / 2) * (insideRadius + (correctionFactor * thickness) / 2), 2);
  });

  it('refuses a radius at which the equation leaves the sheet, and accepts its bound', () => {
    let bound = NaN;
    try {
      kFactorDin6935({ thickness: 2, insideRadius: 0 });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(RangeError);
      expect(e).toMatchObject({ code: 'parameter_out_of_range', parameter: 'insideRadius', bound_by: ['thickness'], got: 0 });
      bound = (e as unknown as { min: number }).min;
    }
    expect(bound).toBeCloseTo(0.1002, 4);
    expect(kFactorDin6935({ thickness: 2, insideRadius: bound }).kFactor).toBeCloseTo(0, 12);
  });

  it('refuses a thickness of 0', () => {
    expect(() => kFactorDin6935({ thickness: 0, insideRadius: 1 })).toThrow(RangeError);
  });
});
