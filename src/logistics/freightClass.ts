import { roundTo, requireFinite } from '../utils.js';
import type { FreightClassInput, FreightClassResult } from './types.js';
import { inputRangeError } from '../errors.js';

/**
 * NMFC freight class by density — the 13-tier density scale in force since 2025-07-19
 * (NMFTA Docket 2025-1). Each tier is `minDensity <= density < maxDensity` in lb/cu ft.
 * Lower density = higher class = higher shipping cost.
 *
 * The scale replaced the 18-tier guideline (classes 77.5, 110, 150, 200 and 500 no longer exist).
 * It applies to commodities classified by density alone; a commodity with its own handling,
 * stowability or liability characteristics can carry a different class.
 *
 * Verification: the tier boundaries match the density-to-class tables that two carriers
 * (Estes, Freightquote) publish for the July 2025 scale. The NMFTA docket text itself is behind
 * the NMFTA's subscription service and was not read, and no source states a rounding rule for
 * densities that fall exactly on a boundary (here the lower bound belongs to the tier).
 * The class names are illustrative commodities that ride with the class number.
 */
const FREIGHT_CLASS_TABLE: Array<{ minDensity: number; maxDensity: number; freightClass: number; className: string }> = [
  { minDensity: 50, maxDensity: Infinity, freightClass: 50, className: 'Clean Freight' },
  { minDensity: 35, maxDensity: 50, freightClass: 55, className: 'Bricks, Cement' },
  { minDensity: 30, maxDensity: 35, freightClass: 60, className: 'Car Accessories' },
  { minDensity: 22.5, maxDensity: 30, freightClass: 65, className: 'Car Parts' },
  { minDensity: 15, maxDensity: 22.5, freightClass: 70, className: 'Food Items' },
  { minDensity: 12, maxDensity: 15, freightClass: 85, className: 'Crated Machinery' },
  { minDensity: 10, maxDensity: 12, freightClass: 92.5, className: 'Computers, Monitors' },
  { minDensity: 8, maxDensity: 10, freightClass: 100, className: 'Boat Covers, Car Covers' },
  { minDensity: 6, maxDensity: 8, freightClass: 125, className: 'Small Appliances' },
  { minDensity: 4, maxDensity: 6, freightClass: 175, className: 'Clothing, Couches' },
  { minDensity: 2, maxDensity: 4, freightClass: 250, className: 'Bamboo Furniture' },
  { minDensity: 1, maxDensity: 2, freightClass: 300, className: 'Wood Cabinets' },
  { minDensity: 0, maxDensity: 1, freightClass: 400, className: 'Deer Antlers' },
];

/**
 * Calculate NMFC Freight Class based on density
 *
 * Freight class is determined by the density of the shipment (weight per cubic foot).
 * Lower density items have higher freight classes and generally cost more to ship.
 * Uses the 13-tier density scale (classes 50 to 400) in force since 2025-07-19; a commodity
 * with special handling, stowability or liability characteristics can carry a different class.
 *
 * @param input - Package weight and dimensions in imperial units
 * @returns Freight class determination results
 */
export function freightClass(input: FreightClassInput): FreightClassResult {
  requireFinite('freightClass', input);
  const { weight, length, width, height } = input;

  if (weight <= 0) {
    throw inputRangeError('weight must be greater than 0', {
      code: 'parameter_out_of_range', parameter: 'weight', exclusive_min: 0, got: weight,
    });
  }
  if (length <= 0) {
    throw inputRangeError('length must be greater than 0', {
      code: 'parameter_out_of_range', parameter: 'length', exclusive_min: 0, got: length,
    });
  }
  if (width <= 0) {
    throw inputRangeError('width must be greater than 0', {
      code: 'parameter_out_of_range', parameter: 'width', exclusive_min: 0, got: width,
    });
  }
  if (height <= 0) {
    throw inputRangeError('height must be greater than 0', {
      code: 'parameter_out_of_range', parameter: 'height', exclusive_min: 0, got: height,
    });
  }

  // Calculate volume in cubic feet (input is in inches)
  const volumeCuIn = length * width * height;
  const volumeCuFt = volumeCuIn / 1728; // 12^3 = 1728 cubic inches per cubic foot

  // Calculate density (lbs per cubic foot)
  const density = weight / volumeCuFt;

  // Find freight class based on density
  let fc = 400;
  let className = 'Deer Antlers';

  for (const entry of FREIGHT_CLASS_TABLE) {
    if (density >= entry.minDensity && density < entry.maxDensity) {
      fc = entry.freightClass;
      className = entry.className;
      break;
    }
  }

  return {
    density: roundTo(density, 2),
    freightClass: fc,
    className,
    volumeCuFt: roundTo(volumeCuFt, 3),
  };
}
