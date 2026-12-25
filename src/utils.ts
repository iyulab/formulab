import { inputRangeError } from './errors.js';

/**
 * Round a number to the specified number of decimal places
 *
 * Uses sign-aware epsilon correction to handle floating-point precision
 * issues for both positive and negative numbers.
 * Example: roundTo(0.615, 2) → 0.62, roundTo(-2.555, 2) → -2.56
 *
 * @param value - The number to round
 * @param decimals - Number of decimal places (default: 2)
 * @returns Rounded number, or the original value if NaN/Infinity
 */
export function roundTo(value: number, decimals: number = 2): number {
  if (!Number.isFinite(value)) {
    return value;
  }
  const factor = Math.pow(10, decimals);
  // Sign-aware epsilon correction for floating-point precision
  const sign = Math.sign(value) || 1;
  return Math.round((value + sign * Number.EPSILON) * factor) / factor;
}

/**
 * Round a value whose unit the caller chooses (a length in mm or in m) for output.
 *
 * A fixed number of decimals is only right for one unit: four decimals keep 0.0183 mm and turn the same
 * 0.0000183 m into 0. This keeps at least `decimals` places and, when the data are finer than that, as many
 * as five significant digits of `scale` need. For output only - compare unrounded values.
 *
 * @param value - The number to round
 * @param scale - The size that must stay visible in the same unit, usually the spread of the data
 * @param decimals - Fewest decimal places (default: 4)
 * @returns Rounded number
 */
export function roundToScale(value: number, scale: number, decimals: number = 4): number {
  const size = Math.abs(scale);
  if (!Number.isFinite(value) || !Number.isFinite(size) || size === 0) return roundTo(value, decimals);
  const places = 4 - Math.floor(Math.log10(size));
  return places <= decimals ? roundTo(value, decimals) : Number(value.toFixed(Math.min(places, 100)));
}

/**
 * Whether a value lies outside limits, ignoring floating-point noise.
 *
 * The allowance is relative to the numbers compared, so the answer is the same in every unit. Without it,
 * identical readings fall outside their own zero-width limits by the last bit of their mean.
 *
 * @param value - The value to judge
 * @param lower - Lower limit, or null for none
 * @param upper - Upper limit, or null for none
 * @param magnitude - Size of the data the value was computed from, when larger (a range of readings near 1000)
 * @returns true when the value is below `lower` or above `upper`
 */
export function isOutside(value: number, lower: number | null, upper: number | null, magnitude: number = 0): boolean {
  const noise = 1e-12 * Math.max(Math.abs(magnitude), Math.abs(value), Math.abs(lower ?? 0), Math.abs(upper ?? 0));
  return (lower !== null && value < lower - noise) || (upper !== null && value > upper + noise);
}

/**
 * Refuse any non-finite number anywhere in a function's input — the library-wide input contract.
 *
 * A guard written `x <= 0` lets NaN through (every comparison with NaN is false), and the formula then
 * returns `null` outputs beside a confident verdict. Checking each field by hand left 99 functions open
 * to it (2026-10 execution audit; `check:nonfinite-inputs` keeps it closed); one walk at the entry point closes the
 * class. Nested objects and arrays are walked; strings, booleans, null and undefined are not numbers
 * and are left to the function's own validation.
 *
 * @param fn - The public function's name, for the message
 * @param input - The function's argument (or an object of its arguments)
 * @throws {RangeError} `code: 'value_not_finite'` when any number in `input` is NaN or ±Infinity
 */
export function requireFinite(fn: string, input: unknown): void {
  const bad = firstNonFinite(input, '');
  if (bad !== null) {
    throw inputRangeError(`${fn}: ${bad.path || 'input'} must be a finite number (got ${bad.value})`, {
      code: 'value_not_finite',
      parameter: bad.path || 'input',
      got: bad.value,
    });
  }
}

function firstNonFinite(value: unknown, path: string): { path: string; value: number } | null {
  if (typeof value === 'number') return Number.isFinite(value) ? null : { path, value };
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const bad = firstNonFinite(value[i], `${path}[${i}]`);
      if (bad) return bad;
    }
    return null;
  }
  if (value !== null && typeof value === 'object') {
    for (const [key, v] of Object.entries(value)) {
      const bad = firstNonFinite(v, path ? `${path}.${key}` : key);
      if (bad) return bad;
    }
  }
  return null;
}
