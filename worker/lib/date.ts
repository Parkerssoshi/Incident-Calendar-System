const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;
const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_DATETIME_REGEX =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(?:Z|([+-])(\d{2}):(\d{2}))$/i;

/**
 * Parse and normalize an ISO-8601 datetime string into canonical UTC ISO format.
 * Requires an explicit timezone offset (`Z` or `+-HH:MM`) or valid date-only `YYYY-MM-DD`
 * (interpreted as Bangkok midnight `00:00:00+07:00`).
 */
export function normalizeIsoTimestamp(raw: unknown): string | null {
  if (typeof raw !== "string") {
    return null;
  }
  const value = raw.trim();
  if (!value) {
    return null;
  }

  const dateOnlyMatch = DATE_ONLY_REGEX.exec(value);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    if (!isValidCalendarDate(year, month, day)) {
      return null;
    }
    return new Date(Date.UTC(year, month - 1, day, -7, 0, 0, 0)).toISOString();
  }

  const dtMatch = ISO_DATETIME_REGEX.exec(value);
  if (!dtMatch) {
    return null;
  }

  const year = Number(dtMatch[1]);
  const month = Number(dtMatch[2]);
  const day = Number(dtMatch[3]);
  const hour = Number(dtMatch[4]);
  const minute = Number(dtMatch[5]);
  const second = dtMatch[6] !== undefined ? Number(dtMatch[6]) : 0;

  if (
    !isValidCalendarDate(year, month, day) ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59 ||
    second < 0 ||
    second > 59
  ) {
    return null;
  }

  if (dtMatch[7] !== undefined) {
    const offsetHour = Number(dtMatch[8]);
    const offsetMinute = Number(dtMatch[9]);
    if (
      offsetHour < 0 ||
      offsetHour > 23 ||
      offsetMinute < 0 ||
      offsetMinute > 59
    ) {
      return null;
    }
  }

  const parsedMs = Date.parse(value);
  if (!Number.isFinite(parsedMs)) {
    return null;
  }
  return new Date(parsedMs).toISOString();
}

/**
 * Parse a `from` filter query value (`YYYY-MM-DD` or ISO datetime with timezone).
 * `YYYY-MM-DD` resolves to start of day in Asia/Bangkok (`00:00:00.000+07:00`).
 */
export function parseFromFilter(raw: string): string | null {
  return normalizeIsoTimestamp(raw);
}

/**
 * Parse a `to` filter query value (`YYYY-MM-DD` or ISO datetime with timezone).
 * `YYYY-MM-DD` resolves to inclusive end of day in Asia/Bangkok (`23:59:59.999+07:00`).
 */
export function parseToFilter(raw: string): string | null {
  const value = raw.trim();
  const dateOnlyMatch = DATE_ONLY_REGEX.exec(value);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    if (!isValidCalendarDate(year, month, day)) {
      return null;
    }
    return new Date(
      Date.UTC(year, month - 1, day + 1, -7, 0, 0, -1)
    ).toISOString();
  }
  return normalizeIsoTimestamp(value);
}

/**
 * Return half-open `[startIso, endIso)` UTC bounds corresponding to a calendar year
 * (and optional 1-based month) in the `Asia/Bangkok` (UTC+7) timezone.
 */
export function getBangkokYearMonthBounds(
  year: number,
  month?: number
): { startIso: string; endIso: string } {
  if (month !== undefined) {
    const startMs = Date.UTC(year, month - 1, 1, -7, 0, 0, 0);
    const endMs = Date.UTC(year, month, 1, -7, 0, 0, 0);
    return {
      startIso: new Date(startMs).toISOString(),
      endIso: new Date(endMs).toISOString(),
    };
  }
  const startMs = Date.UTC(year, 0, 1, -7, 0, 0, 0);
  const endMs = Date.UTC(year + 1, 0, 1, -7, 0, 0, 0);
  return {
    startIso: new Date(startMs).toISOString(),
    endIso: new Date(endMs).toISOString(),
  };
}

/**
 * Convert a UTC ISO timestamp to its calendar year, 1-based month, and day in `Asia/Bangkok`.
 */
export function getBangkokYearAndMonth(isoTimestamp: string): {
  year: number;
  month: number;
  day: number;
} {
  const ms = Date.parse(isoTimestamp);
  const bangkokDate = new Date(ms + BANGKOK_OFFSET_MS);
  return {
    year: bangkokDate.getUTCFullYear(),
    month: bangkokDate.getUTCMonth() + 1,
    day: bangkokDate.getUTCDate(),
  };
}

/**
 * Compute incident duration in whole minutes (`null` if unresolved, `-1` if invalid ordering).
 */
export function computeDurationMinutes(
  occurredAtIso: string,
  resolvedAtIso: string | null
): number | null {
  if (resolvedAtIso === null) {
    return null;
  }
  const diffMs = Date.parse(resolvedAtIso) - Date.parse(occurredAtIso);
  if (!Number.isFinite(diffMs) || diffMs < 0) {
    return -1;
  }
  return Math.round(diffMs / 60_000);
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1970 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}
