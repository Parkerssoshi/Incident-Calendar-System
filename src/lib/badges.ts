import type { IncidentStatus, Severity, UserRole } from "./api";

export interface SeverityMeta {
  label: string;
  thaiLabel: string;
  dotClass: string;
  badgeClass: string;
  pillClass: string;
  heatmapClass: string;
  hex: string;
  rank: number;
}

export const SEVERITY_META: Record<Severity, SeverityMeta> = {
  critical: {
    label: "Critical",
    thaiLabel: "วิกฤต (Critical)",
    dotClass: "bg-red-600",
    badgeClass: "bg-red-50 text-red-700 border-red-200",
    pillClass: "bg-red-50 text-red-800 border-red-200 hover:bg-red-100",
    heatmapClass: "bg-red-600 text-white",
    hex: "#DC2626",
    rank: 4,
  },
  high: {
    label: "High",
    thaiLabel: "สูง (High)",
    dotClass: "bg-orange-500",
    badgeClass: "bg-orange-50 text-orange-700 border-orange-200",
    pillClass: "bg-orange-50 text-orange-800 border-orange-200 hover:bg-orange-100",
    heatmapClass: "bg-orange-500 text-white",
    hex: "#F97316",
    rank: 3,
  },
  medium: {
    label: "Medium",
    thaiLabel: "ปานกลาง (Medium)",
    dotClass: "bg-amber-400",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    pillClass: "bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100",
    heatmapClass: "bg-amber-400 text-slate-900",
    hex: "#F59E0B",
    rank: 2,
  },
  low: {
    label: "Low",
    thaiLabel: "ต่ำ (Low)",
    dotClass: "bg-sky-500",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
    pillClass: "bg-sky-50 text-sky-800 border-sky-200 hover:bg-sky-100",
    heatmapClass: "bg-sky-500 text-white",
    hex: "#0EA5E9",
    rank: 1,
  },
};

export interface StatusMeta {
  label: string;
  enLabel: string;
  badgeClass: string;
}

export const STATUS_META: Record<IncidentStatus, StatusMeta> = {
  investigating: {
    label: "กำลังตรวจสอบ",
    enLabel: "Investigating",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
  },
  mitigated: {
    label: "บรรเทาแล้ว",
    enLabel: "Mitigated",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
  resolved: {
    label: "แก้ไขเสร็จแล้ว",
    enLabel: "Resolved",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
};

export const ROLE_META: Record<
  UserRole,
  { label: string; description: string; badgeClass: string }
> = {
  admin: {
    label: "Admin",
    description: "จัดการผู้ใช้ ระบบ และ Incident ทั้งหมด",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  member: {
    label: "Member",
    description: "ดูปฏิทิน Dashboard และบันทึก/แก้ไข Incident",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
  },
  viewer: {
    label: "Viewer",
    description: "ดูปฏิทินและ Dashboard อย่างเดียว",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
  },
};

export function getHighestSeverity(severities: Severity[]): Severity | null {
  let highest: Severity | null = null;
  for (const sev of severities) {
    if (!highest || SEVERITY_META[sev].rank > SEVERITY_META[highest].rank) {
      highest = sev;
    }
  }
  return highest;
}
