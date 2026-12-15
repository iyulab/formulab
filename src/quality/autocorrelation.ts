import type { AutocorrelationInput, AutocorrelationResult } from './types.js';
import { requireFinite, roundTo } from '../utils.js';
import { inputRangeError } from '../errors.js';

/** The two-sided 95 % point of the standard normal distribution, as the autocorrelation-plot convention rounds it. */
const Z_95 = 1.96;

/**
 * Sample autocorrelation of readings taken in order — whether a reading tells you anything about the next one.
 * Control-chart limits assume independent readings; a lag-1 autocorrelation beyond the white-noise bound says they are not.
 *
 * @formula
 *   - Mean: x̄ = (1/n) Σ xₜ
 *   - Autocovariance: cₖ = (1/n) Σₜ₌₁…ₙ₋ₖ (xₜ − x̄)(xₜ₊ₖ − x̄)   (divisor n at every lag — the estimator that keeps the
 *     autocorrelation matrix positive semi-definite)
 *   - Autocorrelation: rₖ = cₖ / c₀   (r₀ = 1)
 *   - White-noise bound: ±1.96 / √n — for independent readings each rₖ (k ≥ 1) is approximately normal with mean 0 and
 *     standard deviation 1/√n, so about 5 % of lags fall outside by chance
 *
 * @reference NIST/SEMATECH e-Handbook of Statistical Methods, 1.3.3.1 Autocorrelation Plot (rₖ = cₖ/c₀ and the
 *   ±z/√N confidence band about zero).
 * @reference Box, Jenkins & Reinsel, Time Series Analysis: Forecasting and Control, the sample autocorrelation function
 *   (rₖ = cₖ/c₀ with cₖ summed over n − k products and divided by n).
 *
 * @units readings share one unit and cancel; every autocorrelation is dimensionless in [−1, 1]
 *
 * @remarks
 *   - **Order matters.** Shuffling the readings changes the result; pass them in the order they were taken.
 *   - The 1.96/√n bound is a large-sample approximation: with few readings (n < ~20) treat a lag just beyond it as a
 *     hint, not a finding. It is a per-lag bound — with `maxLag` lags tested, a few exceedances are expected by chance.
 *   - A drifting or trending series gives a large positive r₁; readings that alternate about the mean give a negative r₁.
 *
 * @validation
 *   - [2, 4, 6, 8, 10]: r₁ = 16/40 = 0.4, r₂ = −4/40 = −0.1 (hand-computed from the definition above)
 *   - alternating readings about a constant mean: r₁ close to −1
 *
 * @param input - Readings in time order and the highest lag to compute (default 1)
 * @returns r₀ … r_maxLag, the white-noise bound, and the lags whose |rₖ| exceeds it
 * @throws {RangeError} a reading is not finite, maxLag is not an integer ≥ 1, there are fewer than maxLag + 2 readings,
 *   or all readings are identical (`degenerate_data` — a constant series has no variance to correlate)
 */
export function autocorrelation(input: AutocorrelationInput): AutocorrelationResult {
  requireFinite('autocorrelation', input);
  const { values, maxLag = 1 } = input;

  if (!Number.isInteger(maxLag) || maxLag < 1) {
    throw inputRangeError('maxLag must be an integer of at least 1', {
      code: 'parameter_out_of_range', parameter: 'maxLag', min: 1, got: maxLag,
    });
  }
  const n = values.length;
  if (n < maxLag + 2) {
    throw inputRangeError(`At least ${maxLag + 2} readings are required for maxLag ${maxLag}`, {
      code: 'insufficient_data', parameter: 'values', min: maxLag + 2, bound_by: ['maxLag'], got: n,
    });
  }
  if (values.every((v) => v === values[0])) {
    throw inputRangeError('readings must not all be identical', { code: 'degenerate_data', parameter: 'values' });
  }

  const mean = values.reduce((sum, v) => sum + v, 0) / n;
  const deviations = values.map((v) => v - mean);
  const c0 = deviations.reduce((sum, d) => sum + d * d, 0);

  const acf = [1];
  for (let k = 1; k <= maxLag; k++) {
    let ck = 0;
    for (let t = 0; t + k < n; t++) ck += deviations[t] * deviations[t + k];
    acf.push(roundTo(ck / c0, 6));
  }

  const whiteNoiseBound = Z_95 / Math.sqrt(n);
  const significantLags: number[] = [];
  for (let k = 1; k <= maxLag; k++) {
    if (Math.abs(acf[k]) > whiteNoiseBound) significantLags.push(k);
  }

  return { acf, whiteNoiseBound: roundTo(whiteNoiseBound, 6), significantLags, n };
}
