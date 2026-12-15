import { propagate } from '../math.js';
import type { KFactorReverseInput, KFactorReverseResult, KFactorReverseRangeResult } from './types.js';
import { requireFinite } from '../utils.js';
import { inputRangeError } from '../errors.js';

/**
 * Reverse calculate K-factor from measured flat length.
 *
 * Given the measured flat length and leg dimensions, derive the K-factor
 * that would produce that flat length.
 *
 * Process:
 * 1. Calculate bend deduction: BD = legA + legB - measuredFlatLength
 * 2. Calculate OSSB: OSSB = (insideRadius + thickness) x tan(angle/2)
 * 3. Calculate BA: BA = 2 x OSSB - BD
 * 4. Solve for K: BA = angleRad x (insideRadius + K x thickness)
 *    => K = (BA / angleRad - insideRadius) / thickness
 *
 * @param input - K-factor reverse input parameters
 * @returns KFactorReverseResult with calculated K-factor
 * @throws RangeError if thickness ≤ 0, bendAngle is not strictly between 0 and 180, insideRadius < 0, or the
 *   measurements imply a K-factor outside [0, 1] — the neutral axis lies inside the material, so such a K
 *   means the measured flat length does not belong to this bend (a 95° bend measured as a 90° one gave −0.62)
 */
export function kFactorReverse(input: KFactorReverseInput): KFactorReverseResult {
  requireFinite('kFactorReverse', input);
  const {
    thickness,
    bendAngle,
    insideRadius,
    measuredFlatLength,
    legA,
    legB,
  } = input;

  // The K-factor divides by the bend angle in radians and again by the thickness, so a
  // zero in either place yields an infinite K rather than a sheet that cannot be bent.
  if (!(thickness > 0)) {
    throw inputRangeError('thickness must be greater than 0', {
      code: 'parameter_out_of_range', parameter: 'thickness', exclusive_min: 0, got: thickness,
    });
  }
  if (!(bendAngle > 0) || bendAngle >= 180) {
    throw inputRangeError('bendAngle must be greater than 0 and less than 180', {
      code: 'parameter_out_of_range', parameter: 'bendAngle', exclusive_min: 0, exclusive_max: 180, got: bendAngle,
    });
  }
  if (!(insideRadius >= 0)) {
    throw inputRangeError('insideRadius must not be negative', {
      code: 'parameter_out_of_range', parameter: 'insideRadius', min: 0, got: insideRadius,
    });
  }

  // Convert bend angle to radians
  const bendAngleRad = (bendAngle * Math.PI) / 180;

  const ossb = (insideRadius + thickness) * Math.tan(bendAngleRad / 2);
  const kFactor = impliedKFactor(input);
  if (!(kFactor >= 0 && kFactor <= 1)) {
    // The flat length grows with K (flat = legA + legB − 2·OSSB + BA), so K = 0 and K = 1 bound the
    // lengths this bend can produce — stated in the input's own unit, not as the K-factor the caller
    // never entered.
    const flatAt = (k: number) => legA + legB - 2 * ossb + bendAngleRad * (insideRadius + k * thickness);
    throw inputRangeError(
      `the measured flat length does not fit this bend: it implies a K-factor of ${kFactor.toFixed(3)}, outside [0, 1]`,
      { code: 'parameter_out_of_range', parameter: 'measuredFlatLength', min: flatAt(0), max: flatAt(1), bound_by: ['legA', 'legB', 'insideRadius', 'thickness', 'bendAngle'], got: measuredFlatLength },
    );
  }

  return {
    kFactor,
  };
}

/**
 * The K-factor the measurements imply, by the steps in `kFactorReverse`'s doc comment, with no
 * validation: BD = legA + legB − flat, OSSB = (R + T)·tan(θ/2), BA = 2·OSSB − BD,
 * K = (BA / θ − R) / T. `kFactorReverseRange` evaluates it at the corners of the measurement
 * uncertainty, where a perturbed input may sit just outside the domain a caller may enter.
 */
function impliedKFactor(input: KFactorReverseInput): number {
  const { thickness, bendAngle, insideRadius, measuredFlatLength, legA, legB } = input;
  const bendAngleRad = (bendAngle * Math.PI) / 180;
  const bd = legA + legB - measuredFlatLength;
  const ossb = (insideRadius + thickness) * Math.tan(bendAngleRad / 2);
  const ba = 2 * ossb - bd;
  return (ba / bendAngleRad - insideRadius) / thickness;
}

/**
 * K-factor reverse calculation with a defensible range, derived from
 * measurement uncertainty on the physically-measured inputs rather than
 * from the K-factor table's own unsourced defaults (see the
 * `K_FACTOR_TABLE` doc comment in `bendDomain.ts` -- that table has no range to propagate,
 * because it has no source at all). `thickness` and `bendAngle` are
 * treated as exact: they are typically nominal/design values the caller
 * already knows, not measured on the physical part.
 *
 * Uses corner-case interval propagation (`propagate`, `../math.js`), not
 * Monte Carlo -- an engineer wants a range, not a distribution.
 *
 * @param input - same as `kFactorReverse`
 * @param measurementUncertaintyMm - +/- half-width applied to
 *   `measuredFlatLength`, `legA`, `legB`, `insideRadius`. Default 0.02 mm
 *   matches the accuracy commonly specified for a shop-grade digital
 *   caliper (e.g. Mitutoyo 500-series, +/-0.02 mm across the measuring
 *   range) -- a property of the instrument the caller states they used,
 *   not of this formula. Pass a different value for a different
 *   instrument (a dial or vernier caliper is typically +/-0.03 mm or
 *   looser).
 * @returns The K-factor of the measurement as entered (always in [0, 1]) and the band its
 *   uncertainty spans. A band edge may lie slightly outside [0, 1] when the measurement sits near a
 *   bound of the bend's range: the measurement cannot resolve K more finely there.
 * @throws RangeError as `kFactorReverse`, for the measurement as entered — the uncertainty corners are
 *   not validated, so a flat length inside the bend's range and an `insideRadius` of 0 are accepted.
 */
export function kFactorReverseRange(
  input: KFactorReverseInput,
  measurementUncertaintyMm = 0.02,
): KFactorReverseRangeResult {
  requireFinite('kFactorReverseRange', input);
  requireFinite('kFactorReverseRange', { measurementUncertaintyMm });
  // The nominal measurement is validated (and refused with the bounds of the inputs as entered);
  // the corners are not. A flat length just inside the bend's range has corners whose K lies just
  // past 0 or 1, and a sharp bend (insideRadius 0) has a corner at −0.02 mm: validating those
  // refused a valid measurement and reported the bounds of a perturbed input. The band's edges
  // may therefore fall slightly outside [0, 1] — the measurement cannot resolve K more finely there.
  kFactorReverse(input);
  const { value, min, max } = propagate(
    input,
    {
      measuredFlatLength: measurementUncertaintyMm,
      legA: measurementUncertaintyMm,
      legB: measurementUncertaintyMm,
      insideRadius: measurementUncertaintyMm,
    },
    impliedKFactor,
    (k) => k,
  );
  return { kFactor: value, kFactorMin: min, kFactorMax: max };
}
