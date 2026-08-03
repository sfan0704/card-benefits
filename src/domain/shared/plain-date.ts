export type PlainDate = string;

export interface DateParts {
  year: number;
  month: number;
  day: number;
}

const PLAIN_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

export function daysInMonth(year: number, month: number): number {
  if (!Number.isInteger(year) || year < 1 || year > 9999) {
    throw new Error(`Invalid year: ${year}`);
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error(`Invalid month: ${month}`);
  }

  const lengths = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const length = lengths[month - 1];
  if (length === undefined) throw new Error(`Invalid month: ${month}`);
  return length;
}

export function parsePlainDate(value: PlainDate): DateParts {
  const match = PLAIN_DATE_PATTERN.exec(value);
  if (!match) {
    throw new Error(`Invalid plain date: ${value}`);
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const maxDay = daysInMonth(year, month);

  if (!Number.isInteger(day) || day < 1 || day > maxDay) {
    throw new Error(`Invalid plain date: ${value}`);
  }

  return { year, month, day };
}

export function formatPlainDate(parts: DateParts): PlainDate {
  const maxDay = daysInMonth(parts.year, parts.month);
  if (!Number.isInteger(parts.day) || parts.day < 1 || parts.day > maxDay) {
    throw new Error(`Invalid day: ${parts.day}`);
  }

  return `${parts.year.toString().padStart(4, "0")}-${parts.month.toString().padStart(2, "0")}-${parts.day.toString().padStart(2, "0")}`;
}

export function comparePlainDates(a: PlainDate, b: PlainDate): -1 | 0 | 1 {
  parsePlainDate(a);
  parsePlainDate(b);
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function clampedDate(year: number, month: number, preferredDay: number): PlainDate {
  if (!Number.isInteger(preferredDay) || preferredDay < 1 || preferredDay > 31) {
    throw new Error(`Invalid preferred day: ${preferredDay}`);
  }
  return formatPlainDate({ year, month, day: Math.min(preferredDay, daysInMonth(year, month)) });
}

export function monthSerial(year: number, month: number): number {
  daysInMonth(year, month);
  return year * 12 + (month - 1);
}

export function fromMonthSerial(serial: number, preferredDay = 1): PlainDate {
  if (!Number.isInteger(serial)) throw new Error(`Invalid month serial: ${serial}`);
  const year = Math.floor(serial / 12);
  const month = serial - year * 12 + 1;
  return clampedDate(year, month, preferredDay);
}

export function addMonths(date: PlainDate, months: number): PlainDate {
  if (!Number.isInteger(months)) throw new Error(`Invalid month delta: ${months}`);
  const parts = parsePlainDate(date);
  return fromMonthSerial(monthSerial(parts.year, parts.month) + months, parts.day);
}

export function addYears(date: PlainDate, years: number): PlainDate {
  if (!Number.isInteger(years)) throw new Error(`Invalid year delta: ${years}`);
  const parts = parsePlainDate(date);
  return clampedDate(parts.year + years, parts.month, parts.day);
}

function gregorianDaySerial(parts: DateParts): number {
  let year = parts.year;
  if (parts.month <= 2) year -= 1;
  const era = Math.floor(year / 400);
  const yearOfEra = year - era * 400;
  const adjustedMonth = parts.month + (parts.month > 2 ? -3 : 9);
  const dayOfYear = Math.floor((153 * adjustedMonth + 2) / 5) + parts.day - 1;
  const dayOfEra = yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
  return era * 146_097 + dayOfEra;
}

function datePartsFromGregorianDaySerial(serial: number): DateParts {
  if (!Number.isInteger(serial)) throw new Error(`Invalid day serial: ${serial}`);
  const era = Math.floor(serial / 146_097);
  const dayOfEra = serial - era * 146_097;
  const yearOfEra = Math.floor(
    (dayOfEra - Math.floor(dayOfEra / 1_460) + Math.floor(dayOfEra / 36_524) - Math.floor(dayOfEra / 146_096)) /
      365,
  );
  let year = yearOfEra + era * 400;
  const dayOfYear = dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
  const adjustedMonth = Math.floor((5 * dayOfYear + 2) / 153);
  const day = dayOfYear - Math.floor((153 * adjustedMonth + 2) / 5) + 1;
  const month = adjustedMonth + (adjustedMonth < 10 ? 3 : -9);
  if (month <= 2) year += 1;
  return { year, month, day };
}

export function addDays(date: PlainDate, days: number): PlainDate {
  if (!Number.isInteger(days)) throw new Error(`Invalid day delta: ${days}`);
  const parts = parsePlainDate(date);
  return formatPlainDate(datePartsFromGregorianDaySerial(gregorianDaySerial(parts) + days));
}

export function differenceInDays(later: PlainDate, earlier: PlainDate): number {
  const a = parsePlainDate(later);
  const b = parsePlainDate(earlier);
  return gregorianDaySerial(a) - gregorianDaySerial(b);
}
