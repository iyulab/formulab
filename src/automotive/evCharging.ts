import { roundTo, requireFinite } from '../utils.js';
import type { ChargingInput, ChargingResult } from './types.js';
import { inputRangeError } from '../errors.js';

/**
 * Calculate EV charging time and energy requirements
 *
 * Formula:
 * - Energy Needed (kWh) = Battery Capacity x (SOC End - SOC Start) / 100
 * - Energy From Grid (kWh) = Energy Needed / Efficiency
 * - Charging Time (h) = Energy From Grid / Charger Power
 *
 * @deprecated Use {@link chargingLoss} instead — it computes the same energy and charging-time
 *   values from a single combined efficiency, and additionally provides a charger/battery loss
 *   breakdown with standard citations, charger-type default efficiencies, and ambient-temperature
 *   derating. `evCharging` is unchanged and will keep working; no removal is planned.
 * @param input - Charging parameters
 * @returns Charging result with energy and time
 * @throws RangeError if socEndPercent is not greater than socStartPercent,
 *   or if batteryCapacityKwh, chargerPowerKw or efficiency is not greater than 0
 */
export function evCharging(input: ChargingInput): ChargingResult {
  requireFinite('evCharging', input);
  const { batteryCapacityKwh, chargerPowerKw, socStartPercent, socEndPercent, efficiency } = input;

  // A negative capacity returns a negative energy and charging time.
  if (!(batteryCapacityKwh > 0)) {
    throw inputRangeError('batteryCapacityKwh must be greater than 0', {
      code: 'parameter_out_of_range', parameter: 'batteryCapacityKwh', exclusive_min: 0, got: batteryCapacityKwh,
    });
  }
  if (socEndPercent <= socStartPercent) {
    throw inputRangeError('socEndPercent must be greater than socStartPercent', {
      code: 'parameter_out_of_range', parameter: 'socEndPercent', exclusive_min: socStartPercent, bound_by: ['socStartPercent'], got: socEndPercent,
    });
  }
  if (chargerPowerKw <= 0) {
    throw inputRangeError('chargerPowerKw must be greater than 0', {
      code: 'parameter_out_of_range', parameter: 'chargerPowerKw', exclusive_min: 0, got: chargerPowerKw,
    });
  }

  if (!(efficiency > 0)) {
    throw inputRangeError('efficiency must be greater than 0', {
      code: 'parameter_out_of_range', parameter: 'efficiency', exclusive_min: 0, got: efficiency,
    });
  }

  const socDiff = (socEndPercent - socStartPercent) / 100;
  const energyNeeded = batteryCapacityKwh * socDiff;
  const energyFromGrid = energyNeeded / efficiency;
  const chargingTimeHours = energyFromGrid / chargerPowerKw;
  const chargingTimeMinutes = chargingTimeHours * 60;

  return {
    energyNeeded: roundTo(energyNeeded, 2),
    energyFromGrid: roundTo(energyFromGrid, 2),
    chargingTimeHours: roundTo(chargingTimeHours, 2),
    chargingTimeMinutes: roundTo(chargingTimeMinutes, 2),
  };
}
