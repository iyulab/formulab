import { requireFinite } from '../utils.js';
import { inputRangeError } from '../errors.js';
import type { KFactorDin6935Input, KFactorDin6935Result } from './types.js';

/** Above this inside radius to thickness ratio equation (3) no longer holds and k is 1. */
const RATIO_LIMIT = 5;

/** The smallest inside radius to thickness ratio `kFactorDin6935()` takes: equation (3) reaches k = 0 there (about 0.0501). */
export const DIN_6935_MIN_RADIUS_RATIO = 10 ** -1.3;

/**
 * K-factor of a cold-bent flat steel part from its inside radius and thickness, per DIN 6935.
 *
 * The standard places the neutral fibre at k * s / 2 from the inside surface, with
 *
 *   k = 0.65 + 0.5 * log10(r / s)   for r / s <= 5
 *   k = 1                           for r / s > 5
 *
 * so the K-factor used by `bendAllowance()` and `flatPattern()` - the same distance as a fraction of the
 * whole thickness - is k / 2: 0.325 at r = s, 0.5 from r = 5s. Unlike the per-material defaults it follows
 * the bend: a tight radius moves the neutral axis inwards.
 *
 * The standard covers flat steel products. It gives no factor for aluminium or other metals.
 *
 * @reference DIN 6935:2010-01, Clause 7, equation (3) and Figure 7.
 * @param input - thickness and inside radius, in the same length unit
 * @returns the K-factor, the standard's own correction factor k and the ratio r / s
 * @throws RangeError if thickness <= 0, or insideRadius is so small (r / s below about 0.05) that the
 *   equation puts the neutral axis outside the sheet
 */
export function kFactorDin6935(input: KFactorDin6935Input): KFactorDin6935Result {
  requireFinite('kFactorDin6935', input);
  const { thickness, insideRadius } = input;

  if (!(thickness > 0)) {
    throw inputRangeError('thickness must be greater than 0', {
      code: 'parameter_out_of_range', parameter: 'thickness', exclusive_min: 0, got: thickness,
    });
  }
  const minRadius = DIN_6935_MIN_RADIUS_RATIO * thickness;
  if (!(insideRadius >= minRadius)) {
    throw inputRangeError(`insideRadius must be at least ${minRadius} for the DIN 6935 factor at this thickness`, {
      code: 'parameter_out_of_range', parameter: 'insideRadius', min: minRadius, bound_by: ['thickness'], got: insideRadius,
    });
  }

  const radiusRatio = insideRadius / thickness;
  // At the lower limit the logarithm can land a rounding error below 0.
  const correctionFactor = radiusRatio > RATIO_LIMIT ? 1 : Math.max(0, 0.65 + 0.5 * Math.log10(radiusRatio));
  return { kFactor: correctionFactor / 2, correctionFactor, radiusRatio };
}
