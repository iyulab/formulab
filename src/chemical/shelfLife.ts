import { roundTo, requireFinite } from '../utils.js';
import type { ShelfLifeInput, ShelfLifeResult } from './types.js';
import { inputRangeError } from '../errors.js';

/**
 * Estimate shelf life at different storage temperatures using Q10 rule.
 *
 * The Q10 rule states that reaction rate doubles (or increases by Q10 factor)
 * for every 10 degree C increase in temperature.
 *
 * Acceleration Factor = Q10 ^ ((refTemp - targetTemp) / 10)
 * Estimated Shelf Life = shelfLifeAtRef * accelerationFactor
 *
 * @param input - Shelf life input with reference values and Q10 factor
 * @returns Estimated shelf life at target temperature
 * @throws RangeError if shelfLifeAtRef or q10 is not greater than 0, or if
 *   refTemp or targetTemp is at or below absolute zero (-273.15 °C)
 */
export function shelfLife(input: ShelfLifeInput): ShelfLifeResult {
  requireFinite('shelfLife', input);
  const { shelfLifeAtRef, refTemp, targetTemp, q10 } = input;

  // A negative reference shelf life scales to a negative one at any temperature.
  if (!(shelfLifeAtRef > 0)) {
    throw inputRangeError('shelfLifeAtRef must be greater than 0', {
      code: 'parameter_out_of_range', parameter: 'shelfLifeAtRef', exclusive_min: 0, got: shelfLifeAtRef,
    });
  }
  // Q10 is raised to a possibly negative or fractional power.
  if (!(q10 > 0)) {
    throw inputRangeError('q10 must be greater than 0', {
      code: 'parameter_out_of_range', parameter: 'q10', exclusive_min: 0, got: q10,
    });
  }

  // Temperatures are in °C; nothing is colder than absolute zero.
  if (!(refTemp > -273.15)) {
    throw inputRangeError('refTemp must be above absolute zero (-273.15 °C)', {
      code: 'parameter_out_of_range', parameter: 'refTemp', exclusive_min: -273.15, got: refTemp,
    });
  }
  if (!(targetTemp > -273.15)) {
    throw inputRangeError('targetTemp must be above absolute zero (-273.15 °C)', {
      code: 'parameter_out_of_range', parameter: 'targetTemp', exclusive_min: -273.15, got: targetTemp,
    });
  }

  const tempDifference = refTemp - targetTemp;

  // Acceleration factor: Q10 ^ (deltaT / 10)
  // If target is colder, factor > 1 (longer shelf life)
  // If target is warmer, factor < 1 (shorter shelf life)
  const accelerationFactor = Math.pow(q10, tempDifference / 10);

  const estimatedShelfLife = shelfLifeAtRef * accelerationFactor;

  return {
    estimatedShelfLife: roundTo(estimatedShelfLife, 4),
    accelerationFactor: roundTo(accelerationFactor, 4),
    refTemp,
    targetTemp,
    tempDifference,
  };
}
