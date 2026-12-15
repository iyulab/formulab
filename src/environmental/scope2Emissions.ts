import { roundTo, requireFinite } from '../utils.js';
import type { GridRegion, Scope2EmissionsInput, Scope2EmissionsResult } from './types.js';
import { inputRangeError } from '../errors.js';

/**
 * Grid emission factors (gCO2/kWh), most recent full calendar year.
 * @reference Our World in Data — "Carbon intensity of electricity generation"
 *   (ourworldindata.org/grapher/carbon-intensity-electricity), sourced from Ember's Yearly
 *   Electricity Data; 2025 figures, accessed 2026-09-02. Cross-checked against Umweltbundesamt
 *   (German Federal Environment Agency) national statistics for Germany (2025: ~328 gCO2/kWh,
 *   within 1% of the Ember-sourced 330 used here).
 * @remarks Replaces the previous "IEA 2023 Emission Factors" table, whose figures could not be
 *   reproduced against any accessible source (IEA's own Emissions Factors data product requires a
 *   paid license). Update annually against the same Our World in Data series when a new calendar
 *   year of data lands (structural drift, not a one-off fix).
 */
const GRID_EMISSION_FACTORS: Record<Exclude<GridRegion, 'custom'>, number> = {
  US_average: 384,
  EU_average: 210,
  China: 525,
  India: 670,
  Japan: 477,
  Korea: 417,
  UK: 217,
  Germany: 330,
  France: 41,
  Brazil: 110,
  Australia: 525,
  Canada: 191,
};

/**
 * The location-based grid emission factor (gCO2/kWh) `scope2Emissions()` uses for a region — so a tool
 * that offers grid presets reads the same table instead of keeping its own.
 *
 * @throws {RangeError} the region is not in the table (`'custom'` has no factor)
 */
export function getGridEmissionFactor(region: Exclude<GridRegion, 'custom'>): number {
  if (!Object.hasOwn(GRID_EMISSION_FACTORS, region)) {
    throw inputRangeError(`unknown grid region: ${String(region)}`, {
      code: 'unknown_option', parameter: 'region', got: String(region),
    });
  }
  return GRID_EMISSION_FACTORS[region];
}

/** Every region the grid table knows, in table order. */
export function getGridRegions(): Exclude<GridRegion, 'custom'>[] {
  return Object.keys(GRID_EMISSION_FACTORS) as Exclude<GridRegion, 'custom'>[];
}

/**
 * Calculate Scope 2 (indirect) CO2 emissions from purchased electricity — location-based always,
 * market-based additionally when contractual/residual-mix inputs are supplied.
 *
 * @formula location-based: CO2(kg) = kWh × gridFactor / 1000
 * @formula market-based: CO2(kg) = (contractedKwh × supplierFactor + (kWh − contractedKwh) × residualMixFactor) / 1000
 * @reference GHG Protocol Scope 2, Our World in Data / Ember Yearly Electricity Data 2025 (location-based grid factors, see `GRID_EMISSION_FACTORS` above);
 *   GHG Protocol Scope 2 Guidance (2015) Ch.4-6 (market-based dual reporting — this library does
 *   not embed residual-mix emission factors, since they are jurisdiction- and year-specific
 *   published figures; callers supply `residualMixFactor` from their own residual-mix disclosure
 *   source, e.g. AIB (Europe) or an equivalent national tracking-system publication)
 * @throws {RangeError} electricityKwh is negative, or a given customFactor, supplierFactor or
 *   residualMixFactor is negative
 * @throws {RangeError} customFactor is required when region is "custom"
 * @throws {RangeError} contractedKwh cannot be negative
 * @throws {RangeError} supplierFactor is required when contractedKwh > 0
 * @throws {RangeError} contractedKwh cannot exceed electricityKwh
 * @throws {RangeError} residualMixFactor is required when contractedKwh < electricityKwh and
 *   market-based reporting was requested (any of contractedKwh/supplierFactor/residualMixFactor
 *   supplied)
 * @param input - Electricity consumption, grid region, and optional market-based inputs
 * @returns Location-based CO2 emissions always; market-based additionally when requested
 */
export function scope2Emissions(input: Scope2EmissionsInput): Scope2EmissionsResult {
  requireFinite('scope2Emissions', input);
  const { electricityKwh, region, customFactor, contractedKwh, supplierFactor, residualMixFactor } = input;

  // A negative consumption or emission factor would report a negative emission; offsets and
  // removals are outside this model.
  if (!(electricityKwh >= 0)) {
    throw inputRangeError('electricityKwh must not be negative', {
      code: 'parameter_out_of_range', parameter: 'electricityKwh', min: 0, got: electricityKwh,
    });
  }
  if (customFactor != null && !(customFactor >= 0)) {
    throw inputRangeError('customFactor must not be negative', {
      code: 'parameter_out_of_range', parameter: 'customFactor', min: 0, got: customFactor,
    });
  }
  if (supplierFactor != null && !(supplierFactor >= 0)) {
    throw inputRangeError('supplierFactor must not be negative', {
      code: 'parameter_out_of_range', parameter: 'supplierFactor', min: 0, got: supplierFactor,
    });
  }
  if (residualMixFactor != null && !(residualMixFactor >= 0)) {
    throw inputRangeError('residualMixFactor must not be negative', {
      code: 'parameter_out_of_range', parameter: 'residualMixFactor', min: 0, got: residualMixFactor,
    });
  }

  let gridFactor: number;
  if (region === 'custom') {
    if (customFactor == null) {
      throw inputRangeError('customFactor is required when region is "custom"', { code: 'missing_option', parameter: 'customFactor' });
    }
    gridFactor = customFactor;
  } else {
    gridFactor = GRID_EMISSION_FACTORS[region];
  }

  const co2Kg = roundTo(electricityKwh * gridFactor / 1000, 2);
  const co2Tonnes = roundTo(co2Kg / 1000, 4);

  const marketBasedRequested = contractedKwh != null || supplierFactor != null || residualMixFactor != null;
  let marketBasedCo2Kg: number | undefined;
  let marketBasedCo2Tonnes: number | undefined;

  if (marketBasedRequested) {
    const effectiveContractedKwh = contractedKwh ?? 0;
    if (effectiveContractedKwh < 0) {
      throw inputRangeError('contractedKwh cannot be negative', {
        code: 'parameter_out_of_range', parameter: 'contractedKwh', min: 0, got: effectiveContractedKwh,
      });
    }
    if (effectiveContractedKwh > 0 && supplierFactor == null) {
      throw inputRangeError('supplierFactor is required when contractedKwh > 0', { code: 'missing_option', parameter: 'supplierFactor' });
    }
    if (effectiveContractedKwh > electricityKwh) {
      throw inputRangeError('contractedKwh cannot exceed electricityKwh', {
        code: 'parameter_out_of_range', parameter: 'contractedKwh', max: electricityKwh, bound_by: ['electricityKwh'], got: effectiveContractedKwh,
      });
    }
    const remainderKwh = electricityKwh - effectiveContractedKwh;
    if (remainderKwh > 0 && residualMixFactor == null) {
      throw inputRangeError('residualMixFactor is required when contractedKwh < electricityKwh', { code: 'missing_option', parameter: 'residualMixFactor' });
    }

    const contractedCo2G = effectiveContractedKwh * (supplierFactor ?? 0);
    const residualCo2G = remainderKwh * (residualMixFactor ?? 0);
    marketBasedCo2Kg = roundTo((contractedCo2G + residualCo2G) / 1000, 2);
    marketBasedCo2Tonnes = roundTo(marketBasedCo2Kg / 1000, 4);
  }

  return {
    co2Kg,
    co2Tonnes,
    gridFactor,
    region,
    locationBasedCo2Kg: co2Kg,
    locationBasedCo2Tonnes: co2Tonnes,
    ...(marketBasedRequested ? { marketBasedCo2Kg, marketBasedCo2Tonnes } : {}),
  };
}
