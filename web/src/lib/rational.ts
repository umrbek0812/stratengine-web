import Fraction from 'fraction.js';

const RATIONAL_REGEX = /^[+-]?(?:\d+\s*\/\s*[+-]?\d+|\d+(?:\.\d+)?|\.\d+)$/;

export function isValidRationalStr(raw: string): boolean {
  if (typeof raw !== 'string') return false;
  const s = raw.trim();
  if (!s || !RATIONAL_REGEX.test(s)) return false;
  if (s.includes('/')) {
    const parts = s.split('/');
    if (parts.length !== 2) return false;
    const den = BigInt(parts[1].trim());
    if (den === 0n) return false;
  }
  return true;
}

export function parseRational(val: string | number | Fraction): Fraction {
  if (val instanceof Fraction) return val;
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) {
      throw new Error(`Invalid non-finite numeric value: ${val}`);
    }
    return new Fraction(val);
  }
  if (typeof val !== 'string') {
    throw new Error(`Expected rational string, got ${typeof val}`);
  }
  const s = val.trim().replace(/\s+/g, '');
  if (!isValidRationalStr(s)) {
    throw new Error(`Invalid exact rational string: "${val}"`);
  }
  if (s.includes('/')) {
    const [numStr, denStr] = s.split('/');
    const num = BigInt(numStr);
    const den = BigInt(denStr);
    if (den === 0n) {
      throw new Error(`Division by zero in rational string: "${val}"`);
    }
    return new Fraction(num, den);
  }
  return new Fraction(s);
}

/**
 * Always emit improper rational strings ("8/5", "9/17", "-1/3", "0"),
 * never mixed fractions like "1 3/5".
 */
export function toExactString(f: Fraction): string {
  const str = f.toFraction(false);
  return str === '-0' ? '0' : str;
}

export function fracZero(): Fraction {
  return new Fraction(0);
}

export function fracOne(): Fraction {
  return new Fraction(1);
}

export function fracCmp(a: Fraction, b: Fraction): number {
  return a.compare(b);
}

export function fracGt(a: Fraction, b: Fraction): boolean {
  return a.compare(b) > 0;
}

export function fracGte(a: Fraction, b: Fraction): boolean {
  return a.compare(b) >= 0;
}

export function fracLt(a: Fraction, b: Fraction): boolean {
  return a.compare(b) < 0;
}

export function fracLte(a: Fraction, b: Fraction): boolean {
  return a.compare(b) <= 0;
}

export function fracEq(a: Fraction, b: Fraction): boolean {
  return a.equals(b);
}

export function fracToNumber(f: Fraction): number {
  return f.valueOf();
}

/**
 * Recover an exact Fraction from an LP floating-point result using
 * continued-fraction best rational approximation with denominator bound.
 */
export function rationalizeFloat(x: number, maxDen = 1_000_000, tol = 1e-9): Fraction {
  if (!Number.isFinite(x)) {
    throw new Error(`Cannot rationalize non-finite float: ${x}`);
  }
  if (Math.abs(x) < 1e-12) return new Fraction(0);
  if (Math.abs(x - Math.round(x)) < 1e-10) return new Fraction(Math.round(x));

  const sign = x < 0 ? -1n : 1n;
  const ax = Math.abs(x);

  let h0 = 0n;
  let h1 = 1n;
  let k0 = 1n;
  let k1 = 0n;
  let b = ax;
  const maxD = BigInt(maxDen);

  for (let i = 0; i < 64; i++) {
    const a = BigInt(Math.floor(b));
    const h2 = a * h1 + h0;
    const k2 = a * k1 + k0;
    if (k2 > maxD) break;
    h0 = h1;
    h1 = h2;
    k0 = k1;
    k1 = k2;
    const approx = Number(h1) / Number(k1);
    if (Math.abs(approx - ax) <= tol) {
      return new Fraction(sign * h1, k1);
    }
    const fracPart = b - Math.floor(b);
    if (fracPart < 1e-14) break;
    b = 1 / fracPart;
  }

  return new Fraction(sign * h1, k1);
}

export function formatFractionLatex(raw: string): string {
  try {
    const f = parseRational(raw);
    if (f.d === 1n) {
      return f.s < 0n ? `-${f.n.toString()}` : f.n.toString();
    }
    const sign = f.s < 0n ? '-' : '';
    return `${sign}\\frac{${f.n.toString()}}{${f.d.toString()}}`;
  } catch {
    return raw;
  }
}

export function sumFractions(values: Fraction[]): Fraction {
  return values.reduce((acc, v) => acc.add(v), new Fraction(0));
}

export function absFrac(f: Fraction): Fraction {
  return f.s < 0n ? f.neg() : f;
}
