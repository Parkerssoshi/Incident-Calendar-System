const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;
const DATE_KEY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATETIME_LOCAL_REGEX = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

export const THAI_MONTHS = [
  "มกราคม",
  "กุมภาพันธ์",
  "มีนาคม",
  "เมษายน",
  "พฤษภาคม",
  "มิถุนายน",
  "กรกฎาคม",
  "สิงหาคม",
  "กันยายน",
  "ตุลาคม",
  "พฤศจิกายน",
  "ธันวาคม",
] as const;

export const THAI_MONTHS_SHORT = [
  "ม.ค.",
  "ก.พ.",
  "มี.ค.",
  "เม.ย.",
  "พ.ค.",
  "มิ.ย.",
  "ก.ค.",
  "ส.ค.",
  "ก.ย.",
  "ต.ค.",
  "พ.ย.",
  "ธ.ค.",
] as const;

export const THAI_WEEKDAYS_SHORT = [
  "อา.",
  "จ.",
  "อ.",
  "พ.",
  "พฤ.",
  "ศ.",
  "ส.",
] as const;

export const THAI_WEEKDAYS_MIN = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"] as const;

export interface BangkokParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  dateKey: string;
}

export interface CalendarGridCell {
  dateKey: string;
  year: number;
  month: number;
  day: number;
  isCurrentMonth: boolean;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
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

/**
 * Extract date/time parts of an ISO timestamp strictly in `Asia/Bangkok` (UTC+7).
 */
export function getBangkokParts(iso: string): BangkokParts {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) {
    throw new Error(`Invalid ISO timestamp: ${iso}`);
  }
  const bangkok = new Date(ms + BANGKOK_OFFSET_MS);
  const year = bangkok.getUTCFullYear();
  const month = bangkok.getUTCMonth() + 1;
  const day = bangkok.getUTCDate();
  const hour = bangkok.getUTCHours();
  const minute = bangkok.getUTCMinutes();
  return {
    year,
    month,
    day,
    hour,
    minute,
    dateKey: `${year}-${pad2(month)}-${pad2(day)}`,
  };
}

/**
 * Convert an ISO-8601 timestamp to a `"YYYY-MM-DD"` key in `Asia/Bangkok`.
 */
export function toBangkokDateKey(iso: string): string {
  return getBangkokParts(iso).dateKey;
}

/**
 * Convert an ISO-8601 timestamp to `"YYYY-MM-DDTHH:mm"` for `<input type="datetime-local">` in `Asia/Bangkok`.
 */
export function toBangkokDatetimeLocal(iso: string): string {
  const parts = getBangkokParts(iso);
  return `${parts.dateKey}T${pad2(parts.hour)}:${pad2(parts.minute)}`;
}

/**
 * Convert a `"YYYY-MM-DDTHH:mm"` string entered in Bangkok time into `"YYYY-MM-DDTHH:mm:00+07:00"`.
 */
export function fromBangkokDatetimeLocal(localStr: string): string | null {
  const trimmed = localStr.trim();
  const match = DATETIME_LOCAL_REGEX.exec(trimmed);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  if (
    !isValidCalendarDate(year, month, day) ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }
  return `${year}-${pad2(month)}-${pad2(day)}T${pad2(hour)}:${pad2(minute)}:00+07:00`;
}

/**
 * Return today's calendar year, 1-based month, day, and `dateKey` in `Asia/Bangkok`.
 */
export function getBangkokToday(): {
  year: number;
  month: number;
  day: number;
  dateKey: string;
} {
  const parts = getBangkokParts(new Date().toISOString());
  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    dateKey: parts.dateKey,
  };
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function getWeekdayIndex(year: number, month: number, day: number): number {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function formatDateKey(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function parseDateKey(
  dateKey: string
): { year: number; month: number; day: number } | null {
  const match = DATE_KEY_REGEX.exec(dateKey.trim());
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!isValidCalendarDate(year, month, day)) {
    return null;
  }
  return { year, month, day };
}

export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const parsed = parseDateKey(dateKey);
  if (!parsed) {
    throw new Error(`Invalid dateKey: ${dateKey}`);
  }
  const d = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day + deltaDays));
  return formatDateKey(
    d.getUTCFullYear(),
    d.getUTCMonth() + 1,
    d.getUTCDate()
  );
}

/**
 * Build a 7-column calendar matrix (5 or 6 weeks) for a given Bangkok month.
 */
export function buildMonthCalendarGrid(
  year: number,
  month: number
): CalendarGridCell[] {
  const firstWeekday = getWeekdayIndex(year, month, 1);
  const daysInMonth = getDaysInMonth(year, month);
  const totalSlots = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;

  const cells: CalendarGridCell[] = [];
  for (let i = 0; i < totalSlots; i++) {
    const offset = i - firstWeekday;
    const d = new Date(Date.UTC(year, month - 1, 1 + offset));
    const cellYear = d.getUTCFullYear();
    const cellMonth = d.getUTCMonth() + 1;
    const cellDay = d.getUTCDate();
    cells.push({
      dateKey: formatDateKey(cellYear, cellMonth, cellDay),
      year: cellYear,
      month: cellMonth,
      day: cellDay,
      isCurrentMonth: cellYear === year && cellMonth === month,
    });
  }
  return cells;
}

/**
 * Format a `dateKey` (`YYYY-MM-DD`) or ISO timestamp as e.g. `4 ธันวาคม 2026`.
 */
export function formatBangkokDateLong(dateKeyOrIso: string): string {
  const dateOnly = parseDateKey(dateKeyOrIso);
  if (dateOnly) {
    return `${dateOnly.day} ${THAI_MONTHS[dateOnly.month - 1]} ${dateOnly.year}`;
  }
  const parts = getBangkokParts(dateKeyOrIso);
  return `${parts.day} ${THAI_MONTHS[parts.month - 1]} ${parts.year}`;
}

/**
 * Format a `dateKey` or ISO timestamp as short Thai date e.g. `4 ธ.ค. 2026`.
 */
export function formatBangkokDateShort(dateKeyOrIso: string): string {
  const dateOnly = parseDateKey(dateKeyOrIso);
  if (dateOnly) {
    return `${dateOnly.day} ${THAI_MONTHS_SHORT[dateOnly.month - 1]} ${dateOnly.year}`;
  }
  const parts = getBangkokParts(dateKeyOrIso);
  return `${parts.day} ${THAI_MONTHS_SHORT[parts.month - 1]} ${parts.year}`;
}

/**
 * Format an ISO timestamp in Bangkok time as `4 ธ.ค. 2026 14:30 น.`.
 */
export function formatBangkokDateTime(iso: string | null): string {
  if (!iso) {
    return "—";
  }
  const parts = getBangkokParts(iso);
  return `${parts.day} ${THAI_MONTHS_SHORT[parts.month - 1]} ${parts.year} ${pad2(parts.hour)}:${pad2(parts.minute)} น.`;
}

/**
 * Format an ISO timestamp's clock time in Bangkok time as `14:30 น.`.
 */
export function formatBangkokTime(iso: string | null): string {
  if (!iso) {
    return "—";
  }
  const parts = getBangkokParts(iso);
  return `${pad2(parts.hour)}:${pad2(parts.minute)} น.`;
}

/**
 * Format duration minutes in clear readable Thai (e.g., `1 ชม. 25 นาที`, `45 นาที`, `< 1 นาที`).
 */
export function formatDurationThai(minutes: number | null): string {
  if (minutes === null || !Number.isFinite(minutes)) {
    return "—";
  }
  const rounded = Math.round(minutes);
  if (rounded <= 0) {
    return "< 1 นาที";
  }
  if (rounded < 60) {
    return `${rounded} นาที`;
  }
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (mins === 0) {
    return `${hours} ชม.`;
  }
  return `${hours} ชม. ${mins} นาที`;
}
