import { inputRangeError } from '../errors.js';
import type { SheetStrengthMaterial, SheetStrengthResult } from './types.js';

/** The source tabulates kgf/mm2; its own footnote gives {N} = kgf x 9.80665. */
const KGF_MM2 = 9.80665;

/**
 * Shear and tensile strength of common press-shop sheet, in MPa.
 *
 * Where the source prints a range the upper end is taken: the figure sizes a press, and the low end would undersize it.
 *
 * - coldRolledSteel: the source gives minimums only, shear "26 or more" and tensile "28 or more" kgf/mm2. The shear is
 *   that minimum. The tensile strength is a conventional 310 MPa, above the 275 MPa minimum and within the 270-410 MPa
 *   that EN 10130 allows the comparable grade DC01.
 * - stainlessSteel: soft, shear 52, tensile 66-70 kgf/mm2.
 * - aluminumSoft / aluminumHard: commercially pure aluminium, shear 7-11 / 13-16, tensile 8-12 / 17-22 kgf/mm2.
 * - aluminum6061T6: typical datasheet values, 30 ksi shear and 45 ksi tensile, not from the press table.
 */
const SHEET_STRENGTH: Record<SheetStrengthMaterial, SheetStrengthResult> = {
  coldRolledSteel: { shearStrength: Math.round(26 * KGF_MM2), tensileStrength: 310 },
  stainlessSteel: { shearStrength: Math.round(52 * KGF_MM2), tensileStrength: Math.round(70 * KGF_MM2) },
  aluminumSoft: { shearStrength: Math.round(11 * KGF_MM2), tensileStrength: Math.round(12 * KGF_MM2) },
  aluminumHard: { shearStrength: Math.round(16 * KGF_MM2), tensileStrength: Math.round(22 * KGF_MM2) },
  aluminum6061T6: { shearStrength: 207, tensileStrength: 310 },
};

/**
 * Shear and tensile strength of common press-shop sheet, for `pressTonnage()`.
 *
 * Sheet of one grade varies by temper and supplier, so a mill certificate comes before these figures. The cold-rolled
 * steel shear strength is a minimum: actual sheet can be stronger.
 *
 * @reference MISUMI, Products Data, "Calculation of punch strength", Table 1 "Shearing resistance and tensile strengths
 *   of various materials" (after Schuler and Bliss). 6061-T6: Aluminum Association typical properties.
 * @units MPa
 * @param material - one of the tabulated sheet materials
 * @returns the shear strength for blanking and the tensile strength for bending and drawing
 * @throws RangeError if material is not one of the tabulated materials
 */
export function sheetStrength(material: SheetStrengthMaterial): SheetStrengthResult {
  if (!Object.hasOwn(SHEET_STRENGTH, material)) {
    throw inputRangeError(`unknown material: ${String(material)}`, {
      code: 'unknown_option', parameter: 'material', got: String(material),
    });
  }
  return { ...SHEET_STRENGTH[material] };
}
