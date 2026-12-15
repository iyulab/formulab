import { roundTo, requireFinite } from '../utils.js';
import type { BrakingDistanceInput, BrakingDistanceResult } from './types.js';
import { inputRangeError } from '../errors.js';

/**
 * Braking Distance Calculator (AASHTO method)
 *
 * Calculates stopping distance based on:
 * - Reaction distance: d_r = v × t_reaction
 * - Braking distance: d_b = v² / (2 × g × (f ± G))
 *   where G = grade/100 (positive uphill, negative downhill)
 *
 * Reference: AASHTO "A Policy on Geometric Design of Highways and Streets"
 *
 * @throws {RangeError} Speed must be positive
 * @throws {RangeError} Friction coefficient must be positive
 * @throws {RangeError} Reaction time must be non-negative
 * @throws {RangeError} Effective friction (friction + grade) must be positive — vehicle cannot stop on this grade
 * @param input - speed, friction, reaction time, grade
 * @returns stopping distance components
 */
export function brakingDistance(input: BrakingDistanceInput): BrakingDistanceResult {
  requireFinite('brakingDistance', input);
  const { speed, friction, reactionTime, grade } = input;

  if (speed <= 0) {
    throw inputRangeError('Speed must be positive', {
      code: 'parameter_out_of_range', parameter: 'speed', exclusive_min: 0, got: speed,
    });
  }
  if (friction <= 0) {
    throw inputRangeError('Friction coefficient must be positive', {
      code: 'parameter_out_of_range', parameter: 'friction', exclusive_min: 0, got: friction,
    });
  }
  if (reactionTime < 0) {
    throw inputRangeError('Reaction time must be non-negative', {
      code: 'parameter_out_of_range', parameter: 'reactionTime', min: 0, got: reactionTime,
    });
  }

  const g = 9.81; // m/s²
  const speedMps = speed / 3.6; // km/h → m/s
  const gradeDecimal = grade / 100; // % → decimal

  // Reaction distance: d = v × t
  const reactionDist = speedMps * reactionTime;

  // Effective friction considering grade
  // Uphill (positive grade) helps braking, downhill (negative) hinders
  const effectiveFriction = friction + gradeDecimal;

  if (effectiveFriction <= 0) {
    // friction + grade/100 ≤ 0: the grade the caller gave is too steep a descent for this friction.
    throw inputRangeError('Effective friction (friction + grade) must be positive — vehicle cannot stop on this grade', {
      code: 'parameter_out_of_range', parameter: 'grade', exclusive_min: -friction * 100, bound_by: ['friction'], got: grade,
    });
  }

  // Deceleration: a = g × (f ± G)
  const deceleration = g * effectiveFriction;

  // Braking distance: d = v² / (2 × a)
  const brakingDist = (speedMps * speedMps) / (2 * deceleration);

  const totalStoppingDistance = reactionDist + brakingDist;

  return {
    reactionDistance: roundTo(reactionDist, 2),
    brakingDistance: roundTo(brakingDist, 2),
    totalStoppingDistance: roundTo(totalStoppingDistance, 2),
    speedMps: roundTo(speedMps, 2),
    deceleration: roundTo(deceleration, 2),
  };
}
