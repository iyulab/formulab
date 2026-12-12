import type { FlatPatternInput, FlatPatternResult } from './types.js';
import { assertBendDomain, EXTREME_BEND_ANGLE, resolveKFactor } from './bendDomain.js';
import { requireFinite } from '../utils.js';
import { Notes } from '../diagnostics.js';
import { inputRangeError } from '../errors.js';

/**
 * Calculate flat pattern length for bent sheet metal.
 *
 * For L-shape: Flat Length = flangeA + flangeB - Bend Deduction
 * For U-shape: Flat Length = flangeA + flangeB + flangeC - 2 x Bend Deduction
 *
 * @param input - Flat pattern input parameters
 * @returns FlatPatternResult with flat length, BA, BD, and K-factor
 * @throws RangeError if shapeType is not lShape or uShape, material is unknown and no kFactor is given,
 *   thickness ≤ 0, insideRadius < 0, bendAngle is not strictly between 0 and 180°,
 *   kFactor is outside [0, 1], a flange length (flangeC for a U-shape) is not positive, or the resulting
 *   flat length is not positive (flanges shorter than the bend deductions — no such part exists)
 */
export function flatPattern(input: FlatPatternInput): FlatPatternResult {
  requireFinite('flatPattern', input);
  const {
    shapeType,
    thickness,
    bendAngle,
    insideRadius,
    material = 'mildSteel',
    flangeA,
    flangeB,
    flangeC = 0,
  } = input;

  // An unknown shape used to be bent as a U, and an unknown material reported as a K-factor out of
  // range — each error named the wrong field.
  if (shapeType !== 'lShape' && shapeType !== 'uShape') {
    throw inputRangeError(`shapeType must be lShape or uShape, got ${String(shapeType)}`, {
      code: 'unknown_option', parameter: 'shapeType', got: String(shapeType),
    });
  }
  const kFactor = resolveKFactor(material, input.kFactor);
  assertBendDomain({ thickness, bendAngle, insideRadius, kFactor });
  if (!(flangeA > 0)) {
    throw inputRangeError('flangeA must be greater than 0', {
      code: 'parameter_out_of_range', parameter: 'flangeA', exclusive_min: 0, got: flangeA,
    });
  }
  if (!(flangeB > 0)) {
    throw inputRangeError('flangeB must be greater than 0', {
      code: 'parameter_out_of_range', parameter: 'flangeB', exclusive_min: 0, got: flangeB,
    });
  }
  if (shapeType !== 'lShape' && !(flangeC > 0)) {
    throw inputRangeError('flangeC must be greater than 0', {
      code: 'parameter_out_of_range', parameter: 'flangeC', exclusive_min: 0, got: flangeC,
    });
  }

  // Convert bend angle to radians
  const bendAngleRad = (bendAngle * Math.PI) / 180;

  // Calculate Bend Allowance (BA)
  const ba = bendAngleRad * (insideRadius + kFactor * thickness);

  // Calculate Outside Setback (OSSB)
  const halfAngleRad = bendAngleRad / 2;
  const ossb = (insideRadius + thickness) * Math.tan(halfAngleRad);

  // Calculate Bend Deduction (BD)
  const bd = 2 * ossb - ba;

  // Calculate flat length based on shape type
  let flatLength: number;

  if (shapeType === 'lShape') {
    // L-shape: one bend
    flatLength = flangeA + flangeB - bd;
  } else {
    // U-shape: two bends
    flatLength = flangeA + flangeB + flangeC - 2 * bd;
  }

  if (!(flatLength > 0)) {
    throw inputRangeError('flatLength must be greater than 0: the flanges are shorter than the bend deductions', { code: 'invalid_geometry' });
  }

  const notes = new Notes();
  if (bendAngle > EXTREME_BEND_ANGLE) {
    notes.add(`Extreme bend angle (${bendAngle}) may cause springback issues`, {
      code: 'bend_angle_extreme', parameter: 'bendAngle', got: bendAngle, max: EXTREME_BEND_ANGLE,
    });
  }

  return {
    flatLength,
    bendAllowance: ba,
    bendDeduction: bd,
    kFactor,
    warnings: notes.warnings,
    diagnostics: notes.diagnostics,
  };
}
