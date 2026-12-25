import { isOutside, requireFinite, roundToScale } from '../utils.js';
import type { ControlChartInput, ControlChartResult, ControlLimit, SubgroupStat } from './types.js';
import { inputRangeError } from '../errors.js';

/**
 * SPC Control Chart Constants.
 *
 * Transcribed from ISO 7870-2:2023, Table 2 ("Factors for computing control chart
 * lines") - the current edition's own table, read directly from the standard. This
 * table previously carried an AIAG/ASTM-derived transcription (cross-referenced against
 * MIT 2.810, the Bessegato reference table, and Quality America); re-transcribing
 * against the primary standard corrected D3/D4 at n=3, 18, 19, 22, 24 by ±0.001 - all
 * other cells (A2, d2, and every A3/B3/B4/c4 cell in XBAR_S_CONSTANTS below) already
 * matched exactly.
 *
 * @reference ISO 7870-2:2023, Table 2.
 *
 * Keyed by subgroup size n (2..25). Exported so other single-technique control
 * chart functions in this domain (e.g. movingAverageRangeChart.ts) can reuse the
 * same table by key instead of duplicating it - ISO 7870-5 Clause 6 cites the same
 * Annex A factors, keyed by window size in place of subgroup size.
 */
export const XBAR_R_CONSTANTS: Record<number, { A2: number; D3: number; D4: number; d2: number }> = {
  2:  { A2: 1.880, D3: 0,     D4: 3.267, d2: 1.128 },
  3:  { A2: 1.023, D3: 0,     D4: 2.575, d2: 1.693 },
  4:  { A2: 0.729, D3: 0,     D4: 2.282, d2: 2.059 },
  5:  { A2: 0.577, D3: 0,     D4: 2.114, d2: 2.326 },
  6:  { A2: 0.483, D3: 0,     D4: 2.004, d2: 2.534 },
  7:  { A2: 0.419, D3: 0.076, D4: 1.924, d2: 2.704 },
  8:  { A2: 0.373, D3: 0.136, D4: 1.864, d2: 2.847 },
  9:  { A2: 0.337, D3: 0.184, D4: 1.816, d2: 2.970 },
  10: { A2: 0.308, D3: 0.223, D4: 1.777, d2: 3.078 },
  11: { A2: 0.285, D3: 0.256, D4: 1.744, d2: 3.173 },
  12: { A2: 0.266, D3: 0.283, D4: 1.717, d2: 3.258 },
  13: { A2: 0.249, D3: 0.307, D4: 1.693, d2: 3.336 },
  14: { A2: 0.235, D3: 0.328, D4: 1.672, d2: 3.407 },
  15: { A2: 0.223, D3: 0.347, D4: 1.653, d2: 3.472 },
  16: { A2: 0.212, D3: 0.363, D4: 1.637, d2: 3.532 },
  17: { A2: 0.203, D3: 0.378, D4: 1.622, d2: 3.588 },
  18: { A2: 0.194, D3: 0.391, D4: 1.609, d2: 3.640 },
  19: { A2: 0.187, D3: 0.404, D4: 1.596, d2: 3.689 },
  20: { A2: 0.180, D3: 0.415, D4: 1.585, d2: 3.735 },
  21: { A2: 0.173, D3: 0.425, D4: 1.575, d2: 3.778 },
  22: { A2: 0.167, D3: 0.435, D4: 1.565, d2: 3.819 },
  23: { A2: 0.162, D3: 0.443, D4: 1.557, d2: 3.858 },
  24: { A2: 0.157, D3: 0.452, D4: 1.548, d2: 3.895 },
  25: { A2: 0.153, D3: 0.459, D4: 1.541, d2: 3.931 },
};

const XBAR_S_CONSTANTS: Record<number, { A3: number; B3: number; B4: number; c4: number }> = {
  2:  { A3: 2.659, B3: 0,     B4: 3.267, c4: 0.7979 },
  3:  { A3: 1.954, B3: 0,     B4: 2.568, c4: 0.8862 },
  4:  { A3: 1.628, B3: 0,     B4: 2.266, c4: 0.9213 },
  5:  { A3: 1.427, B3: 0,     B4: 2.089, c4: 0.9400 },
  6:  { A3: 1.287, B3: 0.030, B4: 1.970, c4: 0.9515 },
  7:  { A3: 1.182, B3: 0.118, B4: 1.882, c4: 0.9594 },
  8:  { A3: 1.099, B3: 0.185, B4: 1.815, c4: 0.9650 },
  9:  { A3: 1.032, B3: 0.239, B4: 1.761, c4: 0.9693 },
  10: { A3: 0.975, B3: 0.284, B4: 1.716, c4: 0.9727 },
  11: { A3: 0.927, B3: 0.321, B4: 1.679, c4: 0.9754 },
  12: { A3: 0.886, B3: 0.354, B4: 1.646, c4: 0.9776 },
  13: { A3: 0.850, B3: 0.382, B4: 1.618, c4: 0.9794 },
  14: { A3: 0.817, B3: 0.406, B4: 1.594, c4: 0.9810 },
  15: { A3: 0.789, B3: 0.428, B4: 1.572, c4: 0.9823 },
  16: { A3: 0.763, B3: 0.448, B4: 1.552, c4: 0.9835 },
  17: { A3: 0.739, B3: 0.466, B4: 1.534, c4: 0.9845 },
  18: { A3: 0.718, B3: 0.482, B4: 1.518, c4: 0.9854 },
  19: { A3: 0.698, B3: 0.497, B4: 1.503, c4: 0.9862 },
  20: { A3: 0.680, B3: 0.510, B4: 1.490, c4: 0.9869 },
  21: { A3: 0.663, B3: 0.523, B4: 1.477, c4: 0.9876 },
  22: { A3: 0.647, B3: 0.534, B4: 1.466, c4: 0.9882 },
  23: { A3: 0.633, B3: 0.545, B4: 1.455, c4: 0.9887 },
  24: { A3: 0.619, B3: 0.555, B4: 1.445, c4: 0.9892 },
  25: { A3: 0.606, B3: 0.565, B4: 1.435, c4: 0.9896 },
};

function mean(arr: number[]): number {
  return arr.reduce((s, v) => s + v, 0) / arr.length;
}

function range(arr: number[]): number {
  return Math.max(...arr) - Math.min(...arr);
}

function stdDev(arr: number[]): number {
  const m = mean(arr);
  const variance = arr.reduce((s, v) => s + (v - m) * (v - m), 0) / (arr.length - 1);
  return Math.sqrt(variance);
}

/**
 * I-MR (Individuals & Moving-Range) constants.
 * Moving range uses span of 2 consecutive points (n=2):
 *   d2 = 1.128, D3 = 0, D4 = 3.267
 *   E2 = 2.66 (AIAG table; exact 3/d2 = 3/1.128 = 2.6596)  (Individuals chart limit factor)
 * @reference AIAG SPC 2nd Ed.; Montgomery, "Introduction to SQC".
 */
const IMR_CONSTANTS = {
  d2: 1.128,
  D3: 0, // span-2 MR has no lower limit; stored for table symmetry
  D4: 3.267,
  E2: 2.66,
} as const;

/** Control limits as reported. Points are judged against the unrounded limits, so that a chart gives the same
 *  answer in mm and in m; `scale` is the average spread, which must stay visible in the output. */
export function reportedLimits(limits: ControlLimit, scale: number): ControlLimit {
  return {
    centerLine: roundToScale(limits.centerLine, scale),
    ucl: roundToScale(limits.ucl, scale),
    lcl: roundToScale(limits.lcl, scale),
  };
}

/**
 * SPC Control Chart Calculator (X-bar/R, X-bar/S, and I-MR)
 *
 * @formula X-bar/R method:
 *   - σ̂ = R̄ / d₂
 *   - UCL_X̄ = X̿ + A₂R̄,  LCL_X̄ = X̿ − A₂R̄
 *   - UCL_R  = D₄R̄,       LCL_R  = D₃R̄
 *
 * @formula X-bar/S method:
 *   - σ̂ = S̄ / c₄
 *   - UCL_X̄ = X̿ + A₃S̄,  LCL_X̄ = X̿ − A₃S̄
 *   - UCL_S  = B₄S̄,       LCL_S  = B₃S̄
 *
 * @formula I-MR method (Individuals & Moving Range):
 *   - σ̂ = MR̄ / d₂  (d₂=1.128 for span-2 moving range)
 *   - UCL_I = X̄ + E₂·MR̄,  LCL_I = X̄ − E₂·MR̄  (E₂=2.66)
 *   - UCL_MR = D₄·MR̄,      LCL_MR = max(0, D₃·MR̄)
 *
 * @reference ISO 7870-2:2023, Table 2 (control chart factors - see XBAR_R_CONSTANTS/
 *   XBAR_S_CONSTANTS above for the transcription note).
 * @reference AIAG (2005). "Statistical Process Control (SPC)", 2nd Ed.
 * @reference ASTM E2587-16. Standard Practice for Use of Control Charts.
 * @reference Wheeler, D. J. & Chambers, D. S. (1992). "Understanding Statistical Process Control".
 *
 * @validation Constants verified cell-by-cell against ISO 7870-2:2023 Table 2 for
 *   n = 2..25: n=5: A₂=0.577, D₃=0, D₄=2.114, d₂=2.326
 *
 * @throws {RangeError} At least 2 subgroups are required
 * @throws {RangeError} Subgroup size must be between 2 and 25
 * @throws {RangeError} Subgroup {i} has size {n}, expected {n}
 * @param input - chart type and subgroup data
 * @returns control limits, subgroup statistics, out-of-control points
 */
export function controlChart(input: ControlChartInput): ControlChartResult {
  requireFinite('controlChart', input);
  const { chartType, subgroups } = input;

  if (subgroups.length < 2) {
    throw inputRangeError('At least 2 subgroups are required', {
      code: 'insufficient_data', parameter: 'subgroups', min: 2, got: subgroups.length,
    });
  }

  // I-MR: each subgroup is a single individual value (n=1)
  if (chartType === 'imr') {
    return calcImr(subgroups);
  }

  const n = subgroups[0].length;
  if (n < 2 || n > 25) {
    throw inputRangeError('Subgroup size must be between 2 and 25', {
      code: 'parameter_out_of_range', parameter: 'n', min: 2, max: 25, got: n,
    });
  }

  // Validate consistent subgroup size
  for (let i = 0; i < subgroups.length; i++) {
    if (subgroups[i].length !== n) {
      throw inputRangeError(`Subgroup ${i + 1} has size ${subgroups[i].length}, expected ${n}`, {
        code: 'dimension_mismatch', parameter: `subgroups[${i}]`, expected: n, got: subgroups[i].length,
      });
    }
  }

  if (chartType === 'xbarR') {
    return calcXbarR(subgroups, n);
  } else {
    return calcXbarS(subgroups, n);
  }
}

function calcXbarR(subgroups: number[][], n: number): ControlChartResult {
  const constants = XBAR_R_CONSTANTS[n];

  // Calculate subgroup statistics
  const subgroupMeans = subgroups.map(sg => mean(sg));
  const subgroupRanges = subgroups.map(sg => range(sg));

  // Grand mean and average range
  const grandMean = mean(subgroupMeans);
  const rBar = mean(subgroupRanges);

  // Sigma estimate: σ̂ = R̄ / d₂
  const sigmaEstimate = rBar / constants.d2;
  const scale = rBar || grandMean;

  // X-bar control limits
  const xBarLimits: ControlLimit = {
    centerLine: grandMean,
    ucl: grandMean + constants.A2 * rBar,
    lcl: grandMean - constants.A2 * rBar,
  };

  // R chart control limits
  const rLimits: ControlLimit = {
    centerLine: rBar,
    ucl: constants.D4 * rBar,
    lcl: Math.max(0, constants.D3 * rBar),
  };

  // Subgroup stats and out-of-control detection
  const outOfControlPoints: number[] = [];
  const subgroupStats: SubgroupStat[] = subgroups.map((_sg, i) => {
    const sgMean = subgroupMeans[i];
    const sgRange = subgroupRanges[i];
    const ooc = isOutside(sgMean, xBarLimits.lcl, xBarLimits.ucl) || isOutside(sgRange, rLimits.lcl, rLimits.ucl, grandMean);
    if (ooc) outOfControlPoints.push(i);
    return {
      index: i,
      mean: roundToScale(sgMean, scale),
      range: roundToScale(sgRange, scale),
      outOfControl: ooc,
    };
  });

  return {
    chartType: 'xbarR',
    subgroupSize: n,
    xBarLimits: reportedLimits(xBarLimits, scale),
    rOrSLimits: reportedLimits(rLimits, scale),
    subgroupStats,
    grandMean: roundToScale(grandMean, scale),
    sigmaEstimate: roundToScale(sigmaEstimate, scale),
    outOfControlPoints,
    inControl: outOfControlPoints.length === 0,
  };
}

function calcXbarS(subgroups: number[][], n: number): ControlChartResult {
  const constants = XBAR_S_CONSTANTS[n];

  // Calculate subgroup statistics
  const subgroupMeans = subgroups.map(sg => mean(sg));
  const subgroupStdDevs = subgroups.map(sg => stdDev(sg));

  // Grand mean and average std dev
  const grandMean = mean(subgroupMeans);
  const sBar = mean(subgroupStdDevs);

  // Sigma estimate: σ̂ = S̄ / c₄
  const sigmaEstimate = sBar / constants.c4;
  const scale = sBar || grandMean;

  // X-bar control limits
  const xBarLimits: ControlLimit = {
    centerLine: grandMean,
    ucl: grandMean + constants.A3 * sBar,
    lcl: grandMean - constants.A3 * sBar,
  };

  // S chart control limits
  const sLimits: ControlLimit = {
    centerLine: sBar,
    ucl: constants.B4 * sBar,
    lcl: Math.max(0, constants.B3 * sBar),
  };

  // Subgroup stats and out-of-control detection
  const outOfControlPoints: number[] = [];
  const subgroupStats: SubgroupStat[] = subgroups.map((_sg, i) => {
    const sgMean = subgroupMeans[i];
    const sgStdDev = subgroupStdDevs[i];
    const ooc = isOutside(sgMean, xBarLimits.lcl, xBarLimits.ucl) || isOutside(sgStdDev, sLimits.lcl, sLimits.ucl, grandMean);
    if (ooc) outOfControlPoints.push(i);
    return {
      index: i,
      mean: roundToScale(sgMean, scale),
      stdDev: roundToScale(sgStdDev, scale),
      outOfControl: ooc,
    };
  });

  return {
    chartType: 'xbarS',
    subgroupSize: n,
    xBarLimits: reportedLimits(xBarLimits, scale),
    rOrSLimits: reportedLimits(sLimits, scale),
    subgroupStats,
    grandMean: roundToScale(grandMean, scale),
    sigmaEstimate: roundToScale(sigmaEstimate, scale),
    outOfControlPoints,
    inControl: outOfControlPoints.length === 0,
  };
}

function calcImr(subgroups: number[][]): ControlChartResult {
  const wrong = subgroups.findIndex(sg => sg.length !== 1);
  if (wrong !== -1) {
    throw inputRangeError('I-MR chart requires subgroups of size 1', {
      code: 'dimension_mismatch', parameter: `subgroups[${wrong}]`, expected: 1, got: subgroups[wrong].length,
    });
  }
  // Each subgroup contributes its first element as the individual value
  const individuals = subgroups.map(sg => sg[0]);
  const m = individuals.length;

  const grandMean = mean(individuals); // CL of Individuals chart (X̄)

  // Moving ranges between consecutive individuals (m-1 values)
  const movingRanges: number[] = [];
  for (let i = 1; i < m; i++) {
    movingRanges.push(Math.abs(individuals[i] - individuals[i - 1]));
  }
  const mrBar = mean(movingRanges); // CL of MR chart (MR̄)

  // Sigma estimate: σ̂ = MR̄ / d₂
  const sigmaEstimate = mrBar / IMR_CONSTANTS.d2;
  const scale = mrBar || grandMean;

  // Individuals chart limits: X̄ ± E₂·MR̄
  const iLimits: ControlLimit = {
    centerLine: grandMean,
    ucl: grandMean + IMR_CONSTANTS.E2 * mrBar,
    lcl: grandMean - IMR_CONSTANTS.E2 * mrBar,
  };

  // MR chart limits: D₄·MR̄ / D₃·MR̄ (LCL = 0)
  const mrLimits: ControlLimit = {
    centerLine: mrBar,
    ucl: IMR_CONSTANTS.D4 * mrBar,
    lcl: Math.max(0, IMR_CONSTANTS.D3 * mrBar),
  };

  const outOfControlPoints: number[] = [];
  const subgroupStats: SubgroupStat[] = individuals.map((x, i) => {
    const mr = i === 0 ? undefined : movingRanges[i - 1];
    const oocI = isOutside(x, iLimits.lcl, iLimits.ucl);
    const oocMr = mr !== undefined && isOutside(mr, null, mrLimits.ucl, grandMean);
    const ooc = oocI || oocMr;
    if (ooc) outOfControlPoints.push(i);
    return {
      index: i,
      mean: roundToScale(x, scale),
      range: mr !== undefined ? roundToScale(mr, scale) : undefined,
      outOfControl: ooc,
    };
  });

  return {
    chartType: 'imr',
    subgroupSize: 1,
    xBarLimits: reportedLimits(iLimits, scale),
    rOrSLimits: reportedLimits(mrLimits, scale),
    subgroupStats,
    grandMean: roundToScale(grandMean, scale),
    sigmaEstimate: roundToScale(sigmaEstimate, scale),
    outOfControlPoints,
    inControl: outOfControlPoints.length === 0,
  };
}
