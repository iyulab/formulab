import { roundTo, requireFinite } from '../utils.js';
import type { VibrationInput, VibrationResult, VibrationMaterial, FrequencyMode } from './types.js';
import { inputRangeError } from '../errors.js';

interface MaterialVibrationProps {
  E: number;    // GPa (Young's modulus)
  rho: number;  // kg/m3 (density)
  G: number;    // GPa (shear modulus)
}

const VIBRATION_MATERIALS: Record<Exclude<VibrationMaterial, 'custom'>, MaterialVibrationProps> = {
  steel: { E: 200, rho: 7850, G: 79 },
  stainless: { E: 193, rho: 8000, G: 77 },
  aluminum: { E: 69, rho: 2700, G: 26 },
  copper: { E: 120, rho: 8930, G: 45 },
  titanium: { E: 105, rho: 4500, G: 42 },
};

/** A property a custom material must state for this system: a missing one has no value to stand in for it. */
function requireProperty(name: 'youngsModulus' | 'density', value: number | undefined): number {
  if (value === undefined) {
    throw inputRangeError(`${name} is required for a custom material`, { code: 'missing_option', parameter: name });
  }
  return value;
}

/**
 * The properties a custom material needs depend on the system: a beam bends with E and rho, a shaft twists with G
 * (given, or E / 2.6 for a Poisson ratio of 0.3), a spring-mass system uses none.
 */
function customProperties(input: VibrationInput): Partial<MaterialVibrationProps> {
  const { system, youngsModulus, density, shearModulus } = input;
  if (system === 'cantilever' || system === 'simplySupported') {
    requireProperty('youngsModulus', youngsModulus);
    requireProperty('density', density);
  }
  const G = shearModulus ?? (system === 'shaftDisk' || youngsModulus !== undefined
    ? requireProperty('youngsModulus', youngsModulus) / 2.6
    : undefined);
  return {
    ...(youngsModulus !== undefined && { E: youngsModulus }),
    ...(density !== undefined && { rho: density }),
    ...(G !== undefined && { G }),
  };
}

/** Characteristic values lambda_n for cantilever beam (first 3 modes) */
const CANTILEVER_LAMBDA = [1.875104, 4.694091, 7.854757];

/** Simply supported beam: lambda_n = n x pi */
const simplySuportedLambda = (n: number): number => n * Math.PI;

/**
 * Calculate natural frequencies for various vibration systems.
 *
 * @formula springMass: f = (1 / 2π) √(k / m)
 * @formula cantilever / simplySupported (transverse beam bending): f_n = (λ_n² / 2πL²) √(EI / ρA),
 *   where λ_n is the mode's dimensionless characteristic value — the roots of the cantilever's
 *   own transcendental frequency equation for cantilever (λ_1..λ_3 = 1.875104, 4.694091,
 *   7.854757), or nπ for simply supported (pinned-pinned)
 * @formula shaftDisk (torsional, single lumped disk on a shaft): f = (1 / 2π) √(GJ / (L·I_p)),
 *   where I_p = (1/2) · m_disk · r_disk² is the disk's polar mass moment of inertia
 * @reference Blevins, R.D., "Formulas for Dynamics, Acoustics and Vibration", Wiley, 2016
 *   (successor to "Formulas for Natural Frequency and Mode Shape", 1979) — Euler-Bernoulli beam
 *   theory tables for the cantilever/simply-supported characteristic values and mode shapes used
 *   here. Rao, S.S., "Mechanical Vibrations" — spring-mass single-DOF and lumped-disk torsional
 *   shaft formulas, the standard textbook derivations for both.
 * @units input geometry/diskRadius in mm, length in mm, springConstant in N/m, mass/diskMass in
 *   kg, youngsModulus/shearModulus in GPa, density in kg/m³; output frequency in Hz,
 *   angularFrequency in rad/s, period in s, momentOfInertia/polarMomentOfInertia in mm⁴,
 *   crossSectionalArea in mm²
 * @throws RangeError if a required geometry or system parameter is not positive,
 *   if a custom youngsModulus, density or shearModulus is given and not positive,
 *   if a custom material lacks youngsModulus or density for a beam, or both shearModulus and
 *   youngsModulus for a shaft,
 *   or if innerDiameter is not less than outerDiameter for a hollow section
 */
export function vibration(input: VibrationInput): VibrationResult {
  requireFinite('vibration', input);
  const { system, material } = input;

  // Custom material properties enter square roots (√(E·I/ρ·A), √(G·J/…)).
  if (material === 'custom') {
    for (const [name, value] of [
      ['youngsModulus', input.youngsModulus],
      ['density', input.density],
      ['shearModulus', input.shearModulus],
    ] as const) {
      if (value !== undefined && !(value > 0)) {
        throw inputRangeError(`${name} must be greater than 0`, {
          code: 'parameter_out_of_range', parameter: name, exclusive_min: 0, got: value,
        });
      }
    }
  }

  // Get material properties
  const materialProps: Partial<MaterialVibrationProps> = material === 'custom'
    ? customProperties(input)
    : { ...VIBRATION_MATERIALS[material] };

  // Spring-mass system (simple case)
  if (system === 'springMass') {
    const k = input.springConstant ?? 0;
    const m = input.mass ?? 0;
    if (k <= 0) {
      throw inputRangeError('springConstant must be greater than 0', {
        code: 'parameter_out_of_range', parameter: 'springConstant', exclusive_min: 0, got: k,
      });
    }
    if (m <= 0) {
      throw inputRangeError('mass must be greater than 0', {
        code: 'parameter_out_of_range', parameter: 'mass', exclusive_min: 0, got: m,
      });
    }
    const omega = Math.sqrt(k / m);
    const freq = omega / (2 * Math.PI);
    return {
      frequencies: [{
        mode: 1,
        frequency: roundTo(freq, 2),
        angularFrequency: roundTo(omega, 2),
        period: roundTo(1 / freq, 4),
      }],
      momentOfInertia: 0,
      crossSectionalArea: 0,
      materialProps,
    };
  }

  // Beam systems need geometry
  const L = input.length ?? 0; // mm
  if (L <= 0) {
    throw inputRangeError('length must be greater than 0', {
      code: 'parameter_out_of_range', parameter: 'length', exclusive_min: 0, got: L,
    });
  }

  // Calculate cross-sectional properties
  let I = 0; // mm4 (second moment of area)
  let A = 0; // mm2 (cross-sectional area)
  let J = 0; // mm4 (polar moment of inertia for torsion)

  const crossSection = input.crossSection ?? 'rectangular';

  switch (crossSection) {
    case 'rectangular': {
      const w = input.width ?? 0;
      const h = input.height ?? 0;
      if (w <= 0) {
        throw inputRangeError('width must be greater than 0', {
          code: 'parameter_out_of_range', parameter: 'width', exclusive_min: 0, got: w,
        });
      }
      if (h <= 0) {
        throw inputRangeError('height must be greater than 0', {
          code: 'parameter_out_of_range', parameter: 'height', exclusive_min: 0, got: h,
        });
      }
      I = (w * Math.pow(h, 3)) / 12;
      A = w * h;
      // Torsional constant for rectangle (approximate)
      const a = Math.max(w, h) / 2;
      const b = Math.min(w, h) / 2;
      J = a * Math.pow(b, 3) * (16 / 3 - 3.36 * (b / a) * (1 - Math.pow(b / a, 4) / 12));
      break;
    }
    case 'circular': {
      const d = input.diameter ?? 0;
      if (d <= 0) {
        throw inputRangeError('diameter must be greater than 0', {
          code: 'parameter_out_of_range', parameter: 'diameter', exclusive_min: 0, got: d,
        });
      }
      I = (Math.PI * Math.pow(d, 4)) / 64;
      A = (Math.PI * Math.pow(d, 2)) / 4;
      J = (Math.PI * Math.pow(d, 4)) / 32;
      break;
    }
    case 'hollow': {
      const Do = input.outerDiameter ?? 0;
      const Di = input.innerDiameter ?? 0;
      if (Do <= 0) {
        throw inputRangeError('outerDiameter must be greater than 0', {
          code: 'parameter_out_of_range', parameter: 'outerDiameter', exclusive_min: 0, got: Do,
        });
      }
      if (Di <= 0) {
        throw inputRangeError('innerDiameter must be greater than 0', {
          code: 'parameter_out_of_range', parameter: 'innerDiameter', exclusive_min: 0, got: Di,
        });
      }
      if (Di >= Do) {
        throw inputRangeError('innerDiameter must be less than outerDiameter', {
          code: 'parameter_out_of_range', parameter: 'innerDiameter', exclusive_max: Do, bound_by: ['outerDiameter'], got: Di,
        });
      }
      I = (Math.PI / 64) * (Math.pow(Do, 4) - Math.pow(Di, 4));
      A = (Math.PI / 4) * (Math.pow(Do, 2) - Math.pow(Di, 2));
      J = (Math.PI / 32) * (Math.pow(Do, 4) - Math.pow(Di, 4));
      break;
    }
  }

  // Convert units for calculation
  // E: GPa -> Pa = 10^9, L: mm -> m = 10^-3, I: mm4 -> m4 = 10^-12, A: mm2 -> m2 = 10^-6
  const L_m = L / 1000;
  const I_m4 = I * 1e-12;
  const A_m2 = A * 1e-6;
  const J_m4 = J * 1e-12;

  const frequencies: FrequencyMode[] = [];

  if (system === 'shaftDisk') {
    // Torsional vibration: fn = (1/2pi) x sqrt(GJ/LIp)
    // Ip = mass moment of inertia of disk = (1/2) x m x r^2
    const diskMass = input.diskMass ?? 0;
    const diskRadius = (input.diskRadius ?? 0) / 1000; // mm -> m
    if (diskMass <= 0) {
      throw inputRangeError('diskMass must be greater than 0', {
        code: 'parameter_out_of_range', parameter: 'diskMass', exclusive_min: 0, got: diskMass,
      });
    }
    if (diskRadius <= 0) {
      throw inputRangeError('diskRadius must be greater than 0', {
        code: 'parameter_out_of_range', parameter: 'diskRadius', exclusive_min: 0, got: input.diskRadius ?? 0,
      });
    }
    const G_Pa = (materialProps.G ?? NaN) * 1e9; // customProperties() has required it
    const Ip = 0.5 * diskMass * Math.pow(diskRadius, 2); // kg-m2
    const omega = Math.sqrt((G_Pa * J_m4) / (L_m * Ip));
    const freq = omega / (2 * Math.PI);
    frequencies.push({
      mode: 1,
      frequency: roundTo(freq, 2),
      angularFrequency: roundTo(omega, 2),
      period: roundTo(1 / freq, 4),
    });
  } else {
    // Transverse beam vibration
    // fn = (lambda_n^2 / 2piL^2) x sqrt(EI / rhoA)
    const E_Pa = (materialProps.E ?? NaN) * 1e9; // customProperties() has required both
    const factor = Math.sqrt((E_Pa * I_m4) / ((materialProps.rho ?? NaN) * A_m2));
    const lambdas = system === 'cantilever'
      ? CANTILEVER_LAMBDA
      : [1, 2, 3].map(simplySuportedLambda);

    for (let i = 0; i < lambdas.length; i++) {
      const lambda = lambdas[i];
      const omega = (Math.pow(lambda, 2) / Math.pow(L_m, 2)) * factor;
      const freq = omega / (2 * Math.PI);
      frequencies.push({
        mode: i + 1,
        frequency: roundTo(freq, 2),
        angularFrequency: roundTo(omega, 2),
        period: roundTo(1 / freq, 4),
      });
    }
  }

  return {
    frequencies,
    momentOfInertia: roundTo(I, 2),
    ...(system === 'shaftDisk' ? { polarMomentOfInertia: roundTo(J, 2) } : {}),
    crossSectionalArea: roundTo(A, 2),
    materialProps,
  };
}
