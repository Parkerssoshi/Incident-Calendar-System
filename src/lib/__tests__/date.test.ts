import { describe, expect, it } from "vitest";
import type { IncidentRecord } from "../api";
import { buildIncidentsCsv, sanitizeCsvCell } from "../csv";
import {
  addDaysToDateKey,
  buildMonthCalendarGrid,
  formatBangkokDateTime,
  formatDurationThai,
  fromBangkokDatetimeLocal,
  toBangkokDateKey,
  toBangkokDatetimeLocal,
} from "../date";

describe("Asia/Bangkok date & calendar helpers", () => {
  it("converts UTC timestamps across midnight into Bangkok date keys", () => {
    // 2025-12-31T17:15:00Z == 2026-01-01 00:15:00+07:00
    expect(toBangkokDateKey("2025-12-31T17:15:00.000Z")).toBe("2026-01-01");
    // 2026-02-28T16:59:59Z == 2026-02-28 23:59:59+07:00
    expect(toBangkokDateKey("2026-02-28T16:59:59.000Z")).toBe("2026-02-28");
    // 2024 leap year Feb 29 in Bangkok
    expect(toBangkokDateKey("2024-02-28T17:00:00.000Z")).toBe("2024-02-29");
  });

  it("round-trips datetime-local values in Asia/Bangkok", () => {
    const iso = "2026-03-15T18:45:00.000Z"; // 2026-03-16 01:45 Bangkok
    const local = toBangkokDatetimeLocal(iso);
    expect(local).toBe("2026-03-16T01:45");

    const serialized = fromBangkokDatetimeLocal(local);
    expect(serialized).toBe("2026-03-16T01:45:00+07:00");
    expect(Date.parse(serialized!)).toBe(Date.parse(iso));

    // Reject impossible dates like Feb 30
    expect(fromBangkokDatetimeLocal("2026-02-30T10:00")).toBeNull();
  });

  it("builds accurate month calendar grids including leap years and day offsets", () => {
    const feb2024 = buildMonthCalendarGrid(2024, 2);
    expect(feb2024.filter((c) => c.isCurrentMonth)).toHaveLength(29);
    const feb2026 = buildMonthCalendarGrid(2026, 2);
    expect(feb2026.filter((c) => c.isCurrentMonth)).toHaveLength(28);

    expect(addDaysToDateKey("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysToDateKey("2026-01-01", -1)).toBe("2025-12-31");
  });

  it("formats Thai date-times and durations accurately", () => {
    expect(formatBangkokDateTime("2026-01-01T02:05:00+07:00")).toBe(
      "1 ม.ค. 2026 02:05 น."
    );
    expect(formatDurationThai(null)).toBe("—");
    expect(formatDurationThai(0)).toBe("< 1 นาที");
    expect(formatDurationThai(45)).toBe("45 นาที");
    expect(formatDurationThai(85)).toBe("1 ชม. 25 นาที");
    expect(formatDurationThai(120)).toBe("2 ชม.");
  });
});

describe("CSV export & formula injection protection", () => {
  it("neutralizes formula-injection prefixes and escapes quotes/newlines", () => {
    expect(sanitizeCsvCell("=SUM(A1:A10)")).toBe("'=SUM(A1:A10)");
    expect(sanitizeCsvCell("+cmd|' /C calc'!A0")).toBe("'+cmd|' /C calc'!A0");
    expect(sanitizeCsvCell("-1+1")).toBe("'-1+1");
    expect(sanitizeCsvCell("@SUM(1+1)")).toBe("'@SUM(1+1)");
    expect(sanitizeCsvCell("  =HYPERLINK(\"http://evil\")")).toBe(
      "\"'  =HYPERLINK(\"\"http://evil\"\")\""
    );
    expect(sanitizeCsvCell("Line 1\nLine \"2\", ok")).toBe(
      "\"Line 1\nLine \"\"2\"\", ok\""
    );
  });

  it("includes UTF-8 BOM and sanitized rows in buildIncidentsCsv", () => {
    const sample: IncidentRecord = {
      id: "inc-1",
      title: "=HYPERLINK(\"https://evil.example\")",
      system_id: "sys_iloan",
      system_name: "I-Loan",
      system_color: "#2563EB",
      severity: "critical",
      status: "resolved",
      occurred_at: "2026-05-01T03:00:00.000Z",
      resolved_at: "2026-05-01T04:15:00.000Z",
      duration_minutes: 75,
      description: "DB timeout, impact 10%",
      root_cause: "+malicious",
      resolution: "Restarted pool",
      created_by: "u-1",
      created_by_name: "Admin",
      created_by_email: "admin@example.com",
      updated_by: "u-1",
      updated_by_name: "Admin",
      created_at: "2026-05-01T03:05:00.000Z",
      updated_at: "2026-05-01T04:20:00.000Z",
    };

    const csv = buildIncidentsCsv([sample]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("'=HYPERLINK(");
    expect(csv).toContain("'+malicious");
    expect(csv).toContain("1 ชม. 15 นาที");
  });
});
