import { useMemo } from "react";
import type { IncidentRecord } from "../../lib/api";
import { SEVERITY_META } from "../../lib/badges";
import {
  buildMonthCalendarGrid,
  THAI_WEEKDAYS_SHORT,
} from "../../lib/date";

interface MonthViewProps {
  year: number;
  month: number;
  incidentsByDate: Map<string, IncidentRecord[]>;
  todayDateKey: string;
  selectedDateKey: string | null;
  onSelectDay: (dateKey: string) => void;
}

export function MonthView({
  year,
  month,
  incidentsByDate,
  todayDateKey,
  selectedDateKey,
  onSelectDay,
}: MonthViewProps) {
  const cells = useMemo(() => buildMonthCalendarGrid(year, month), [year, month]);

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">
        {THAI_WEEKDAYS_SHORT.map((dayName, idx) => (
          <div
            key={dayName}
            className={`px-2 py-2.5 text-center text-xs font-semibold ${
              idx === 0 || idx === 6 ? "text-rose-600" : "text-slate-600"
            }`}
          >
            {dayName}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 divide-x divide-y divide-slate-200">
        {cells.map((cell) => {
          const dayIncidents = incidentsByDate.get(cell.dateKey) ?? [];
          const isToday = cell.dateKey === todayDateKey;
          const isSelected = cell.dateKey === selectedDateKey;
          const hasIncidents = dayIncidents.length > 0;
          const visibleItems = dayIncidents.slice(0, 3);
          const extraCount = dayIncidents.length - visibleItems.length;

          return (
            <button
              key={cell.dateKey}
              type="button"
              onClick={() => onSelectDay(cell.dateKey)}
              aria-label={`วันที่ ${cell.day} เดือน ${cell.month} ปี ${cell.year} (${dayIncidents.length} Incident)`}
              className={`group flex min-h-[112px] flex-col items-stretch p-2 text-left transition focus:z-10 ${
                !cell.isCurrentMonth
                  ? "bg-slate-50/70 text-slate-400 hover:bg-slate-100/70"
                  : hasIncidents
                    ? "bg-white hover:bg-blue-50/40"
                    : "bg-white hover:bg-slate-50"
              } ${isSelected ? "ring-2 ring-inset ring-blue-500 bg-blue-50/30" : ""}`}
            >
              <div className="mb-1.5 flex items-center justify-between gap-1">
                <span
                  className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-xs font-semibold ${
                    isToday
                      ? "bg-blue-600 text-white"
                      : cell.isCurrentMonth
                        ? "text-slate-800"
                        : "text-slate-400"
                  }`}
                >
                  {cell.day}
                </span>

                {hasIncidents && (
                  <span className="inline-flex items-center rounded-full bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {dayIncidents.length}
                  </span>
                )}
              </div>

              <div className="flex flex-1 flex-col gap-1 overflow-hidden">
                {visibleItems.map((inc) => {
                  const sevMeta = SEVERITY_META[inc.severity];
                  return (
                    <div
                      key={inc.id}
                      className={`flex items-center gap-1.5 rounded-md border px-1.5 py-0.5 text-[11px] leading-tight ${sevMeta.pillClass}`}
                    >
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${sevMeta.dotClass}`}
                        title={sevMeta.label}
                      />
                      <span
                        className="h-2 w-2 shrink-0 rounded-sm"
                        style={{ backgroundColor: inc.system_color }}
                        title={inc.system_name}
                      />
                      <span className="truncate font-medium">
                        {inc.system_name}: {inc.title}
                      </span>
                    </div>
                  );
                })}
                {extraCount > 0 && (
                  <div className="px-1 text-[11px] font-semibold text-blue-600">
                    +{extraCount} อื่นๆ
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
