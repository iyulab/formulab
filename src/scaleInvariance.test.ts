import { describe, it, expect } from 'vitest';
import {
  acceptanceControlChart, autocorrelation, cmk, conformityDecision, controlChart, cpk, gageRR,
  movingAverageRangeChart, nelsonRules, paretoAnalysis, ppk, weibull,
} from './quality/index.js';

/**
 * A verdict about measurements must not depend on the unit they are written in: multiplying every
 * dimensional input by a power of ten (mm to m, mm to um) leaves flags, grades and ratios as they were.
 */
const TOLERANCE = 2e-4;
const SCALES = [1e-9, 1e-6, 1e-3, 1e3, 1e6];
const INDIVIDUALS = [0.22, 0.24, 0.23, 0.21, 0.19, 0.21, 0.22, 0.2, 0.23, 0.31];
const SUBGROUPS = [
  [0.0201, 0.0242, 0.0221, 0.0218], [0.0221, 0.0203, 0.0244, 0.0215], [0.0243, 0.0222, 0.0204, 0.0226],
  [0.0202, 0.0223, 0.0231, 0.0219], [0.0301, 0.0312, 0.0322, 0.0307], [0.0212, 0.0224, 0.0208, 0.0229],
];
const scaled = (v: number[], k: number) => v.map(x => x * k);


function conformity(measured: number, k: number) {
  const r = conformityDecision({ measured: measured * k, lowerLimit: 9.95 * k, upperLimit: 10.05 * k, expandedUncertainty: 0.02 * k });
  return [r.decision, r.withinTolerance, r.acceptanceIntervalEmpty, r.conformanceProbability, r.acceptanceUpper! / k, r.guardBand / k];
}

function gage(k: number, method: 'average-range' | 'anova') {
  const measurements = [0.03, 0.04, 0.05, 0.06, 0.07].map((p, i) => [0, 0.0002, -0.0001].map((o, j) =>
    [p + o, p + o + 0.0003 * ((i + j) % 3), p - 0.0002].map(x => x * k)));
  const r = gageRR({ measurements, tolerance: 0.01 * k, method });
  return [r.percentGRR, r.percentTolerance, r.ndc, r.status, r.grr / r.tv, r.ev / r.tv];
}

const CASES: Record<string, (k: number) => unknown> = {
  'controlChart xbarR': k => {
    const r = controlChart({ chartType: 'xbarR', subgroups: SUBGROUPS.map(s => scaled(s, k)) });
    return [r.outOfControlPoints, r.sigmaEstimate / r.grandMean, r.xBarLimits.ucl / r.grandMean, r.rOrSLimits.ucl / r.grandMean];
  },
  'controlChart xbarS': k => {
    const r = controlChart({ chartType: 'xbarS', subgroups: SUBGROUPS.map(s => scaled(s, k)) });
    return [r.outOfControlPoints, r.sigmaEstimate / r.grandMean, r.xBarLimits.lcl / r.grandMean, r.rOrSLimits.ucl / r.grandMean];
  },
  'controlChart imr': k => {
    const r = controlChart({ chartType: 'imr', subgroups: scaled(INDIVIDUALS, k).map(x => [x]) });
    return [r.outOfControlPoints, r.sigmaEstimate / r.grandMean, r.subgroupStats[4].mean / r.grandMean];
  },
  movingAverageRangeChart: k => {
    const r = movingAverageRangeChart({ values: scaled(INDIVIDUALS, k), windowSize: 2 });
    return [r.outOfControlPoints, r.sigmaEstimate / r.grandAverage, r.mrLimits.ucl / r.grandAverage];
  },
  acceptanceControlChart: k => {
    const r = acceptanceControlChart({ upperSpecLimit: 10.5 * k, lowerSpecLimit: 9.5 * k, sigma: 0.05 * k, acceptableProportion: 0.001, rejectableProportion: 0.05 });
    return [r.sampleSize, r.upper!.acl / k, r.upper!.rpl / k, r.lower!.apl / k];
  },
  autocorrelation: k => autocorrelation({ values: scaled(INDIVIDUALS, k) }),
  cpk: k => cpk({ usl: 10 * k, lsl: 9 * k, mean: 9.6 * k, stdDev: 0.1 * k }),
  ppk: k => ppk({ usl: 0.4 * k, lsl: 0.1 * k, data: scaled(INDIVIDUALS, k) }),
  'conformityDecision inside the guard band': k => conformity(10.04, k),
  'conformityDecision on the acceptance limit': k => conformity(10.03, k),
  'conformityDecision just outside': k => conformity(10.06, k),
  nelsonRules: k => {
    const r = nelsonRules({ values: scaled(INDIVIDUALS, k), centerLine: 0.215 * k, sigma: 0.016 * k });
    return r.violations.map(v => [v.rule, v.indices]);
  },
  cmk: k => {
    const r = cmk({ measurements: scaled(INDIVIDUALS, k), lsl: 0.1 * k, usl: 0.4 * k });
    return [r.cm, r.cmk, r.isCapable, r.stdDev / r.mean];
  },
  'gageRR average-range': k => gage(k, 'average-range'),
  'gageRR anova': k => gage(k, 'anova'),
  weibull: k => {
    const r = weibull({ failureTimes: scaled([120, 190, 260, 330, 480], k), missionTime: 100 * k });
    return [r.beta, r.r2, r.reliability, r.mttf / r.eta, r.b10Life / r.eta];
  },
  paretoAnalysis: k => paretoAnalysis({ items: scaled([50, 25, 12, 8, 5], k).map((value, i) => ({ name: String(i), value })) })
    .items.map(c => [c.category, c.percentage]),
};

describe('verdicts do not depend on the unit of the measurements', () => {
  for (const [name, run] of Object.entries(CASES)) {
    it.each(SCALES)(`${name} x %s`, k => {
      const flat = (x: unknown): unknown[] => (x !== null && typeof x === 'object' ? Object.values(x).flatMap(flat) : [x]);
      const base = flat(run(1)), got = flat(run(k));
      expect(got.length).toBe(base.length);
      base.forEach((b, i) => (typeof b === 'number' ? expect(Math.abs((got[i] as number) - b) <= TOLERANCE * Math.max(0.1, Math.abs(b)), `[${i}] ${b} -> ${got[i]}`).toBe(true) : expect(got[i]).toEqual(b)));
    });
  }
});

describe('limits of zero width', () => {
  it.each(SCALES)('identical readings are in control x %s', k => {
    const same = Array.from({ length: 7 }, () => 0.1 * k);
    expect(controlChart({ chartType: 'imr', subgroups: same.map(x => [x]) }).outOfControlPoints).toEqual([]);
    expect(controlChart({ chartType: 'xbarR', subgroups: [same, same, same] }).inControl).toBe(true);
    expect(controlChart({ chartType: 'xbarS', subgroups: [same, same, same] }).inControl).toBe(true);
    expect(movingAverageRangeChart({ values: same, windowSize: 3 }).inControl).toBe(true);
  });
});
