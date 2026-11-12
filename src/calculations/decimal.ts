/**
 * Exact decimal arithmetic for nutrition values.
 *
 * Values travel as decimal strings ("12.345"), never as binary floats, so 0.1 + 0.2 is exactly 0.3 and the same
 * inputs give the same answer on the phone, on the server and in Postgres NUMERIC. Internally a value is a BigInt
 * scaled by 10^SCALE; only `round` and `toDisplay` ever lose digits, and only by the rule they are asked for.
 */

export const SCALE = 9;
const N0 = BigInt(0);
const N1 = BigInt(1);
const N2 = BigInt(2);
const N10 = BigInt(10);
const UNIT = N10 ** BigInt(SCALE);

export type DecimalString = string;

export class Decimal {
  private constructor(private readonly units: bigint) {}

  static readonly ZERO = new Decimal(N0);
  static readonly HUNDRED = Decimal.from("100");

  /** Accepts decimal strings ("1.5", "-0.25", "7"), finite numbers (via their shortest decimal text) and Decimals. */
  static from(value: Decimal | DecimalString | number): Decimal {
    if (value instanceof Decimal) return value;
    const text = typeof value === "number" ? numberText(value) : value.trim();
    const match = /^([+-])?(\d*)(?:\.(\d*))?$/.exec(text);
    if (!match || (match[2] === "" && (match[3] ?? "") === "")) throw new RangeError(`Not a decimal: "${text}"`);
    const sign = match[1] === "-" ? -N1 : N1;
    const whole = match[2] || "0";
    let fraction = match[3] ?? "";
    if (fraction.length > SCALE) {
      // Beyond our precision: round half up on the discarded digits so parsing is deterministic.
      const extra = fraction.slice(SCALE);
      fraction = fraction.slice(0, SCALE);
      const bump = extra[0] >= "5" ? N1 : N0;
      return new Decimal(sign * (BigInt(whole) * UNIT + BigInt(fraction.padEnd(SCALE, "0")) + bump));
    }
    return new Decimal(sign * (BigInt(whole) * UNIT + BigInt(fraction.padEnd(SCALE, "0"))));
  }

  /** Returns null instead of throwing for text that is not a number. */
  static parse(value: unknown): Decimal | null {
    if (value instanceof Decimal) return value;
    if (typeof value === "number") return Number.isFinite(value) ? Decimal.from(value) : null;
    if (typeof value !== "string") return null;
    try {
      return Decimal.from(value);
    } catch {
      return null;
    }
  }

  add(other: Decimal | DecimalString | number): Decimal {
    return new Decimal(this.units + Decimal.from(other).units);
  }

  sub(other: Decimal | DecimalString | number): Decimal {
    return new Decimal(this.units - Decimal.from(other).units);
  }

  mul(other: Decimal | DecimalString | number): Decimal {
    return new Decimal(divRoundHalfUp(this.units * Decimal.from(other).units, UNIT));
  }

  div(other: Decimal | DecimalString | number): Decimal {
    const divisor = Decimal.from(other).units;
    if (divisor === N0) throw new RangeError("Division by zero");
    return new Decimal(divRoundHalfUp(this.units * UNIT, divisor));
  }

  /** Rounds half away from zero to `places` decimal places (0–SCALE). */
  round(places: number): Decimal {
    if (!Number.isInteger(places) || places < 0 || places > SCALE) throw new RangeError(`places must be 0..${SCALE}`);
    const step = N10 ** BigInt(SCALE - places);
    return new Decimal(divRoundHalfUp(this.units, step) * step);
  }

  isZero(): boolean {
    return this.units === N0;
  }

  isNegative(): boolean {
    return this.units < N0;
  }

  compare(other: Decimal | DecimalString | number): -1 | 0 | 1 {
    const b = Decimal.from(other).units;
    return this.units < b ? -1 : this.units > b ? 1 : 0;
  }

  equals(other: Decimal | DecimalString | number): boolean {
    return this.compare(other) === 0;
  }

  /** Canonical text: no exponent, no trailing zeros, "-0" never appears. */
  toString(): DecimalString {
    const negative = this.units < N0;
    const abs = negative ? -this.units : this.units;
    const whole = abs / UNIT;
    const fraction = (abs % UNIT).toString().padStart(SCALE, "0").replace(/0+$/, "");
    const text = fraction ? `${whole}.${fraction}` : `${whole}`;
    return negative && abs !== N0 ? `-${text}` : text;
  }

  /** Fixed text with exactly `places` decimals, for display or NUMERIC(…, places) columns. */
  toFixed(places: number): string {
    const rounded = this.round(places);
    const negative = rounded.units < N0;
    const abs = negative ? -rounded.units : rounded.units;
    const whole = abs / UNIT;
    const fraction = (abs % UNIT).toString().padStart(SCALE, "0").slice(0, places);
    const text = places ? `${whole}.${fraction}` : `${whole}`;
    return negative && abs !== N0 ? `-${text}` : text;
  }

  /** Only for charts and arithmetic that already lives in floats (the existing app). Never store this. */
  toNumber(): number {
    return Number(this.toString());
  }
}

function divRoundHalfUp(numerator: bigint, divisor: bigint): bigint {
  const negative = (numerator < N0) !== (divisor < N0);
  const n = numerator < N0 ? -numerator : numerator;
  const d = divisor < N0 ? -divisor : divisor;
  const quotient = n / d;
  const remainder = n % d;
  const rounded = remainder * N2 >= d ? quotient + N1 : quotient;
  return negative ? -rounded : rounded;
}

function numberText(value: number): string {
  if (!Number.isFinite(value)) throw new RangeError(`Not a finite number: ${value}`);
  const text = String(value);
  if (!/e/i.test(text)) return text;
  // Expand exponent notation (1e-7, 1.5e21) into plain digits.
  const [mantissa, exp] = text.toLowerCase().split("e");
  const power = Number(exp);
  const negative = mantissa.startsWith("-");
  const digits = mantissa.replace("-", "").replace(".", "");
  const pointAt = (mantissa.replace("-", "").split(".")[0] ?? "").length + power;
  let plain: string;
  if (pointAt <= 0) plain = `0.${"0".repeat(-pointAt)}${digits}`;
  else if (pointAt >= digits.length) plain = digits + "0".repeat(pointAt - digits.length);
  else plain = `${digits.slice(0, pointAt)}.${digits.slice(pointAt)}`;
  return negative ? `-${plain}` : plain;
}

export const dec = Decimal.from;
