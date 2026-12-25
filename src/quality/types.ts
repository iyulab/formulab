import type { CascadeStep } from '../math.js';

export type { CascadeStep };

/**
 * OEE (Overall Equipment Effectiveness) Types
 */
export interface OeeRawData {
  plannedTime: number;    // minutes - total planned production time
  runTime: number;        // minutes - actual run time (excludes downtime)
  totalCount: number;     // pieces - total units produced
  goodCount: number;      // pieces - good quality units
  idealCycleTime: number; // minutes per piece - ideal production rate
}

export interface OeeInput {
  rawData: OeeRawData;
}

export interface OeeResult {
  factors: {
    availability: number;  // 0-1 ratio
    performance: number;   // 0-1 ratio
    quality: number;       // 0-1 ratio
    oee: number;           // 0-1 ratio
  };
  percentages: {
    availability: number;  // 0-100 %
    performance: number;   // 0-100 %
    quality: number;       // 0-100 %
    oee: number;           // 0-100 %
  };
  /**
   * 100 % of planned production time reduced by availability, then performance, then quality.
   * Unrounded; the last step's `remaining` is the OEE percentage.
   */
  cascade: CascadeStep<'availability' | 'performance' | 'quality'>[];
}

/**
 * The specification limits of a capability or performance study: both, or the one a one-sided
 * tolerance has (a surface roughness «Ra ≤ 0.8», a minimum strength). At least one is required —
 * with neither there is nothing to measure the process against.
 */
export type CapabilitySpecLimits =
  | { usl: number; lsl?: number }
  | { usl?: number; lsl: number };

/**
 * Cpk (Process Capability Index) Types
 */
export type CpkInput = CapabilitySpecLimits & {
  mean: number;   // process mean
  stdDev: number; // standard deviation
};

/**
 * The indices divide by σ, so with σ = 0 they have no value (`null`) — not 0, which reads as
 * «incapable», and not infinity. `withinSpecPercent` is still defined: every part is the mean.
 *
 * With a one-sided specification only the index of the given limit exists: the other side's
 * `cpu` / `cpl` and `cp` (a spread against the width between two limits) are `null`, and `cpk`
 * is the given side's index.
 */
export interface CpkResult {
  cp: number | null;     // process capability (potential)
  cpk: number | null;    // process capability index (actual)
  cpu: number | null;    // upper process capability
  cpl: number | null;    // lower process capability
  withinSpecPercent: number; // estimated % of output within the specification under a normal model (short-term σ)
  sigmaLevel: number | null; // sigma level (3 × cpk), without the 1.5σ shift of dpmo().sigmaLevelShifted
}

/**
 * Cycle Time Analysis Types
 */
export interface CycleTimeInput {
  measurements: number[];  // cycle time measurements
  target?: number;         // optional target cycle time
}

export interface CycleTimeResult {
  count: number;     // number of measurements
  average: number;   // arithmetic mean
  min: number;       // minimum value
  max: number;       // maximum value
  range: number;     // max - min
  stdDev: number;    // sample standard deviation
  cv: number;        // coefficient of variation (%)
}

/**
 * Takt Time Types
 */
export type TimeUnit = 'seconds' | 'minutes' | 'hours';

export interface TaktTimeInput {
  availableTime: number;  // available production time
  demand: number;         // customer demand (units)
  timeUnit: TimeUnit;     // time unit for availableTime
}

export interface TaktTimeResult {
  taktTime: number;       // time per unit (in same unit as input)
  maxRatePerHour: number; // maximum units per hour
}

/**
 * AQL (Acceptable Quality Level) Types
 */
export type InspectionLevel = 'I' | 'II' | 'III' | 'S-1' | 'S-2' | 'S-3' | 'S-4';

export interface AqlInput {
  /** Lot size (number of units in the batch) */
  lotSize: number;
  /**
   * Acceptable Quality Level (e.g., 0.065, 0.1, 0.25, 0.4, 0.65, 1.0, 1.5, 2.5, 4.0, 6.5,
   * 10, 15, 25). Per ISO 2859-1, values above 10 apply to nonconformities per 100 items only.
   */
  aqlLevel: number;
  /** Inspection level (I, II, III for general; S-1 to S-4 for special) */
  inspectionLevel: InspectionLevel;
}

export interface AqlResult {
  /** Sample size code letter */
  sampleCode: string;
  /** Number of samples to inspect */
  sampleSize: number;
  /** Accept number (max defects to accept) */
  acceptNumber: number;
  /** Reject number (min defects to reject) */
  rejectNumber: number;
  /** Sampling percentage of lot */
  samplingPercent: number;
  /**
   * The AQL column actually applied from the embedded ISO 2859-1 table
   * (0.065–25). 0 for the negative-aqlLevel zero-plan sentinel.
   */
  aqlUsed: number;
  /**
   * true when `aqlUsed !== aqlLevel` — the requested AQL is not a column of the
   * embedded table (e.g. 40 → 25, 0.01 → 0.065, 5.0 → 4.0) and the returned plan
   * is for a DIFFERENT quality level than requested.
   */
  aqlAdjusted: boolean;
}

/**
 * Downtime Cost Types
 */
export interface DowntimeInput {
  hourlyRate: number;            // $/hr equipment cost
  laborCostPerHour: number;      // $/hr labor
  downtimeMinutes: number;       // minutes
  plannedProductionUnits: number; // units/hr
  unitPrice: number;             // $/unit revenue
}

export interface DowntimeResult {
  downtimeHours: number;
  lostUnits: number;
  laborCost: number;       // $
  equipmentCost: number;   // $
  lostRevenue: number;     // $
  totalCost: number;       // $
}

/**
 * DPMO (Defects Per Million Opportunities) Types
 */
export interface DpmoInput {
  defects: number;        // number of defects
  units: number;          // number of units inspected
  opportunities: number;  // defect opportunities per unit
}

export interface DpmoResult {
  dpmo: number;         // defects per million opportunities
  /** Normal quantile of the yield plus the conventional 1.5σ shift. Not comparable with `cpk().sigmaLevel`, which is 3 × Cpk without a shift. */
  sigmaLevelShifted: number;
  yield: number;        // yield percentage (0-100)
  dpu: number;          // defects per unit
  defectRate: number;   // defect rate percentage
}

/**
 * Line Balancing Types
 */
export interface BalancingTask {
  id: string;
  name: string;
  time: number;
  predecessors: string[];
}

export interface LineBalancingInput {
  tasks: BalancingTask[];
  cycleTime: number;
}

export interface WorkStation {
  id: number;
  tasks: { id: string; name: string; time: number }[];
  totalTime: number;
  idleTime: number;
}

export interface PositionalWeight {
  id: string;
  name: string;
  time: number;
  weight: number;
}

export interface LineBalancingResult {
  stations: WorkStation[];
  numStations: number;
  theoreticalMin: number;
  lineEfficiency: number;
  balanceDelay: number;
  smoothnessIndex: number;
  positionalWeights: PositionalWeight[];
}

/**
 * MTBF (Mean Time Between Failures) Types
 */
export interface MtbfInput {
  /** Total operating time in hours */
  totalOperatingTime: number;
  /** Total repair/downtime in hours */
  totalRepairTime: number;
  /** Number of failures */
  numberOfFailures: number;
}

export interface MtbfResult {
  /** Mean Time Between Failures (hours) */
  mtbf: number;
  /** Mean Time To Repair (hours) */
  mttr: number;
  /** Availability (0-100 %) */
  availability: number;
  /** Failure rate (failures per hour) */
  failureRate: number;
  /** Reliability at time T (using exponential distribution), where T = MTBF */
  reliabilityAtMtbf: number;
}

/**
 * Ppk (Process Performance Index) Types
 */
/** Ppk from summary figures: the overall mean and the overall (long-term) standard deviation. */
export type PpkSummaryInput = CapabilitySpecLimits & {
  mean: number;    // overall process mean
  stdDev: number;  // overall (long-term) standard deviation
};

/**
 * Ppk from the readings themselves: the overall mean and the sample standard deviation (n − 1) of every
 * reading, ignoring any subgrouping — the «overall» σ of AIAG SPC, as opposed to the within-subgroup σ̂ of Cpk.
 */
export type PpkDataInput = CapabilitySpecLimits & {
  /** Individual readings, at least 2. */
  data: number[];
};

export type PpkInput = PpkSummaryInput | PpkDataInput;

/** Same shape and σ = 0 rule as `CpkResult`, with the long-term σ. */
export interface PpkResult {
  pp: number | null;        // process performance (spread)
  ppk: number | null;       // process performance index
  ppu: number | null;       // upper process performance (Ppu)
  ppl: number | null;       // lower process performance (Ppl)
  withinSpecPercent: number; // percentage within spec
  sigmaLevel: number | null; // sigma level (= 3 × Ppk), without the 1.5σ shift of dpmo().sigmaLevelShifted
}

/**
 * PPM (Parts Per Million) Conversion Types
 */
export type ConvertFrom = 'defectRate' | 'ppm' | 'sigma';

export interface PpmInput {
  convertFrom: ConvertFrom;
  value: number;
}

export interface PpmResult {
  defectRate: number;   // percentage (0-100)
  ppm: number;          // parts per million
  dpmo: number;         // defects per million opportunities
  sigma: number;        // sigma level
  yieldRate: number;    // percentage (0-100)
}

/**
 * RPN (Risk Priority Number) Types
 */
export interface RpnInput {
  severity: number;    // 1-10 scale
  occurrence: number;  // 1-10 scale
  detection: number;   // 1-10 scale
}

export type RiskLevel = 'low' | 'medium' | 'high' | 'critical';

export interface RpnResult {
  rpn: number;          // 1-1000
  riskLevel: RiskLevel;
  severityScore: number;
  occurrenceScore: number;
  detectionScore: number;
}

/**
 * Control Chart (SPC) Types
 */
export type ControlChartType = 'xbarR' | 'xbarS' | 'imr';

export interface ControlChartInput {
  chartType: ControlChartType;
  subgroups: number[][];     // each inner array is one subgroup of measurements
}

export interface ControlLimit {
  centerLine: number;
  ucl: number;
  lcl: number;
}

export interface SubgroupStat {
  index: number;
  mean: number;
  range?: number;
  stdDev?: number;
  outOfControl: boolean;
}

export interface ControlChartResult {
  chartType: ControlChartType;
  subgroupSize: number;
  xBarLimits: ControlLimit;
  rOrSLimits: ControlLimit;
  subgroupStats: SubgroupStat[];
  grandMean: number;
  sigmaEstimate: number;
  outOfControlPoints: number[];
  /** No point lies outside its limits. Says nothing about the specification - see `cpk()` for capability. */
  inControl: boolean;
}

/**
 * Moving Average / Moving Range Chart (ISO 7870-5) Types
 */
export interface MovingAverageRangeChartInput {
  values: number[];    // individual measurements, in production order
  windowSize: number;  // k: observations per sliding window (2..25) - keys the same Annex A factors as X-bar/R subgroup size n
}

export interface MovingWindowStat {
  index: number;              // 0-based position in `values`
  movingAverage?: number;     // undefined until the window first fills (index < windowSize - 1)
  movingRange?: number;
  outOfControl: boolean;
}

export interface MovingAverageRangeChartResult {
  windowSize: number;
  maLimits: ControlLimit;   // moving average chart control limits
  mrLimits: ControlLimit;   // moving range chart control limits
  windowStats: MovingWindowStat[];
  grandAverage: number;     // mean of the moving averages (center line of the MA chart)
  sigmaEstimate: number;
  outOfControlPoints: number[];
  /** No point lies outside its limits. Says nothing about the specification - see `cpk()` for capability. */
  inControl: boolean;
}

/**
 * Acceptance Control Chart (ISO 7870-3) Types
 */
export interface AcceptanceControlChartInput {
  upperSpecLimit?: number;        // U - required unless lowerSpecLimit is given
  lowerSpecLimit?: number;        // L - required unless upperSpecLimit is given
  sigma: number;                  // σw, within-subgroup standard deviation (inherent variability)
  acceptableProportion: number;   // p0, acceptable proportion nonconforming at the APL (0 < p0 < 1)
  rejectableProportion: number;   // p1, rejectable proportion nonconforming at the RPL (p0 < p1 < 1)
  alpha?: number;                 // α-risk of not accepting a process centred at the APL (default 0.05)
  beta?: number;                  // β-risk of not rejecting a process centred at the RPL (default 0.05)
}

export interface AcceptanceControlLimit {
  apl: number;   // acceptable process level
  rpl: number;   // rejectable process level
  acl: number;   // acceptance control limit
}

export interface AcceptanceControlChartResult {
  upper?: AcceptanceControlLimit;
  lower?: AcceptanceControlLimit;
  sampleSize: number;   // n - the larger (more stringent) of the two sides for two-sided specs
}

/**
 * Yield (FPY/RTY) Types
 */
export interface YieldInput {
  /** Array of process steps, each containing [goodUnits, totalUnits] */
  steps: Array<{ good: number; total: number }>;
}

export interface YieldResult {
  /** First Pass Yield for each step (0-100 %) */
  fpyPerStep: number[];
  /** Average FPY across all steps (0-100 %) */
  averageFpy: number;
  /** Rolled Throughput Yield = product of all FPYs (0-100 %) */
  rty: number;
  /** Total input units (first step) */
  totalInput: number;
  /** Expected output after all steps */
  expectedOutput: number;
  /**
   * 100 % of input reduced by each step's first pass yield, in step order (`factor` is the
   * step index). Unrounded; the last step's `remaining` is RTY.
   */
  cascade: CascadeStep<number>[];
}

/**
 * Gage R&R (MSA) Types — AIAG MSA 4th Edition
 */
export interface GageRRInput {
  measurements: number[][][]; // [part][operator][trial]
  tolerance?: number;         // specification range (USL-LSL)
  method?: 'average-range' | 'anova'; // AIAG MSA 4th Ed. method (default 'average-range')
}

export interface GageRRResult {
  ev: number;                 // Equipment Variation (Repeatability)
  av: number;                 // Appraiser Variation (Reproducibility) — includes interaction when not pooled
  grr: number;                // GRR = √(EV² + AV²)
  pv: number;                 // Part Variation
  tv: number;                 // Total Variation
  percentGRR: number;         // %GRR (of TV)
  percentTolerance: number | null; // %GRR of tolerance
  /** Each component's share of total variance (%): ev + av = grr, grr + pv = 100 (up to rounding). */
  percentContribution: { ev: number; av: number; grr: number; pv: number };
  /** Each component as a percentage of TV on the 5.15σ scale; `grr` equals `percentGRR`. */
  percentStudyVariation: { ev: number; av: number; grr: number; pv: number };
  ndc: number;                // Number of distinct categories
  status: 'acceptable' | 'marginal' | 'unacceptable';
  method: 'average-range' | 'anova';
  /** Present only when method === 'anova': Operator×Part interaction diagnostics. */
  interaction?: {
    variance: number;         // interaction variance component (0 when pooled into equipment)
    fStatistic: number;       // F(interaction) = MS_interaction / MS_equipment
    pValue: number;           // P(F >= fStatistic)
    pooled: boolean;          // true when pValue > 0.25 (AIAG convention) — interaction pooled into equipment
  };
}

/**
 * Cmk (Machine Capability Index) Types
 */
export type CmkInput = CapabilitySpecLimits & {
  measurements: number[];
};

export interface CmkResult {
  mean: number;
  stdDev: number;
  cm: number | null;       // Machine capability (= Cp); null when the measurements do not vary
  cmk: number | null;      // Machine capability index (= Cpk); null with cm
  isCapable: boolean | null; // Cmk >= 1.67; null with cmk
}

/**
 * Weibull Reliability Analysis Types
 */
export interface WeibullInput {
  failureTimes: number[];
  /** Units removed or still running without having failed, each with the time it reached (right-censored). Given, the default method is 'mle'. */
  suspensions?: number[];
  /** Estimator: 'rry' median-rank regression of Y on X (the default without suspensions), 'rrx' of X on Y, 'mle' maximum likelihood. */
  method?: WeibullMethod;
  missionTime?: number;       // for reliability prediction
}

export type WeibullMethod = 'rry' | 'rrx' | 'mle';

export interface WeibullResult {
  beta: number;               // Shape parameter
  eta: number;                // Scale parameter (characteristic life)
  mttf: number;               // Mean Time To Failure
  r2: number;                 // How well the fitted line follows the probability plot (R²; for 'mle', floored at 0)
  reliability: number | null; // R(missionTime)
  b10Life: number;            // 10% failure life
  b50Life: number;            // Median life
  failureMode: 'infant' | 'random' | 'wearout';
  method: WeibullMethod;      // The estimator that produced beta and eta
  failureCount: number;       // Failures used
  suspensionCount: number;    // Suspensions used
}

/**
 * Action Priority (AP) Types — AIAG-VDA 2019
 */
export type ActionPriorityLevel = 'H' | 'M' | 'L';

/** Inclusive rating range of one AP lookup band; array index = group index. */
export interface ApRatingBand {
  min: number;
  max: number;
}

export interface ActionPriorityInput {
  severity: number;    // 1-10
  occurrence: number;  // 1-10
  detection: number;   // 1-10
}

export interface ActionPriorityResult {
  actionPriority: ActionPriorityLevel;
  rpn: number;
  severityGroup: number;   // 0-4: {1}, {2-3}, {4-6}, {7-8}, {9-10}
  occurrenceGroup: number; // 0-4: {1}, {2-3}, {4-5}, {6-7}, {8-10}
  detectionGroup: number;  // 0-3: {1}, {2-4}, {5-6}, {7-10}
}

/**
 * Cpk to Occurrence Mapping Types
 */
export interface CpkToOccurrenceInput {
  cpk: number;  // finite; negative = the mean is beyond a specification limit
}

export interface CpkToOccurrenceResult {
  occurrence: number;   // 2-10 (1 is reserved for causes a prevention control rules out)
  description: string;  // the handbook's occurrence category, e.g. 'High'
  cpkRange: string;     // Cpk band of this rating, e.g. '0.86 - 1.03'
  ppm: number;          // expected nonconforming parts per million, 2·Φ(−3·Cpk)·10⁶, at most 10⁶
}

/**
 * Nelson Rules Types
 */
export interface NelsonRulesInput {
  values: number[];
  centerLine: number;
  sigma: number;
  rules?: number[];  // default 1-8
}

export interface NelsonViolation {
  rule: number;
  description: string;
  indices: number[];
}

export interface NelsonRulesResult {
  violations: NelsonViolation[];
  hasViolation: boolean;
}

/**
 * Pareto Analysis Types
 */
export interface ParetoItem {
  name: string;
  value: number;
}

export interface ParetoInput {
  items: ParetoItem[];
  thresholdA?: number;        // default 80
  thresholdB?: number;        // default 95
}

export interface ParetoClassification {
  name: string;
  value: number;
  percentage: number;
  cumulative: number;
  rank: number;
  category: 'A' | 'B' | 'C';
}

export interface ParetoResult {
  items: ParetoClassification[];
  summary: {
    a: { count: number; totalValue: number; percentage: number };
    b: { count: number; totalValue: number; percentage: number };
    c: { count: number; totalValue: number; percentage: number };
  };
  totalValue: number;
}

/**
 * Conformity decision (ILAC-G8 guard bands, JCGM 106 conformance probability) Types
 */
export type ConformityStatement = 'pass' | 'conditionalPass' | 'conditionalFail' | 'fail';

export interface ConformityDecisionInput {
  measured: number;             // the measured value y
  upperLimit?: number;          // tolerance upper limit — at least one of the two limits is required
  lowerLimit?: number;          // tolerance lower limit
  expandedUncertainty: number;  // U of the measured value, same unit (>= 0)
  coverageFactor?: number;      // k with U = k·u (default 2)
  guardBandFactor?: number;     // r in the guard band w = r·U (default 1; 0 = simple acceptance; ILAC-G8 Table 1)
}

export interface ConformityDecisionResult {
  /** The non-binary statement (ILAC-G8 §4.2.3). With `guardBandFactor = 0` only `pass` and `fail` occur. */
  decision: ConformityStatement;
  /** The binary statement of the same rule (ILAC-G8 §4.2.2): `pass` only when `decision` is `pass`. */
  binaryDecision: 'pass' | 'fail';
  /** The measured value lies inside the tolerance, limits included — the simple-acceptance answer. */
  withinTolerance: boolean;
  guardBand: number;            // w = r·U
  acceptanceLower: number | null;   // LL + w — null without a lower limit
  acceptanceUpper: number | null;   // UL − w — null without an upper limit
  rejectionLower: number | null;    // LL − w
  rejectionUpper: number | null;    // UL + w
  /** True when the guard bands leave no acceptance interval (two limits, 2w wider than the tolerance): nothing can pass. */
  acceptanceIntervalEmpty: boolean;
  standardUncertainty: number;  // u = U / k
  /** P(measurand within the tolerance | measured), normal PDF, no prior knowledge of the item (JCGM 106 §7). 1 − this is the risk that an accepted item is out of tolerance. */
  conformanceProbability: number;
}

export interface AutocorrelationInput {
  /** Readings in the order they were taken — the order is the data. */
  values: number[];
  /** Highest lag to compute: an integer of at least 1, with at least maxLag + 2 readings. Default 1. */
  maxLag?: number;
}

export interface AutocorrelationResult {
  /** r₀ … r_maxLag — index k is the lag-k sample autocorrelation; r₀ is 1. */
  acf: number[];
  /** 1.96 / √n — the approximate 95 % bound of each rₖ (k ≥ 1) for independent readings. */
  whiteNoiseBound: number;
  /** The lags k ≥ 1 whose |rₖ| exceeds the bound (empty when none does). */
  significantLags: number[];
  /** Number of readings. */
  n: number;
}
