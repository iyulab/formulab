import { roundTo, requireFinite } from '../utils.js';
import type { IlluminanceInput, IlluminanceResult } from './types.js';
import { inputRangeError } from '../errors.js';

/**
 * Simple CU lookup by room index (linear interpolation).
 * Based on typical reflectance values (ceiling 70%, wall 50%, floor 20%).
 */
export const CU_TABLE: [number, number][] = [
  [0.6, 0.22],
  [1.0, 0.34],
  [1.5, 0.45],
  [2.0, 0.52],
  [2.5, 0.57],
  [3.0, 0.60],
  [4.0, 0.65],
  [5.0, 0.68],
];

/** Room-index range the CU table actually covers — outside it, lookupCU() clamps. */
export const CU_TABLE_RANGE: readonly [number, number] = [CU_TABLE[0][0], CU_TABLE[CU_TABLE.length - 1][0]];

function lookupCU(roomIndex: number): number {
  if (roomIndex <= CU_TABLE[0][0]) return CU_TABLE[0][1];
  if (roomIndex >= CU_TABLE[CU_TABLE.length - 1][0]) return CU_TABLE[CU_TABLE.length - 1][1];

  for (let i = 0; i < CU_TABLE.length - 1; i++) {
    const [ri0, cu0] = CU_TABLE[i];
    const [ri1, cu1] = CU_TABLE[i + 1];
    if (roomIndex >= ri0 && roomIndex <= ri1) {
      const t = (roomIndex - ri0) / (ri1 - ri0);
      return cu0 + t * (cu1 - cu0);
    }
  }
  return CU_TABLE[CU_TABLE.length - 1][1];
}

/**
 * Calculate illuminance using the Lumen Method.
 *
 * N = (E × A) / (Φ × CU × MF)
 * Room Index = (L × W) / (Hm × (L + W))
 * Hm = luminaire height − workplane height
 *
 * @param input - Room dimensions and lighting parameters
 * @returns Number of fixtures needed and lighting metrics
 * @throws {RangeError} roomLength, roomWidth, lumensPerLuminaire, or targetLux ≤ 0,
 *   workplaneHeight < 0, or the mounting height above the workplane (luminaireHeight − workplaneHeight) ≤ 0.
 */
export function illuminance(input: IlluminanceInput): IlluminanceResult {
  requireFinite('illuminance', input);
  const {
    roomLength,
    roomWidth,
    luminaireHeight,
    workplaneHeight = 0.85,
    targetLux,
    lumensPerLuminaire,
    wattsPerLuminaire,
    cu: cuOverride,
    mf = 0.8,
  } = input;

  if (roomLength <= 0) {
    throw inputRangeError('roomLength must be greater than 0', {
      code: 'parameter_out_of_range', parameter: 'roomLength', exclusive_min: 0, got: roomLength,
    });
  }
  if (roomWidth <= 0) {
    throw inputRangeError('roomWidth must be greater than 0', {
      code: 'parameter_out_of_range', parameter: 'roomWidth', exclusive_min: 0, got: roomWidth,
    });
  }
  if (lumensPerLuminaire <= 0) {
    throw inputRangeError('lumensPerLuminaire must be greater than 0', {
      code: 'parameter_out_of_range', parameter: 'lumensPerLuminaire', exclusive_min: 0, got: lumensPerLuminaire,
    });
  }
  if (targetLux <= 0) {
    throw inputRangeError('targetLux must be greater than 0', {
      code: 'parameter_out_of_range', parameter: 'targetLux', exclusive_min: 0, got: targetLux,
    });
  }

  if (!(mf > 0)) {
    throw inputRangeError('mf (maintenance factor) must be greater than 0', {
      code: 'parameter_out_of_range', parameter: 'mf', exclusive_min: 0, got: mf,
    });
  }

  const area = roomLength * roomWidth;
  // Heights are above the floor; a workplane below it moves the luminaire's mounting height into the
  // ground and every index computed from it with it.
  if (!(workplaneHeight >= 0)) {
    throw inputRangeError('workplaneHeight must not be negative (height above the floor)', {
      code: 'parameter_out_of_range', parameter: 'workplaneHeight', min: 0, got: workplaneHeight,
    });
  }
  const hm = luminaireHeight - workplaneHeight;

  if (hm <= 0) {
    throw inputRangeError('luminaireHeight must be greater than workplaneHeight', {
      code: 'parameter_out_of_range', parameter: 'luminaireHeight', exclusive_min: workplaneHeight, bound_by: ['workplaneHeight'], got: luminaireHeight,
    });
  }

  // Room Index (Cavity Ratio)
  const roomIndex = (roomLength * roomWidth) / (hm * (roomLength + roomWidth));

  // Coefficient of Utilization. The CU table only covers room indices in CU_TABLE_RANGE;
  // outside it lookupCU() clamps to the boundary CU, which realistic industrial rooms do hit
  // (a 10 m-high warehouse gives RI ≈ 0.55, a 50×30 m factory floor RI ≈ 8.7). Report that so
  // the caller can tell the user the CU is a boundary approximation rather than a table value.
  const cu = cuOverride ?? lookupCU(roomIndex);
  const roomIndexClamped =
    cuOverride === undefined && (roomIndex < CU_TABLE_RANGE[0] || roomIndex > CU_TABLE_RANGE[1]);

  // The luminaire count divides by CU x MF; a zero coefficient of utilization means no
  // light reaches the workplane, which is not a fixture count.
  if (!(cu > 0)) {
    throw inputRangeError('cu (coefficient of utilization) must be greater than 0', {
      code: 'parameter_out_of_range', parameter: 'cu', exclusive_min: 0, got: cu,
    });
  }

  // Number of luminaires: N = (E × A) / (Φ × CU × MF)
  const nExact = (targetLux * area) / (lumensPerLuminaire * cu * mf);
  const fixturesNeeded = Math.ceil(nExact);

  // Actual lux with rounded fixture count
  const totalLumens = fixturesNeeded * lumensPerLuminaire;
  const actualLux = (totalLumens * cu * mf) / area;

  // Power density
  let powerDensity: number | null = null;
  if (wattsPerLuminaire !== undefined && wattsPerLuminaire > 0) {
    powerDensity = (fixturesNeeded * wattsPerLuminaire) / area;
  }

  // Recommended max spacing = 1.5 × Hm
  const recommendedSpacing = 1.5 * hm;

  return {
    fixturesNeeded,
    actualLux: roundTo(actualLux, 4),
    roomIndex: roundTo(roomIndex, 4),
    cu: roundTo(cu, 4),
    roomIndexClamped,
    totalLumens: roundTo(totalLumens, 4),
    powerDensity: powerDensity !== null ? roundTo(powerDensity, 4) : null,
    recommendedSpacing: roundTo(recommendedSpacing, 4),
  };
}
