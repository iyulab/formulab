import { roundTo, requireFinite } from '../utils.js';
import type { CalorieInput, CalorieResult, ActivityLevel } from './types.js';
import { inputRangeError } from '../errors.js';

const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  veryActive: 1.9,
};

/**
 * Calculate daily calorie needs using Mifflin-St Jeor equation
 *
 * BMR (male) = 10 × weight(kg) + 6.25 × height(cm) - 5 × age + 5
 * BMR (female) = 10 × weight(kg) + 6.25 × height(cm) - 5 × age - 161
 * TDEE = BMR × activity multiplier
 *
 * @reference Mifflin MD, St Jeor ST, Hill LA, Scott BJ, Daugherty SA, Koh YO. "A new predictive equation for
 *   resting energy expenditure in healthy individuals." Am J Clin Nutr 1990;51(2):241-247.
 *   doi:10.1093/ajcn/51.2.241 — the two BMR equations.
 *
 * @remarks
 *   The equations were fitted to 498 healthy adults aged 19-78 (normal weight and obese); a younger or older age is
 *   an extrapolation and is not refused. The activity multipliers and the ±500 kcal goals are common conventions,
 *   not part of that paper.
 *
 * @param input - Calorie input parameters
 * @returns Calorie result with BMR, TDEE, and calorie goals
 * @throws RangeError if weightKg, heightCm, or age is not greater than 0
 */
export function calorie(input: CalorieInput): CalorieResult {
  requireFinite('calorie', input);
  const { gender, age, weightKg, heightCm, activityLevel } = input;

  if (!(weightKg > 0)) {
    throw inputRangeError('weightKg must be greater than 0', {
      code: 'parameter_out_of_range', parameter: 'weightKg', exclusive_min: 0, got: weightKg,
    });
  }
  if (!(heightCm > 0)) {
    throw inputRangeError('heightCm must be greater than 0', {
      code: 'parameter_out_of_range', parameter: 'heightCm', exclusive_min: 0, got: heightCm,
    });
  }
  if (!(age > 0)) {
    throw inputRangeError('age must be greater than 0', {
      code: 'parameter_out_of_range', parameter: 'age', exclusive_min: 0, got: age,
    });
  }

  // Mifflin-St Jeor equation
  let bmr: number;
  if (gender === 'male') {
    bmr = 10 * weightKg + 6.25 * heightCm - 5 * age + 5;
  } else {
    bmr = 10 * weightKg + 6.25 * heightCm - 5 * age - 161;
  }

  const multiplier = ACTIVITY_MULTIPLIERS[activityLevel];
  const tdee = bmr * multiplier;

  return {
    bmr: roundTo(bmr, 0),
    tdee: roundTo(tdee, 0),
    weightLoss: roundTo(tdee - 500, 0),
    weightMaintain: roundTo(tdee, 0),
    weightGain: roundTo(tdee + 500, 0),
  };
}
