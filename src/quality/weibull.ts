import { roundTo, requireFinite, roundToScale } from '../utils.js';
import type { WeibullInput, WeibullMethod, WeibullResult } from './types.js';
import { inputRangeError } from '../errors.js';

/** Lightest and heaviest shape the likelihood solver searches; a root outside means the data have no usable maximum. */
const BETA_MIN = 0.01;
const BETA_MAX = 500;

/**
 * Weibull Reliability Analysis — rank regression or maximum likelihood, with or without suspensions
 *
 * Three estimators fit the same two-parameter model R(t) = exp(−(t/η)^β):
 *   - `rry` (default) — median-rank regression of Y on X, the original behaviour of this function
 *   - `rrx` — median-rank regression of X on Y, the form usually preferred for small samples of failures only
 *   - `mle` — maximum likelihood, the estimator that uses units still running (suspensions) at full weight
 *
 * Without `suspensions` the default stays `rry`; with them it becomes `mle`. The rank methods order failures
 * and suspensions together and use Johnson's adjusted ranks, which equal 1, 2, 3, … when nothing is suspended.
 *
 * @formula
 *   - F(i) = (i_adj − 0.3) / (N + 0.4)  (Benard's approximation, N = failures + suspensions)
 *   - Y = ln(ln(1/(1−F))), X = ln(t); rry: Y = a + b·X, β = b, η = exp(−a/b); rrx: X = a + b·Y, β = 1/b, η = exp(a)
 *   - mle: solve Σtᵢ^β·ln tᵢ / Σtᵢ^β − 1/β − (1/r)·Σ ln tⱼ = 0 over all N units (i) and the r failures (j),
 *     then η = (Σtᵢ^β / r)^(1/β)
 *   - MTTF = η × Γ(1 + 1/β)
 *   - R(t) = exp(−(t/η)^β)
 *   - B10 = η × (−ln(0.9))^(1/β)
 *
 * @reference Abernethy, R.B. "The New Weibull Handbook", 5th Ed.
 * @reference IEC 61649:2008 — Weibull Analysis
 * @reference Lawless, J.F. (1982) "Statistical Models and Methods for Lifetime Data" — the 23-bearing example, MLE β = 2.102, η = 81.88
 * @throws RangeError if fewer than 2 failure times are given, any failure or suspension time is not greater than 0, the failure times are all identical,
 *   `method` is not one of rry, rrx, mle, the likelihood has no maximum for the data (mle), or missionTime is negative
 */
export function weibull(input: WeibullInput): WeibullResult {
  requireFinite('weibull', input);
  const { failureTimes, missionTime } = input;
  const suspensions = input.suspensions ?? [];
  const method: WeibullMethod = input.method ?? (suspensions.length > 0 ? 'mle' : 'rry');

  // Rank regression fits a line through (ln t, ln ln(1/(1−F))): it needs at least two
  // distinct positive times, or the log is undefined and the slope divides by zero.
  if (failureTimes.length < 2) {
    throw inputRangeError('At least 2 failure times are required', {
      code: 'insufficient_data', parameter: 'failureTimes', min: 2, got: failureTimes.length,
    });
  }
  const nonPositive = failureTimes.findIndex((t) => !(t > 0));
  if (nonPositive !== -1) {
    throw inputRangeError('All failure times must be greater than 0', {
      code: 'parameter_out_of_range', parameter: `failureTimes[${nonPositive}]`, exclusive_min: 0,
      got: failureTimes[nonPositive],
    });
  }
  const suspendedNonPositive = suspensions.findIndex((t) => !(t > 0));
  if (suspendedNonPositive !== -1) {
    throw inputRangeError('All suspension times must be greater than 0', {
      code: 'parameter_out_of_range', parameter: `suspensions[${suspendedNonPositive}]`, exclusive_min: 0,
      got: suspensions[suspendedNonPositive],
    });
  }
  if (failureTimes.every((t) => t === failureTimes[0])) {
    throw inputRangeError('failure times must not all be identical', { code: 'degenerate_data', parameter: 'failureTimes' });
  }
  if (method !== 'rry' && method !== 'rrx' && method !== 'mle') {
    throw inputRangeError(`Unknown method: ${String(method)}`, {
      code: 'unknown_option', parameter: 'method', got: String(method),
    });
  }
  // R(t) raises t/η to a fractional power.
  if (missionTime != null && !(missionTime >= 0)) {
    throw inputRangeError('missionTime must not be negative', {
      code: 'parameter_out_of_range', parameter: 'missionTime', min: 0, got: missionTime,
    });
  }

  // Plot positions: failures in time order with Johnson's adjusted ranks (suspensions shift the ranks of later failures).
  const points = plotPoints(failureTimes, suspensions);
  const xVals = points.map((p) => Math.log(p.time)); // ln(t)
  const yVals = points.map((p) => Math.log(Math.log(1 / (1 - p.f)))); // ln(ln(1/(1-F)))
  const n = points.length;

  let beta: number;
  let eta: number;
  let r2: number;

  if (method === 'rry') {
    // Linear regression: Y = a + b*X
    const sumX = xVals.reduce((s, v) => s + v, 0);
    const sumY = yVals.reduce((s, v) => s + v, 0);
    const sumXY = xVals.reduce((s, v, i) => s + v * yVals[i], 0);
    const sumX2 = xVals.reduce((s, v) => s + v * v, 0);
    const sumY2 = yVals.reduce((s, v) => s + v * v, 0);

    beta = (n * sumXY - sumX * sumY) / (n * sumX2 - sumX * sumX);
    const intercept = (sumY - beta * sumX) / n;
    eta = Math.exp(-intercept / beta);

    // R² (coefficient of determination)
    const yMean = sumY / n;
    const ssTot = sumY2 - n * yMean * yMean;
    const ssRes = yVals.reduce((s, y, i) => {
      const yPred = intercept + beta * xVals[i];
      return s + (y - yPred) ** 2;
    }, 0);
    r2 = ssTot > 0 ? 1 - ssRes / ssTot : 0;
  } else if (method === 'rrx') {
    // Linear regression of X on Y: X = a + b*Y, so Y = (X − a)/b: β = 1/b and ln η = a.
    const sumX = xVals.reduce((s, v) => s + v, 0);
    const sumY = yVals.reduce((s, v) => s + v, 0);
    const sumXY = xVals.reduce((s, v, i) => s + v * yVals[i], 0);
    const sumX2 = xVals.reduce((s, v) => s + v * v, 0);
    const sumY2 = yVals.reduce((s, v) => s + v * v, 0);

    const slope = (n * sumXY - sumX * sumY) / (n * sumY2 - sumY * sumY);
    const intercept = (sumX - slope * sumY) / n;
    beta = 1 / slope;
    eta = Math.exp(intercept);

    const xMean = sumX / n;
    const ssTot = sumX2 - n * xMean * xMean;
    const ssRes = xVals.reduce((s, x, i) => s + (x - (intercept + slope * yVals[i])) ** 2, 0);
    r2 = ssTot > 0 ? 1 - ssRes / ssTot : 0;
  } else {
    ({ beta, eta } = maximumLikelihood(failureTimes, suspensions));
    // How well the fitted line follows the probability plot. The maximum-likelihood line does not minimise
    // the plot residuals, so this can sit below the rank-regression value; it is floored at 0.
    const yMean = yVals.reduce((s, v) => s + v, 0) / n;
    const ssTot = yVals.reduce((s, y) => s + (y - yMean) ** 2, 0);
    const lnEta = Math.log(eta);
    const ssRes = yVals.reduce((s, y, i) => s + (y - beta * (xVals[i] - lnEta)) ** 2, 0);
    r2 = ssTot > 0 ? Math.max(0, 1 - ssRes / ssTot) : 0;
  }

  // MTTF = η × Γ(1 + 1/β)
  const mttf = eta * gamma(1 + 1 / beta);

  // B10 life: 10% failure life
  const b10Life = eta * Math.pow(-Math.log(0.9), 1 / beta);

  // B50 life: Median life
  const b50Life = eta * Math.pow(-Math.log(0.5), 1 / beta);

  // Reliability at mission time
  const reliability = missionTime != null
    ? Math.exp(-Math.pow(missionTime / eta, beta))
    : null;

  // Failure mode classification
  let failureMode: WeibullResult['failureMode'];
  if (beta < 0.95) {
    failureMode = 'infant';
  } else if (beta <= 1.05) {
    failureMode = 'random';
  } else {
    failureMode = 'wearout';
  }

  return {
    beta: roundTo(beta, 4),
    eta: roundToScale(eta, eta, 2),
    mttf: roundToScale(mttf, mttf, 2),
    r2: roundTo(r2, 4),
    reliability: reliability != null ? roundTo(reliability, 4) : null,
    b10Life: roundToScale(b10Life, b10Life, 2),
    b50Life: roundToScale(b50Life, b50Life, 2),
    failureMode,
    method,
    failureCount: failureTimes.length,
    suspensionCount: suspensions.length,
  };
}

/**
 * The failures in time order with the plot position of each: Johnson's adjusted rank
 * (previous rank + (N + 1 − previous rank) / (1 + units left from here on)), then Benard's median rank.
 * A failure and a suspension at the same time count the failure first. With no suspensions the adjusted
 * ranks are exactly 1, 2, 3, ….
 */
function plotPoints(failureTimes: number[], suspensions: number[]): Array<{ time: number; f: number }> {
  const units = [
    ...failureTimes.map((time) => ({ time, failed: true })),
    ...suspensions.map((time) => ({ time, failed: false })),
  ].sort((a, b) => a.time - b.time || Number(b.failed) - Number(a.failed));
  const total = units.length;
  const points: Array<{ time: number; f: number }> = [];
  let adjusted = 0;
  units.forEach((unit, index) => {
    if (!unit.failed) return;
    const left = total - index; // this unit and every later one
    adjusted += (total + 1 - adjusted) / (1 + left);
    points.push({ time: unit.time, f: (adjusted - 0.3) / (total + 0.4) });
  });
  return points;
}

/**
 * Two-parameter Weibull maximum likelihood with right-censored units. The shape equation is increasing in β, so a
 * bisection on [BETA_MIN, BETA_MAX] finds its single root; the sums are scaled by the longest time so large times
 * cannot overflow.
 */
function maximumLikelihood(failureTimes: number[], suspensions: number[]): { beta: number; eta: number } {
  const all = [...failureTimes, ...suspensions];
  const scale = Math.max(...all);
  const logs = all.map((t) => Math.log(t));
  const ratios = all.map((t) => t / scale);
  const meanFailureLog = failureTimes.reduce((s, t) => s + Math.log(t), 0) / failureTimes.length;

  const equation = (beta: number): number => {
    let weight = 0;
    let weightedLog = 0;
    for (let i = 0; i < all.length; i++) {
      const w = Math.pow(ratios[i], beta);
      weight += w;
      weightedLog += w * logs[i];
    }
    return weightedLog / weight - 1 / beta - meanFailureLog;
  };

  let lo = BETA_MIN;
  let hi = BETA_MAX;
  if (!(equation(lo) < 0) || !(equation(hi) > 0)) {
    throw inputRangeError('The likelihood has no maximum for these data', { code: 'degenerate_data', parameter: 'failureTimes' });
  }
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (equation(mid) > 0) hi = mid;
    else lo = mid;
  }
  const beta = (lo + hi) / 2;
  const sumScaled = ratios.reduce((s, r) => s + Math.pow(r, beta), 0);
  const eta = scale * Math.pow(sumScaled / failureTimes.length, 1 / beta);
  return { beta, eta };
}

/**
 * Gamma function approximation using Lanczos method
 */
function gamma(z: number): number {
  if (z < 0.5) {
    return Math.PI / (Math.sin(Math.PI * z) * gamma(1 - z));
  }
  z -= 1;
  const g = 7;
  const c = [
    0.99999999999980993,
    676.5203681218851,
    -1259.1392167224028,
    771.32342877765313,
    -176.61502916214059,
    12.507343278686905,
    -0.13857109526572012,
    9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];
  let x = c[0];
  for (let i = 1; i < g + 2; i++) {
    x += c[i] / (z + i);
  }
  const t = z + g + 0.5;
  return Math.sqrt(2 * Math.PI) * Math.pow(t, z + 0.5) * Math.exp(-t) * x;
}
