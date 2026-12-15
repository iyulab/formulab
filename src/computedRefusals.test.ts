import { describe, it, expect } from 'vitest';
import { concentration, reliefValve } from './chemical/index.js';
import { boilerEfficiency } from './energy/index.js';
import { expiry, nutrition, stabilityStudy } from './food/index.js';
import { abcAnalysis } from './logistics/index.js';
import { cuspHeight, sineBarHeight } from './machining/index.js';
import { cutting, flatPattern, kFactorReverse, minBendRadiusDin6935, pressTonnage, springback } from './metal/index.js';
import { pert } from './construction/index.js';
import { illuminance } from './safety/index.js';
import { weightedScore } from './utility/index.js';

/** Every fact a refusal carries (non-enumerable, like `message`). */
function refusal(fn: () => unknown): Record<string, unknown> {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(RangeError);
    const r = e as Record<string, unknown>;
    const facts: Record<string, unknown> = {};
    for (const key of ['code', 'parameter', 'min', 'max', 'exclusive_min', 'exclusive_max', 'bound_by', 'got']) {
      if (r[key] !== undefined) facts[key] = r[key];
    }
    return facts;
  }
  throw new Error('expected a refusal');
}

// A refusal whose reason the function computes (a K-factor, a strain ratio, a total) still names an
// input the caller gave, and states the bound in that input's own unit — never the computed value,
// which the caller did not enter and could not find on their form.
describe('refusals of computed values name the input and its bound', () => {
  it('minBendRadiusDin6935: a thickness of 0', () => {
    expect(refusal(() => minBendRadiusDin6935({ thickness: 0, strengthClass: 'upTo390', rollingDirection: 'transverse' } as never)))
      .toEqual({ code: 'parameter_out_of_range', parameter: 'thickness', exclusive_min: 0, got: 0 });
  });

  it('pressTonnage: a draw ratio that makes the blank no larger than the punch', () => {
    expect(refusal(() => pressTonnage({
      operation: 'drawing', thickness: 1, tensileStrength: 400, shearStrength: 300, punchDiameter: 50, drawRatio: 1.2,
    } as never))).toEqual({ code: 'parameter_out_of_range', parameter: 'drawRatio', exclusive_max: 1, got: 1.2 });
  });

  it('kFactorReverse: a measured flat length no K-factor in [0, 1] produces', () => {
    const r = refusal(() => kFactorReverse({ thickness: 2, bendAngle: 90, insideRadius: 3, measuredFlatLength: 90, legA: 50, legB: 30 }));
    expect(r).toMatchObject({
      code: 'parameter_out_of_range', parameter: 'measuredFlatLength', got: 90,
      bound_by: ['legA', 'legB', 'insideRadius', 'thickness', 'bendAngle'],
    });
    // flat = legA + legB − 2·OSSB + BA = 70 + (π/2)(3 + 2K): K = 0 → 74.712…, K = 1 → 77.853…
    expect(r.min).toBeCloseTo(70 + Math.PI / 2 * 3, 9);
    expect(r.max).toBeCloseTo(70 + Math.PI / 2 * 5, 9);
  });

  it('springback: a radius at which the bend stays elastic', () => {
    // x = Y·R / (E·T) < 0.5 ⇔ R < 0.5·E·T / Y = 0.5 × 200 000 × 0.5 / 250 = 200 mm
    expect(refusal(() => springback({ material: 'mildSteel', thickness: 0.5, bendRadius: 200, bendAngle: 90 })))
      .toEqual({ code: 'parameter_out_of_range', parameter: 'bendRadius', exclusive_max: 200, bound_by: ['thickness', 'material'], got: 200 });
  });

  it('reliefValve: a liquid back pressure at or above the relieving pressure', () => {
    // relieving gauge pressure = 1000 kPa × 1.10 = 1100 kPa
    const r = refusal(() => reliefValve({
      requiredCapacity: 6814, setPressure: 1000, backPressure: 1200, temperature: 25, fluidType: 'liquid', specificGravity: 0.9,
    } as never));
    expect(r).toMatchObject({ code: 'parameter_out_of_range', parameter: 'backPressure', bound_by: ['setPressure', 'overpressure'], got: 1200 });
    expect(r.exclusive_max).toBeCloseTo(1100, 9);
  });

  it('boilerEfficiency: more steam than the fuel can raise', () => {
    // 100 kg/h × 40 000 kJ/kg ÷ (2800 − 400) kJ/kg = 1666.67 kg/h
    const r = refusal(() => boilerEfficiency({ fuelRate: 100, fuelHeatValue: 40000, steamOutput: 2000, steamEnthalpy: 2800, feedwaterEnthalpy: 400 }));
    expect(r).toMatchObject({
      code: 'parameter_out_of_range', parameter: 'steamOutput', got: 2000,
      bound_by: ['fuelRate', 'fuelHeatValue', 'steamEnthalpy', 'feedwaterEnthalpy'],
    });
    expect(r.max).toBeCloseTo(100 * 40000 / 2400, 9);
  });

  it('concentration: more solute than solution, bounded in the unit given', () => {
    const base = { molecularWeight: 58.44, solutionDensity: 1.0 };
    expect(refusal(() => concentration({ ...base, fromUnit: 'wtPercent', value: 101 })))
      .toEqual({ code: 'parameter_out_of_range', parameter: 'value', max: 100, got: 101 });
    expect(refusal(() => concentration({ ...base, fromUnit: 'ppm', value: 1_000_001 })))
      .toEqual({ code: 'parameter_out_of_range', parameter: 'value', max: 1_000_000, got: 1_000_001 });
    const molar = refusal(() => concentration({ ...base, fromUnit: 'molPerL', value: 20 }));
    expect(molar).toMatchObject({ code: 'parameter_out_of_range', parameter: 'value', bound_by: ['molecularWeight', 'solutionDensity'], got: 20 });
    // 100 wt% = 1000 g/L ÷ 58.44 g/mol
    expect(molar.max).toBeCloseTo(1000 / 58.44, 9);
  });

  it('expiry: an expiry date before the production date', () => {
    expect(refusal(() => expiry({
      mode: 'calculateRemaining', productionDate: '2025-01-10', shelfLifeDays: 0, expiryDate: '2025-01-01', today: '2025-01-05',
    } as never))).toEqual({ code: 'parameter_out_of_range', parameter: 'expiryDate' });
  });

  it('sineBarHeight: a block increment that rounds past the bar length', () => {
    expect(refusal(() => sineBarHeight({ angle: 89.9, sineBarLength: 100, roundToBlock: 60 })))
      .toEqual({ code: 'parameter_out_of_range', parameter: 'roundToBlock', got: 60 });
  });

  it('stabilityStudy: a storage temperature the extrapolation cannot reach', () => {
    const dataPoints = [
      { temperature: 40, time: 1, degradation: 2 }, { temperature: 40, time: 3, degradation: 6 },
      { temperature: 50, time: 1, degradation: 4 }, { temperature: 50, time: 3, degradation: 12 },
    ];
    expect(refusal(() => stabilityStudy({ dataPoints, shelfLifeCriterion: 10, storageTemp: -270 })))
      .toMatchObject({ code: 'parameter_out_of_range', parameter: 'storageTemp' });
  });

  it('flatPattern: flanges shorter than the bend deductions describe no part', () => {
    expect(refusal(() => flatPattern({ shapeType: 'lShape', thickness: 2, insideRadius: 2, bendAngle: 90, flangeA: 1, flangeB: 1 })))
      .toEqual({ code: 'invalid_geometry' });
  });
});

// A bound computed from other inputs names them in `bound_by`, so a consumer can say where the number came
// from; a fixed bound of the method names none (the toEqual cases above without it, e.g. pressTonnage drawRatio).
describe('a bound computed from other inputs names them in bound_by', () => {
  it('cuspHeight: a step-over above twice the tool radius', () => {
    expect(refusal(() => cuspHeight({ toolRadius: 5, stepover: 12 })))
      .toEqual({ code: 'parameter_out_of_range', parameter: 'stepover', max: 10, bound_by: ['toolRadius'], got: 12 });
  });

  it('cutting: a milling width of cut above the tool diameter', () => {
    expect(refusal(() => cutting({ operation: 'milling', cuttingSpeed: 100, toolDiameter: 10, feedPerTooth: 0.05, numberOfTeeth: 4, depthOfCut: 1, widthOfCut: 12 })))
      .toEqual({ code: 'parameter_out_of_range', parameter: 'widthOfCut', max: 10, bound_by: ['toolDiameter'], got: 12 });
  });

  it('illuminance: a luminaire at or below the work plane', () => {
    expect(refusal(() => illuminance({ roomLength: 10, roomWidth: 8, luminaireHeight: 0.8, workplaneHeight: 0.85, targetLux: 500, lumensPerLuminaire: 4000 })))
      .toMatchObject({ parameter: 'luminaireHeight', exclusive_min: 0.85, bound_by: ['workplaneHeight'], got: 0.8 });
  });

  it('pert: a listed input names its neighbour by the same path', () => {
    const tasks = [
      { id: 'A', name: 'A', predecessors: [], optimistic: 1, mostLikely: 2, pessimistic: 3 },
      { id: 'B', name: 'B', predecessors: ['A'], optimistic: 4, mostLikely: 3, pessimistic: 5 },
    ];
    expect(refusal(() => pert({ tasks })))
      .toEqual({ code: 'parameter_out_of_range', parameter: 'tasks[1].optimistic', max: 3, bound_by: ['tasks[1].mostLikely'], got: 4 });
  });

  it('springback: a custom material names its own modulus and yield strength', () => {
    const r = refusal(() => springback({ material: 'custom', yieldStrength: 250, elasticModulus: 200, thickness: 0.5, bendRadius: 300, bendAngle: 90 }));
    expect(r.bound_by).toEqual(['thickness', 'elasticModulus', 'yieldStrength']);
  });
});

// A list whose entries all come to zero has nothing to divide by: refused as `zero_total`, naming the list.
describe('lists that add up to zero are refused as zero_total', () => {
  it('nutrition: ingredients weighing 0 g in total', () => {
    expect(refusal(() => nutrition({
      servingSize: 100,
      ingredients: [{ amountG: 0, calories: 200, totalFat: 10, saturatedFat: 3, transFat: 0, cholesterol: 30, sodium: 500, totalCarbs: 25, dietaryFiber: 5, sugars: 10, protein: 15 }],
    } as never))).toEqual({ code: 'zero_total', parameter: 'ingredients' });
  });

  it('abcAnalysis: items with no annual value', () => {
    expect(refusal(() => abcAnalysis({ items: [{ sku: 'A', annualUsage: 0, unitCost: 10 }, { sku: 'B', annualUsage: 50, unitCost: 0 }] })))
      .toEqual({ code: 'zero_total', parameter: 'items' });
  });

  it('weightedScore: weights that are all 0', () => {
    expect(refusal(() => weightedScore({ criteria: ['Cost', 'Quality'], weights: [0, 0], alternatives: ['A'], scores: [[8, 6]] })))
      .toEqual({ code: 'zero_total', parameter: 'weights' });
  });
});
