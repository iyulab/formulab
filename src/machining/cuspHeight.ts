import { roundTo, requireFinite } from '../utils.js';
import type { CuspHeightInput, CuspHeightResult } from './types.js';
import { inputRangeError } from '../errors.js';

/**
 * Calculate the scallop (cusp) height for ball end mill surface finishing.
 *
 * @formula
 *   h = r − √(r² − (stepover/2)²)
 *   Ra ≈ h / 4 (approximate)
 *
 * @reference Oberg, E. et al. "Machinery's Handbook", 31st Ed. — Ball-nose milling.
 *
 * @param input - Cusp height parameters
 * @returns CuspHeightResult with scallop height and approximate Ra
 * @throws RangeError if toolRadius or stepover is not positive, or if stepover exceeds the
 *   tool diameter (adjacent passes never meet, so the formula has no scallop to describe —
 *   without the guard the square root goes negative and the result is silently NaN)
 */
export function cuspHeight(input: CuspHeightInput): CuspHeightResult {
  requireFinite('cuspHeight', input);
  const { toolRadius, stepover } = input;

  if (!(toolRadius > 0)) {
    throw inputRangeError('toolRadius must be greater than 0', {
      code: 'parameter_out_of_range', parameter: 'toolRadius', exclusive_min: 0, got: toolRadius,
    });
  }
  if (!(stepover > 0)) {
    throw inputRangeError('stepover must be greater than 0', {
      code: 'parameter_out_of_range', parameter: 'stepover', exclusive_min: 0, got: stepover,
    });
  }
  if (stepover > 2 * toolRadius) {
    throw inputRangeError('stepover must not exceed the tool diameter (2 x toolRadius)', {
      code: 'parameter_out_of_range', parameter: 'stepover', max: 2 * toolRadius, bound_by: ['toolRadius'], got: stepover,
    });
  }

  const halfStep = stepover / 2;
  const h = toolRadius - Math.sqrt(toolRadius * toolRadius - halfStep * halfStep);

  return {
    cuspHeight: roundTo(h, 4),
    surfaceRoughness: roundTo((h * 1000) / 4, 2), // mm → μm, then /4 for Ra approx
  };
}
