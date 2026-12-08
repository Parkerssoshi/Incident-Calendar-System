import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  FilterX,
  Search,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DayDetailDrawer } from "../components/calendar/DayDetailDrawer";
import { DayView } from "../components/calendar/DayView";
import { MonthView } from "../components/calendar/MonthView";
import { YearView } from "../components/calendar/YearView";
import { IncidentFormModal } from "../components/incidents/IncidentFormModal";
import { useAuth } from "../context/AuthContext";
import { useIncidentEvents } from "../context/IncidentEventsContext";
import {
  ApiError,
  incidentsApi,
  systemsApi,
  type IncidentRecord,
  type IncidentStatus,
  type Severity,
  type SystemRecord,
} from "../lib/api";
import { SEVERITY_META, STATUS_META } from "../lib/badges";
import {
  addDaysToDateKey,
  buildMonthCalendarGrid,
  formatBangkokDateLong,
  getBangkokToday,
  parseDateKey,
  THAI_MONTHS,
  toBangkokDateKey,
} from "../lib/date";

type CalendarViewMode = "day" | "month" | "year";

export function CalendarPage() {
  const { user, canEdit } = useAuth();
  const { refreshTick, notifyIncidentChanged } = useIncidentEvents();

  const today = useMemo(() => getBangkokToday(), []);
  const [viewMode, setViewMode] = useState<CalendarViewMode>("month");
  const [year, setYear] = useState(today.year);
  const [month, setMonth] = useState(today.month);
  const [selectedDateKey, setSelectedDateKey] = useState(today.dateKey);

  // Filters
  const [systemFilter, setSystemFilter] = useState("");
  const [severityFilter, setSeverityFilter] = useState<Severity | "">("");
  const [statusFilter, setStatusFilter] = useState<IncidentStatus | "">("");
  const [searchText, setSearchText] = useState("");

  // Data
  const [systems, setSystems] = useState<SystemRecord[]>([]);
  const [incidents, setIncidents] = useState<IncidentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  // Drawer & Form Modal
  const [drawerDateKey, setDrawerDateKey] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingIncident, setEditingIncident] = useState<IncidentRecord | null>(
    null
  );
  const [modalReadOnly, setModalReadOnly] = useState(false);
  const [prefillDateKey, setPrefillDateKey] = useState<string | null>(null);

  const loadSystems = useCallback(async () => {
    try {
      const res = await systemsApi.list(false);
      setSystems(res.systems);
    } catch {
      // Errors surfaced when loading incidents if session expired
    }
  }, []);

  const loadIncidents = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const baseFilters = {
        systemId: systemFilter || undefined,
        severity: severityFilter || undefined,
        status: statusFilter || undefined,
        q: searchText.trim() || undefined,
      };

      let res: { incidents: IncidentRecord[] };
      if (viewMode === "day") {
        res = await incidentsApi.list({
          ...baseFilters,
          from: selectedDateKey,
          to: selectedDateKey,
        });
      } else if (viewMode === "month") {
        const grid = buildMonthCalendarGrid(year, month);
        const fromKey = grid[0]?.dateKey;
        const toKey = grid[grid.length - 1]?.dateKey;
        res = await incidentsApi.list({
          ...baseFilters,
          from: fromKey,
          to: toKey,
        });
      } else {
        res = await incidentsApi.list({
          ...baseFilters,
          year,
        });
      }

      if (requestId !== requestIdRef.current) return;
      setIncidents(res.incidents);
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      setError(
        err instanceof ApiError
          ? err.message
          : "ไม่สามารถโหลดข้อมูลปฏิทิน Incident ได้"
      );
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [
    viewMode,
    year,
    month,
    selectedDateKey,
    systemFilter,
    severityFilter,
    statusFilter,
    searchText,
  ]);

  useEffect(() => {
    void loadSystems();
  }, [loadSystems, refreshTick]);

  useEffect(() => {
    void loadIncidents();
  }, [loadIncidents, refreshTick]);

  const incidentsByDate = useMemo(() => {
    const map = new Map<string, IncidentRecord[]>();
    for (const inc of incidents) {
      const dateKey = toBangkokDateKey(inc.occurred_at);
      const list = map.get(dateKey);
      if (list) {
        list.push(inc);
      } else {
        map.set(dateKey, [inc]);
      }
    }
    return map;
  }, [incidents]);

  function handleNavigatePrev() {
    if (viewMode === "day") {
      const prevKey = addDaysToDateKey(selectedDateKey, -1);
      const parsed = parseDateKey(prevKey);
      setSelectedDateKey(prevKey);
      if (parsed) {
        setYear(parsed.year);
        setMonth(parsed.month);
      }
    } else if (viewMode === "month") {
      if (month === 1) {
        setYear((y) => y - 1);
        setMonth(12);
      } else {
        setMonth((m) => m - 1);
      }
    } else {
      setYear((y) => y - 1);
    }
  }

  function handleNavigateNext() {
    if (viewMode === "day") {
      const nextKey = addDaysToDateKey(selectedDateKey, 1);
      const parsed = parseDateKey(nextKey);
      setSelectedDateKey(nextKey);
      if (parsed) {
        setYear(parsed.year);
        setMonth(parsed.month);
      }
    } else if (viewMode === "month") {
      if (month === 12) {
        setYear((y) => y + 1);
        setMonth(1);
      } else {
        setMonth((m) => m + 1);
      }
    } else {
      setYear((y) => y + 1);
    }
  }

  function handleNavigateToday() {
    const current = getBangkokToday();
    setYear(current.year);
    setMonth(current.month);
    setSelectedDateKey(current.dateKey);
  }

  function openCreateForDate(dateKey: string) {
    setDrawerDateKey(null);
    setEditingIncident(null);
    setModalReadOnly(false);
    setPrefillDateKey(dateKey);
    setModalOpen(true);
  }

  function openEditIncident(incident: IncidentRecord) {
    setDrawerDateKey(null);
    setEditingIncident(incident);
    setModalReadOnly(false);
    setPrefillDateKey(null);
    setModalOpen(true);
  }

  function openViewIncident(incident: IncidentRecord) {
    setDrawerDateKey(null);
    setEditingIncident(incident);
    setModalReadOnly(true);
    setPrefillDateKey(null);
    setModalOpen(true);
  }

  async function handleDeleteIncident(incident: IncidentRecord) {
    try {
      await incidentsApi.remove(incident.id);
      notifyIncidentChanged();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "ไม่สามารถลบ Incident ได้"
      );
    }
  }

  const periodLabel =
    viewMode === "day"
      ? formatBangkokDateLong(selectedDateKey)
      : viewMode === "month"
        ? `${THAI_MONTHS[month - 1]} ${year}`
        : `ปี ${year}`;

  const hasFilters = Boolean(
    systemFilter || severityFilter || statusFilter || searchText.trim()
  );

  const drawerIncidents = drawerDateKey
    ? incidentsByDate.get(drawerDateKey) ?? []
    : [];

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                onClick={handleNavigatePrev}
                aria-label="ก่อนหน้า"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-white hover:text-slate-900"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleNavigateToday}
                className="rounded-lg px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-white"
              >
                วันนี้
              </button>
              <button
                type="button"
                onClick={handleNavigateNext}
                aria-label="ถัดไป"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-white hover:text-slate-900"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <h1 className="text-lg font-bold text-slate-900 sm:text-xl">
              {periodLabel}
            </h1>
          </div>

          <div
            role="group"
            aria-label="สลับมุมมองปฏิทิน"
            className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1"
          >
            {(
              [
                { id: "day", label: "รายวัน (Day)" },
                { id: "month", label: "รายเดือน (Month)" },
                { id: "year", label: "รายปี (Year)" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                aria-pressed={viewMode === tab.id}
                onClick={() => setViewMode(tab.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  viewMode === tab.id
                    ? "bg-white text-blue-700 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Filters */}
        <search>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            <div className="relative lg:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                aria-label="ค้นหา Incident"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="ค้นหาหัวข้อ, รายละเอียด, สาเหตุ..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            <select
              aria-label="กรองตามระบบ"
              value={systemFilter}
              onChange={(e) => setSystemFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            >
              <option value="">ทุกระบบ (All Systems)</option>
              {systems.map((sys) => (
                <option key={sys.id} value={sys.id}>
                  {sys.name}
                </option>
              ))}
            </select>

            <select
              aria-label="กรองตามระดับความสำคัญ"
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value as Severity | "")}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            >
              <option value="">ทุกระดับ Severity</option>
              {(["critical", "high", "medium", "low"] as const).map((sev) => (
                <option key={sev} value={sev}>
                  {SEVERITY_META[sev].thaiLabel}
                </option>
              ))}
            </select>

            <div className="flex gap-2">
              <select
                aria-label="กรองตามสถานะ"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as IncidentStatus | "")
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              >
                <option value="">ทุกสถานะ</option>
                {(["investigating", "mitigated", "resolved"] as const).map(
                  (st) => (
                    <option key={st} value={st}>
                      {STATUS_META[st].label}
                    </option>
                  )
                )}
              </select>

              {hasFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSystemFilter("");
                    setSeverityFilter("");
                    setStatusFilter("");
                    setSearchText("");
                  }}
                  title="ล้างตัวกรอง"
                  aria-label="ล้างตัวกรอง"
                  className="inline-flex shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white px-3 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                >
                  <FilterX className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </search>

        {/* Legend & summary strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-medium text-slate-500">ระดับความสำคัญ:</span>
            {(["critical", "high", "medium", "low"] as const).map((sev) => (
              <span key={sev} className="inline-flex items-center gap-1.5">
                <span
                  className={`h-2.5 w-2.5 rounded-full ${SEVERITY_META[sev].dotClass}`}
                />
                <span>{SEVERITY_META[sev].label}</span>
              </span>
            ))}
          </div>
          <div>
            {loading ? (
              <span>กำลังโหลดข้อมูล...</span>
            ) : (
              <span>
                แสดง{" "}
                <strong className="font-semibold text-slate-900">
                  {incidents.length}
                </strong>{" "}
                Incident ในช่วงเวลานี้
              </span>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Calendar View */}
      {viewMode === "month" && (
        <MonthView
          year={year}
          month={month}
          incidentsByDate={incidentsByDate}
          todayDateKey={today.dateKey}
          selectedDateKey={drawerDateKey}
          onSelectDay={(dateKey) => {
            setSelectedDateKey(dateKey);
            setDrawerDateKey(dateKey);
          }}
        />
      )}

      {viewMode === "day" && (
        <DayView
          dateKey={selectedDateKey}
          incidents={incidentsByDate.get(selectedDateKey) ?? []}
          canEdit={canEdit}
          currentUserId={user?.id ?? null}
          currentUserRole={user?.role ?? null}
          onAddForDay={openCreateForDate}
          onEdit={openEditIncident}
          onView={openViewIncident}
          onDelete={handleDeleteIncident}
        />
      )}

      {viewMode === "year" && (
        <YearView
          year={year}
          incidentsByDate={incidentsByDate}
          todayDateKey={today.dateKey}
          onSelectDay={(dateKey) => {
            setSelectedDateKey(dateKey);
            setDrawerDateKey(dateKey);
          }}
          onSelectMonth={(clickedMonth) => {
            setMonth(clickedMonth);
            setViewMode("month");
          }}
        />
      )}

      <DayDetailDrawer
        open={drawerDateKey !== null}
        dateKey={drawerDateKey}
        incidents={drawerIncidents}
        canEdit={canEdit}
        currentUserId={user?.id ?? null}
        currentUserRole={user?.role ?? null}
        onClose={() => setDrawerDateKey(null)}
        onAddForDay={openCreateForDate}
        onEdit={openEditIncident}
        onView={openViewIncident}
        onDelete={handleDeleteIncident}
      />

      <IncidentFormModal
        open={modalOpen}
        incident={editingIncident}
        prefillDateKey={prefillDateKey}
        systems={systems}
        readOnly={modalReadOnly}
        onClose={() => {
          setModalOpen(false);
          setEditingIncident(null);
          setPrefillDateKey(null);
          setModalReadOnly(false);
        }}
        onSaved={() => {
          notifyIncidentChanged();
        }}
      />
    </div>
  );
}
