import type { IncidentRecord } from "./api";
import { SEVERITY_META, STATUS_META } from "./badges";
import { formatBangkokDateTime, formatDurationThai } from "./date";

const FORMULA_TRIGGER_REGEX = /^[=+\-@\t\r]/;

/**
 * Neutralize spreadsheet formula injection (`=`, `+`, `-`, `@`, tab, CR)
 * and escape quotes/commas/newlines per RFC-4180.
 */
export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  let text = String(value);
  if (
    FORMULA_TRIGGER_REGEX.test(text) ||
    FORMULA_TRIGGER_REGEX.test(text.trimStart())
  ) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/**
 * Build a UTF-8 BOM CSV string from incident records suitable for Microsoft Excel.
 */
export function buildIncidentsCsv(incidents: IncidentRecord[]): string {
  const headers = [
    "ID",
    "หัวข้อปัญหา (Title)",
    "ระบบ (System)",
    "ระดับความสำคัญ (Severity)",
    "สถานะ (Status)",
    "เวลาเกิดเหตุ (Bangkok)",
    "เวลาแก้ไขเสร็จ (Bangkok)",
    "ระยะเวลา (นาที)",
    "ระยะเวลา (อ่านง่าย)",
    "รายละเอียด (Description)",
    "สาเหตุ (Root Cause)",
    "วิธีการแก้ไข (Resolution)",
    "ผู้บันทึก (Created By)",
  ];

  const rows = incidents.map((inc) =>
    [
      inc.id,
      inc.title,
      inc.system_name,
      SEVERITY_META[inc.severity].label,
      STATUS_META[inc.status].label,
      formatBangkokDateTime(inc.occurred_at),
      formatBangkokDateTime(inc.resolved_at),
      inc.duration_minutes ?? "",
      formatDurationThai(inc.duration_minutes),
      inc.description ?? "",
      inc.root_cause ?? "",
      inc.resolution ?? "",
      inc.created_by_name ?? inc.created_by_email ?? "",
    ]
      .map(sanitizeCsvCell)
      .join(",")
  );

  return `\uFEFF${headers.map(sanitizeCsvCell).join(",")}\r\n${rows.join("\r\n")}`;
}

/**
 * Trigger a browser CSV file download with UTF-8 BOM and formula-injection neutralization.
 */
export function exportIncidentsCsv(
  incidents: IncidentRecord[],
  filename: string
): void {
  const csv = buildIncidentsCsv(incidents);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
