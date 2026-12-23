import { roundTo, requireFinite } from '../utils.js';
import type { PressTonnageInput, PressTonnageResult, BendType } from './types.js';
import { inputRangeError } from '../errors.js';
import { Notes } from '../diagnostics.js';

/** Air bending coefficient K in F = K L t^2 UTS / W, for a die opening of 8 x the thickness. */
const AIR_BEND_COEFFICIENT = 1.33;

/**
 * Bend force coefficient by bend type. Bottoming and coining are multiples of air bending: 5 and 10, the
 * method factors Bystronic publishes ("How to Calculate Press Brake Tonnage": "5.0+ for bottom bending, 10.0+ for
 * coining and 1.0 for air bending"). Both are where the published range starts - the real force can be higher.
 */
const BEND_COEFFICIENT: Record<BendType, number> = {
  air: AIR_BEND_COEFFICIENT,
  bottoming: 5 * AIR_BEND_COEFFICIENT,
  coining: 10 * AIR_BEND_COEFFICIENT,
};

/**
 * Deep Drawing Constants
 * Based on sheet metal forming handbooks and DIN 8584
 */
const DRAW_CONSTANTS = {
  /** Typical limiting draw ratio (LDR) for mild steel */
  LDR_MILD_STEEL: 0.48,
  /** Safe draw ratio for first draw (d/D) */
  SAFE_FIRST_DRAW_RATIO: 0.55,
  /** Minimum draw ratio before fracture risk */
  MIN_DRAW_RATIO: 0.45,
  /** Subsequent draw reduction factor */
  SUBSEQUENT_DRAW_FACTOR: 0.75,
  /** Default blank holder pressure (MPa) */
  DEFAULT_BLANK_HOLDER_PRESSURE: 2.5,
  /** Default friction coefficient (lubricated steel) */
  DEFAULT_FRICTION: 0.1,
  /** Efficiency factor for drawing formula */
  DRAW_EFFICIENCY: 0.7,
};

/**
 * Calculate blank holder force for deep drawing
 * F_bh = π/4 × (D² - d²) × p_bh
 *
 * @param blankDiameter D - blank diameter (mm)
 * @param punchDiameter d - punch diameter (mm)
 * @param blankHolderPressure p_bh - pressure (MPa)
 * @returns Force in kN
 */
function calculateBlankHolderForce(
  blankDiameter: number,
  punchDiameter: number,
  blankHolderPressure: number
): number {
  const blankArea = (Math.PI / 4) * (blankDiameter ** 2 - punchDiameter ** 2);
  // blankArea in mm², pressure in MPa = N/mm²
  // Force in N, convert to kN
  return (blankArea * blankHolderPressure) / 1000;
}

/**
 * Calculate drawing force with friction and bending effects
 *
 * Siebel formula (simplified):
 * F_d = π × d × t × σ × [(ln(D/d) + μ × π/2) × (1 + t/(2r)) + C]
 *
 * where:
 *   d = punch diameter
 *   t = thickness
 *   σ = tensile strength (UTS)
 *   D = blank diameter
 *   μ = friction coefficient
 *   r = die radius
 *   C = correction factor (~0.2-0.3)
 *
 * @returns Drawing force in kN
 */
function calculateDrawingForce(
  punchDiameter: number,
  blankDiameter: number,
  thickness: number,
  tensileStrength: number,
  frictionCoefficient: number,
  dieRadius: number
): number {
  const d = punchDiameter;
  const D = blankDiameter;
  const t = thickness;
  const sigma = tensileStrength;
  const mu = frictionCoefficient;
  const r = dieRadius || (5 * thickness); // Default die radius = 5t

  // Natural log of draw ratio inverse (D/d)
  const lnRatio = Math.log(D / d);

  // Friction term around die corner
  const frictionTerm = mu * (Math.PI / 2);

  // Bending/unbending effect over die radius
  const bendingFactor = 1 + t / (2 * r);

  // Correction factor for material flow
  const correctionFactor = 0.25;

  // Siebel formula
  const drawingStress = sigma * ((lnRatio + frictionTerm) * bendingFactor + correctionFactor);

  // Force = stress × wall area
  // Wall area = π × d × t
  const wallArea = Math.PI * d * t;

  // Force in N, convert to kN
  return (wallArea * drawingStress) / 1000;
}

/**
 * Estimate number of draws required based on total reduction
 *
 * First draw: d1/D = 0.55 (55% of blank)
 * Subsequent draws: dn/d(n-1) = 0.75-0.80
 */
function estimateNumberOfDraws(
  blankDiameter: number,
  finalDiameter: number
): { numberOfDraws: number; ratios: number[] } {
  const D = blankDiameter;
  const d_final = finalDiameter;

  // Total draw ratio
  const totalRatio = d_final / D;

  if (totalRatio >= DRAW_CONSTANTS.SAFE_FIRST_DRAW_RATIO) {
    // Single draw possible
    return { numberOfDraws: 1, ratios: [totalRatio] };
  }

  // Multi-draw required
  const ratios: number[] = [];
  let currentDiameter = D;
  let draws = 0;

  // First draw
  let firstDrawDia = D * DRAW_CONSTANTS.SAFE_FIRST_DRAW_RATIO;
  if (firstDrawDia <= d_final) {
    return { numberOfDraws: 1, ratios: [d_final / D] };
  }
  ratios.push(DRAW_CONSTANTS.SAFE_FIRST_DRAW_RATIO);
  currentDiameter = firstDrawDia;
  draws = 1;

  // Subsequent draws
  while (currentDiameter > d_final && draws < 10) {
    const nextDiameter = currentDiameter * DRAW_CONSTANTS.SUBSEQUENT_DRAW_FACTOR;
    if (nextDiameter <= d_final) {
      ratios.push(d_final / currentDiameter);
      draws++;
      break;
    }
    ratios.push(DRAW_CONSTANTS.SUBSEQUENT_DRAW_FACTOR);
    currentDiameter = nextDiameter;
    draws++;
  }

  return { numberOfDraws: draws, ratios };
}

/**
 * Calculate press tonnage for various sheet metal operations.
 *
 * Blanking Force: P = perimeter × thickness × shearStrength
 * Bending Force: P = (K × length × thickness² × tensileStrength) / dieOpening, K = 1.33 for air bending,
 *   5 times that for bottoming and 10 times for coining
 * Drawing Force: Siebel formula with friction, bending effects
 * Blank Holder Force: F_bh = π/4 × (D² - d²) × p_bh
 *
 * References:
 * - DIN 8584 (Deep Drawing)
 * - Schuler Metal Forming Handbook
 * - ASM Metals Handbook Vol. 14
 *
 * @param input - Press tonnage input parameters
 * @returns PressTonnageResult with forces, draw analysis, and warnings
 * @throws RangeError if thickness, dieOpening, tensileStrength, shearStrength, safetyFactor,
 *   frictionCoefficient or dieRadius is not greater than 0; blankHolderPressure or blankDiameter is
 *   negative; a provided drawRatio is not greater than 0; a single operation lacks its own positive
 *   dimension (blanking: cuttingPerimeter, bending: bendLength, drawing: punchDiameter); a combined
 *   operation has a negative cuttingPerimeter, bendLength or punchDiameter (0 = step not included);
 *   the blank diameter (given, or derived as punchDiameter / drawRatio) does not exceed the punch
 *   diameter; or a combined operation has no step (none of the three dimensions is above 0)
 */
export function pressTonnage(input: PressTonnageInput): PressTonnageResult {
  requireFinite('pressTonnage', input);
  const {
    operation,
    thickness,
    tensileStrength,
    shearStrength,
    safetyFactor = 1.25,
    cuttingPerimeter = 0,
    bendLength = 0,
    dieOpening = 8 * thickness,
    bendType = 'air',
    punchDiameter = 0,
    blankDiameter = 0,
    frictionCoefficient = DRAW_CONSTANTS.DEFAULT_FRICTION,
    blankHolderPressure = DRAW_CONSTANTS.DEFAULT_BLANK_HOLDER_PRESSURE,
    dieRadius = 5 * thickness,
  } = input;

  // Bending divides by the die opening, and the drawing bend factor divides by a die radius
  // that defaults to 5 × thickness.
  if (!(thickness > 0)) {
    throw inputRangeError('thickness must be greater than 0', {
      code: 'parameter_out_of_range', parameter: 'thickness', exclusive_min: 0, got: thickness,
    });
  }
  if (!(dieOpening > 0)) {
    throw inputRangeError('dieOpening must be greater than 0', {
      code: 'parameter_out_of_range', parameter: 'dieOpening', exclusive_min: 0, got: dieOpening,
    });
  }
  const positive = { tensileStrength, shearStrength, safetyFactor, frictionCoefficient, dieRadius };
  for (const [name, value] of Object.entries(positive)) {
    if (!(value > 0)) {
      throw inputRangeError(`${name} must be greater than 0`, {
        code: 'parameter_out_of_range', parameter: name, exclusive_min: 0, got: value,
      });
    }
  }
  const nonNegative = { blankHolderPressure, blankDiameter, cuttingPerimeter, bendLength, punchDiameter };
  for (const [name, value] of Object.entries(nonNegative)) {
    if (!(value >= 0)) {
      throw inputRangeError(`${name} must not be negative`, {
        code: 'parameter_out_of_range', parameter: name, min: 0, got: value,
      });
    }
  }
  if (input.drawRatio !== undefined && !(input.drawRatio > 0)) {
    throw inputRangeError('drawRatio must be greater than 0', {
      code: 'parameter_out_of_range', parameter: 'drawRatio', exclusive_min: 0, got: input.drawRatio,
    });
  }
  // A single operation is meaningless without its own dimension; in a combined operation a 0
  // dimension means that step is not part of the job.
  if (operation === 'blanking' && !(cuttingPerimeter > 0)) {
    throw inputRangeError('cuttingPerimeter must be greater than 0', {
      code: 'parameter_out_of_range', parameter: 'cuttingPerimeter', exclusive_min: 0, got: cuttingPerimeter,
    });
  }
  if (operation === 'bending' && !(bendLength > 0)) {
    throw inputRangeError('bendLength must be greater than 0', {
      code: 'parameter_out_of_range', parameter: 'bendLength', exclusive_min: 0, got: bendLength,
    });
  }
  const drawing = operation === 'drawing' || (operation === 'combined' && punchDiameter > 0);
  if (drawing) {
    // The draw ratio divides by the punch diameter and the Siebel term takes ln(D / d).
    if (!(punchDiameter > 0)) {
      throw inputRangeError('punchDiameter must be greater than 0 for drawing', {
        code: 'parameter_out_of_range', parameter: 'punchDiameter', exclusive_min: 0, got: punchDiameter,
      });
    }
    const derivedBlank = blankDiameter > 0
      ? blankDiameter
      : input.drawRatio !== undefined ? punchDiameter / input.drawRatio : 0;
    // A blank no larger than the punch has nothing to draw: ln(D / d) ≤ 0 and the blank holder
    // area π/4 × (D² − d²) turns negative.
    if (derivedBlank > 0 && !(derivedBlank > punchDiameter)) {
      if (blankDiameter > 0) {
        throw inputRangeError('blankDiameter must be greater than punchDiameter', {
          code: 'parameter_out_of_range', parameter: 'blankDiameter', exclusive_min: punchDiameter, bound_by: ['punchDiameter'], got: blankDiameter,
        });
      }
      // The blank was derived from drawRatio (blank = punch / drawRatio), not given: the input to
      // change is the ratio, which must stay below 1 for the blank to exceed the punch.
      throw inputRangeError('drawRatio must be less than 1 (the blank it implies is no larger than the punch)', {
        code: 'parameter_out_of_range', parameter: 'drawRatio', exclusive_max: 1, got: input.drawRatio,
      });
    }
  }
  if (operation === 'combined' && !(cuttingPerimeter > 0 || bendLength > 0 || punchDiameter > 0)) {
    throw inputRangeError('a combined operation needs a cuttingPerimeter, bendLength or punchDiameter above 0', {
      code: 'missing_option', parameter: 'cuttingPerimeter',
    });
  }

  let blankingForce = 0;
  let bendingForce = 0;
  let drawingForce = 0;
  let blankHolderForce = 0;
  let actualDrawRatio = 0;
  let numberOfDraws = 1;
  const notes = new Notes();

  // Calculate blanking force
  if (operation === 'blanking' || (operation === 'combined' && cuttingPerimeter > 0)) {
    // P = L × t × τ (shear strength)
    // Result in N, convert to kN
    blankingForce = (cuttingPerimeter * thickness * shearStrength) / 1000;
  }

  // Calculate bending force
  if (operation === 'bending' || (operation === 'combined' && bendLength > 0)) {
    // P = (K × L × t² × σ) / W
    const k = BEND_COEFFICIENT[bendType];
    // Result in N, convert to kN
    bendingForce = (k * bendLength * thickness * thickness * tensileStrength) / (dieOpening * 1000);
  }

  // Calculate drawing force with enhanced formula
  if (drawing) {
    // Determine blank diameter and draw ratio
    let D = blankDiameter;
    const d = punchDiameter;

    // If blank diameter not provided, estimate from drawRatio input
    if (D <= 0 && input.drawRatio && input.drawRatio > 0) {
      D = d / input.drawRatio;
    }

    // If still no blank diameter, use legacy calculation
    if (D <= 0) {
      // Legacy: simple formula P = n × π × d × t × σ
      const n = 1 / (input.drawRatio || 0.7);
      drawingForce = (n * Math.PI * punchDiameter * thickness * tensileStrength) / 1000;
      actualDrawRatio = input.drawRatio || 0.7;
    } else {
      // Enhanced calculation with blank diameter
      actualDrawRatio = d / D;

      // Calculate drawing force using Siebel formula
      drawingForce = calculateDrawingForce(
        d, D, thickness, tensileStrength, frictionCoefficient, dieRadius
      );

      // Calculate blank holder force
      blankHolderForce = calculateBlankHolderForce(D, d, blankHolderPressure);

      // Estimate number of draws
      const drawEstimate = estimateNumberOfDraws(D, d);
      numberOfDraws = drawEstimate.numberOfDraws;

      // Generate warnings
      if (actualDrawRatio < DRAW_CONSTANTS.MIN_DRAW_RATIO) {
        notes.add(`Draw ratio ${roundTo(actualDrawRatio, 3)} is below safe limit (${DRAW_CONSTANTS.MIN_DRAW_RATIO}). Risk of fracture.`, {
          code: 'draw_ratio_below_limit', parameter: 'drawRatio', got: roundTo(actualDrawRatio, 3), min: DRAW_CONSTANTS.MIN_DRAW_RATIO,
        });
      } else if (actualDrawRatio < DRAW_CONSTANTS.SAFE_FIRST_DRAW_RATIO) {
        notes.add(`Draw ratio ${roundTo(actualDrawRatio, 3)} requires careful process control. Consider annealing between draws.`, {
          code: 'draw_ratio_marginal', parameter: 'drawRatio', got: roundTo(actualDrawRatio, 3), min: DRAW_CONSTANTS.SAFE_FIRST_DRAW_RATIO,
        });
      }

      if (numberOfDraws > 1) {
        notes.add(`Multi-draw operation recommended: ${numberOfDraws} draws required for d/D = ${roundTo(actualDrawRatio, 3)}`, {
          code: 'multiple_draws_required', parameter: 'drawRatio', got: roundTo(actualDrawRatio, 3), count: numberOfDraws,
        });
      }

      if (frictionCoefficient > 0.15) {
        notes.add('High friction coefficient. Ensure adequate lubrication to prevent galling.', {
          code: 'friction_high', parameter: 'frictionCoefficient', got: frictionCoefficient, max: 0.15,
        });
      }

      if (blankHolderPressure > 5) {
        notes.add('High blank holder pressure may cause excessive thinning.', {
          code: 'blank_holder_pressure_high', parameter: 'blankHolderPressure', got: blankHolderPressure, max: 5,
        });
      } else if (blankHolderPressure < 1.5) {
        notes.add('Low blank holder pressure may cause wrinkling.', {
          code: 'blank_holder_pressure_low', parameter: 'blankHolderPressure', got: blankHolderPressure, min: 1.5,
        });
      }
    }
  }

  // Calculate total force (blank holder adds to drawing force requirement)
  const totalForce = blankingForce + bendingForce + drawingForce + blankHolderForce;

  // What the job is made of, in the order the steps run.
  const breakdown = [
    { operation: 'blanking', force: blankingForce },
    { operation: 'bending', force: bendingForce },
    { operation: 'drawing', force: drawingForce },
    { operation: 'blankHolder', force: blankHolderForce },
  ].filter((step) => step.force > 0).map((step) => ({ ...step, force: roundTo(step.force, 2) }));

  // Calculate recommended press tonnage
  // Force in kN, convert to tons (1 ton = 9.80665 kN)
  // Apply safety factor and round up to nearest 10 tons
  const forceInTons = totalForce / 9.80665;
  const requiredTonnage = forceInTons * safetyFactor;
  const recommendedPress = Math.ceil(requiredTonnage / 10) * 10;

  return {
    blankingForce: roundTo(blankingForce, 2),
    bendingForce: roundTo(bendingForce, 2),
    drawingForce: roundTo(drawingForce, 2),
    blankHolderForce: roundTo(blankHolderForce, 2),
    totalForce: roundTo(totalForce, 2),
    requiredTonnage: roundTo(requiredTonnage, 2),
    recommendedPress,
    drawRatio: roundTo(actualDrawRatio, 3),
    numberOfDraws,
    breakdown,
    warnings: notes.warnings,
    diagnostics: notes.diagnostics,
  };
}
