export type DecimalString = string;

interface ParsedDecimal {
  coefficient: bigint;
  scale: number;
}

const DECIMAL_PATTERN = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;

function powerOfTen(exponent: number): bigint {
  return 10n ** BigInt(exponent);
}

function parseDecimal(value: DecimalString): ParsedDecimal {
  if (!DECIMAL_PATTERN.test(value)) {
    throw new Error(`Invalid decimal value: ${value}`);
  }

  const negative = value.startsWith("-");
  const unsigned = negative ? value.slice(1) : value;
  const [whole = "0", fraction = ""] = unsigned.split(".");
  const digits = `${whole}${fraction}`;
  const coefficient = BigInt(digits) * (negative ? -1n : 1n);

  return { coefficient, scale: fraction.length };
}

function formatDecimal({ coefficient, scale }: ParsedDecimal): DecimalString {
  if (coefficient === 0n) {
    return "0";
  }

  const negative = coefficient < 0n;
  let digits = (negative ? -coefficient : coefficient).toString();

  if (scale > 0) {
    digits = digits.padStart(scale + 1, "0");
    const splitAt = digits.length - scale;
    const whole = digits.slice(0, splitAt);
    const fraction = digits.slice(splitAt).replace(/0+$/, "");
    digits = fraction.length > 0 ? `${whole}.${fraction}` : whole;
  }

  return negative ? `-${digits}` : digits;
}

function align(a: ParsedDecimal, b: ParsedDecimal): [bigint, bigint, number] {
  const scale = Math.max(a.scale, b.scale);
  const left = a.coefficient * powerOfTen(scale - a.scale);
  const right = b.coefficient * powerOfTen(scale - b.scale);
  return [left, right, scale];
}

export function normalizeDecimal(value: DecimalString): DecimalString {
  return formatDecimal(parseDecimal(value));
}

export function addDecimals(a: DecimalString, b: DecimalString): DecimalString {
  const [left, right, scale] = align(parseDecimal(a), parseDecimal(b));
  return formatDecimal({ coefficient: left + right, scale });
}

export function subtractDecimals(a: DecimalString, b: DecimalString): DecimalString {
  const [left, right, scale] = align(parseDecimal(a), parseDecimal(b));
  return formatDecimal({ coefficient: left - right, scale });
}

export function multiplyDecimals(a: DecimalString, b: DecimalString): DecimalString {
  const left = parseDecimal(a);
  const right = parseDecimal(b);
  return formatDecimal({ coefficient: left.coefficient * right.coefficient, scale: left.scale + right.scale });
}

export function negateDecimal(value: DecimalString): DecimalString {
  const parsed = parseDecimal(value);
  return formatDecimal({ coefficient: -parsed.coefficient, scale: parsed.scale });
}

export function compareDecimals(a: DecimalString, b: DecimalString): -1 | 0 | 1 {
  const [left, right] = align(parseDecimal(a), parseDecimal(b));
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

export function isNonNegativeDecimal(value: DecimalString): boolean {
  return compareDecimals(value, "0") >= 0;
}
