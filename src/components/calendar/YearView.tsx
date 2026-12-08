import type { IncidentRecord } from "../../lib/api";
import { getHighestSeverity, SEVERITY_META } from "../../lib/badges";
import {
  formatDateKey,
  getDaysInMonth,
  getWeekdayIndex,
  THAI_MONTHS,
  THAI_WEEKDAYS_MIN,
} from "../../lib/date";

interface YearViewProps {
  year: number;
  incidentsByDate: Map<string, IncidentRecord[]>;
  todayDateKey: string;
  onSelectDay: (dateKey: string) => void;
  onSelectMonth: (month: number) => void;
}

export function YearView({
  year,
  incidentsByDate,
  todayDateKey,
  onSelectDay,
  onSelectMonth,
}: YearViewProps) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
      {THAI_MONTHS.map((monthName, idx) => {
        const monthNum = idx + 1;
        const firstWeekday = getWeekdayIndex(year, monthNum, 1);
        const daysInMonth = getDaysInMonth(year, monthNum);

        let monthIncidentCount = 0;
        for (let d = 1; d <= daysInMonth; d++) {
          const key = formatDateKey(year, monthNum, d);
          monthIncidentCount += incidentsByDate.get(key)?.length ?? 0;
        }

        return (
          <section
            key={monthNum}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <div className="mb-3 flex items-center justify-between">
              <button
                type="button"
                onClick={() => onSelectMonth(monthNum)}
                className="text-sm font-bold text-slate-900 hover:text-blue-600"
              >
                {monthName}
              </button>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  monthIncidentCount > 0
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-500"
                }`}
              >
                {monthIncidentCount} เคส
              </span>
            </div>

            <div className="mb-1 grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-slate-400">
              {THAI_WEEKDAYS_MIN.map((wd) => (
                <div key={wd}>{wd}</div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: firstWeekday }).map((_, emptyIdx) => (
                <div key={`empty-${emptyIdx}`} className="h-7" />
              ))}

              {Array.from({ length: daysInMonth }, (_, dIdx) => {
                const day = dIdx + 1;
                const dateKey = formatDateKey(year, monthNum, day);
                const dayIncidents = incidentsByDate.get(dateKey) ?? [];
                const highestSev = getHighestSeverity(
                  dayIncidents.map((i) => i.severity)
                );
                const isToday = dateKey === todayDateKey;

                return (
                  <button
                    key={dateKey}
                    type="button"
                    onClick={() => onSelectDay(dateKey)}
                    title={
                      dayIncidents.length > 0
                        ? `${day} ${monthName} ${year}: ${dayIncidents.length} Incident (สูงสุด: ${highestSev ? SEVERITY_META[highestSev].label : ""})`
                        : `${day} ${monthName} ${year}`
                    }
                    className={`flex h-7 items-center justify-center rounded-md text-[11px] font-semibold transition ${
                      highestSev
                        ? `${SEVERITY_META[highestSev].heatmapClass} hover:opacity-90`
                        : "text-slate-700 hover:bg-slate-100"
                    } ${isToday ? "ring-2 ring-blue-600 ring-offset-1" : ""}`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
