import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Clock,
  Download,
  Flame,
  Search,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { IncidentFormModal } from "../components/incidents/IncidentFormModal";
import { useAuth } from "../context/AuthContext";
import { useIncidentEvents } from "../context/IncidentEventsContext";
import {
  ApiError,
  dashboardApi,
  systemsApi,
  type DashboardSummary,
  type IncidentRecord,
  type Severity,
  type SystemRecord,
} from "../lib/api";
import { SEVERITY_META, STATUS_META } from "../lib/badges";
import { exportIncidentsCsv } from "../lib/csv";
import {
  formatBangkokDateTime,
  formatDurationThai,
  getBangkokToday,
  THAI_MONTHS_SHORT,
} from "../lib/date";

export function DashboardPage() {
  const { canEdit } = useAuth();
  const { refreshTick, notifyIncidentChanged } = useIncidentEvents();

  const currentYear = useMemo(() => getBangkokToday().year, []);
  const yearOptions = useMemo(
    () => [currentYear + 1, currentYear, currentYear - 1, currentYear - 2, currentYear - 3],
    [currentYear]
  );

  const [year, setYear] = useState(currentYear);
  const [systemId, setSystemId] = useState("");
  const [severity, setSeverity] = useState<Severity | "">("");
  const [tableSearch, setTableSearch] = useState("");

  const [systems, setSystems] = useState<SystemRecord[]>([]);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  const [selectedIncident, setSelectedIncident] =
    useState<IncidentRecord | null>(null);

  const loadData = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const [sysRes, sumRes] = await Promise.all([
        systemsApi.list(false),
        dashboardApi.summary({
          year,
          systemId: systemId || undefined,
          severity: severity || undefined,
        }),
      ]);
      if (requestId !== requestIdRef.current) return;
      setSystems(sysRes.systems);
      setSummary(sumRes);
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      setError(
        err instanceof ApiError
          ? err.message
          : "ไม่สามารถโหลดข้อมูล Dashboard ได้"
      );
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [year, systemId, severity]);

  useEffect(() => {
    void loadData();
  }, [loadData, refreshTick]);

  const monthlyChartData = useMemo(() => {
    if (!summary) return [];
    return summary.monthly.map((m) => ({
      ...m,
      label: THAI_MONTHS_SHORT[m.month - 1],
    }));
  }, [summary]);

  const filteredTableIncidents = useMemo(() => {
    if (!summary) return [];
    const q = tableSearch.trim().toLowerCase();
    if (!q) return summary.incidents;
    return summary.incidents.filter((inc) =>
      [
        inc.title,
        inc.system_name,
        inc.description ?? "",
        inc.root_cause ?? "",
        inc.resolution ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }, [summary, tableSearch]);

  const selectedSystemName = useMemo(() => {
    if (!systemId) return null;
    return systems.find((s) => s.id === systemId)?.name ?? systemId;
  }, [systems, systemId]);

  function handleExportCsv() {
    if (!filteredTableIncidents.length) return;
    const slug = selectedSystemName
      ? selectedSystemName
          .toLowerCase()
          .replace(/[^a-z0-9]+/gi, "-")
          .replace(/^-+|-+$/g, "")
      : "";
    const suffix = slug ? `-${slug}` : "";
    exportIncidentsCsv(filteredTableIncidents, `incidents-${year}${suffix}.csv`);
  }

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Dashboard สรุปภาพรวม Incident
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            วิเคราะห์แนวโน้มรายปี รายระบบ และค่าเฉลี่ยเวลาแก้ไข (MTTR)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="เลือกปี"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-medium text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                ปี {y}
              </option>
            ))}
          </select>

          <select
            aria-label="เลือกระบบ"
            value={systemId}
            onChange={(e) => setSystemId(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-medium text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          >
            <option value="">ทุกระบบ (All Systems)</option>
            {systems.map((sys) => (
              <option key={sys.id} value={sys.id}>
                {sys.name}
              </option>
            ))}
          </select>

          <select
            aria-label="เลือกระดับความสำคัญ"
            value={severity}
            onChange={(e) => setSeverity(e.target.value as Severity | "")}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm font-medium text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          >
            <option value="">ทุกระดับ Severity</option>
            {(["critical", "high", "medium", "low"] as const).map((sev) => (
              <option key={sev} value={sev}>
                {SEVERITY_META[sev].label}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={!filteredTableIncidents.length}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-xs hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            <span>Export CSV</span>
          </button>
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

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Incident ทั้งหมดปี {year}
            </span>
            <span className="rounded-xl bg-blue-50 p-2 text-blue-600">
              <Activity className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 text-3xl font-bold text-slate-900">
            {loading ? "—" : summary?.kpis.total ?? 0}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {selectedSystemName ? `เฉพาะระบบ ${selectedSystemName}` : "รวมทุกระบบ"}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              เคสสำคัญ (Critical + High)
            </span>
            <span className="rounded-xl bg-red-50 p-2 text-red-600">
              <Flame className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 text-3xl font-bold text-red-600">
            {loading ? "—" : summary?.kpis.criticalAndHigh ?? 0}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Critical: {summary?.kpis.critical ?? 0} | High:{" "}
            {summary?.kpis.high ?? 0}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              เคสที่ยังไม่ปิด (Open)
            </span>
            <span className="rounded-xl bg-amber-50 p-2 text-amber-600">
              <AlertTriangle className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 text-3xl font-bold text-amber-600">
            {loading ? "—" : summary?.kpis.openCount ?? 0}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            ปิดเคสแล้ว (Resolved): {summary?.kpis.resolvedCount ?? 0}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              เวลาแก้ไขเฉลี่ย (MTTR)
            </span>
            <span className="rounded-xl bg-emerald-50 p-2 text-emerald-600">
              <Clock className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-3 text-2xl font-bold text-slate-900 sm:text-3xl">
            {loading
              ? "—"
              : formatDurationThai(summary?.kpis.mttrMinutes ?? null)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            คำนวณจากเคสที่ระบุเวลาแก้ไขเสร็จ
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">
            จำนวน Incident รายเดือน (แยกตาม Severity)
          </h2>
          <p className="mb-4 text-xs text-slate-500">
            มกราคม – ธันวาคม {year} (เวลา Asia/Bangkok)
          </p>
          <div className="h-72 min-w-0 w-full">
            {summary && summary.kpis.total > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Legend />
                  <Bar
                    dataKey="critical"
                    stackId="sev"
                    fill="#DC2626"
                    name="Critical"
                  />
                  <Bar dataKey="high" stackId="sev" fill="#F97316" name="High" />
                  <Bar
                    dataKey="medium"
                    stackId="sev"
                    fill="#F59E0B"
                    name="Medium"
                  />
                  <Bar dataKey="low" stackId="sev" fill="#0EA5E9" name="Low" />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center rounded-xl bg-slate-50 text-sm text-slate-500">
                {loading ? "กำลังโหลดกราฟ..." : "ไม่มีข้อมูล Incident ในเงื่อนไขที่เลือก"}
              </div>
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">
            เปรียบเทียบ Incident แยกตามระบบ
          </h2>
          <p className="mb-4 text-xs text-slate-500">
            จำนวนทั้งหมดเทียบกับเคสสำคัญ (Critical + High) ในปี {year}
          </p>
          <div className="h-72 min-w-0 w-full">
            {summary && summary.bySystem.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={summary.bySystem}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="systemName" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Legend />
                  <Bar
                    dataKey="total"
                    fill="#2563EB"
                    name="Incident ทั้งหมด"
                    radius={[6, 6, 0, 0]}
                  />
                  <Bar
                    dataKey="criticalAndHigh"
                    fill="#DC2626"
                    name="Critical + High"
                    radius={[6, 6, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center rounded-xl bg-slate-50 text-sm text-slate-500">
                {loading ? "กำลังโหลดกราฟ..." : "ไม่มีข้อมูลระบบในปีที่เลือก"}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Annual Incident Table */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 id="annual-table-heading" className="text-base font-bold text-slate-900">
              รายการ Incident ประจำปี {year} ({filteredTableIncidents.length} เคส)
            </h2>
            <p className="text-xs text-slate-500">
              คลิกที่ชื่อรายการเพื่อดูรายละเอียด{canEdit ? " หรือแก้ไขข้อมูล" : ""}
            </p>
          </div>

          <search className="w-full sm:w-72">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                aria-label="ค้นหาในตารางรายการ"
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                placeholder="กรองในตาราง..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          </search>
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-labelledby="annual-table-heading"
          className="max-h-[480px] overflow-auto"
        >
          <table className="w-full border-separate border-spacing-0 text-left text-sm">
            <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="border-b border-slate-200 px-4 py-3">เวลาเกิดเหตุ</th>
                <th className="border-b border-slate-200 px-4 py-3">ระบบ</th>
                <th className="border-b border-slate-200 px-4 py-3">หัวข้อปัญหา</th>
                <th className="border-b border-slate-200 px-4 py-3">Severity</th>
                <th className="border-b border-slate-200 px-4 py-3">สถานะ</th>
                <th className="border-b border-slate-200 px-4 py-3">Downtime</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTableIncidents.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-10 text-center text-sm text-slate-500"
                  >
                    {loading ? "กำลังโหลดข้อมูล..." : "ไม่พบรายการ Incident"}
                  </td>
                </tr>
              ) : (
                filteredTableIncidents.map((inc) => {
                  const sevMeta = SEVERITY_META[inc.severity];
                  const stMeta = STATUS_META[inc.status];
                  return (
                    <tr
                      key={inc.id}
                      className="hover:bg-blue-50/40"
                    >
                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                        {formatBangkokDateTime(inc.occurred_at)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-xs font-medium text-slate-800">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: inc.system_color }}
                          />
                          {inc.system_name}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        <button
                          type="button"
                          onClick={() => setSelectedIncident(inc)}
                          className="text-left font-medium text-slate-900 hover:text-blue-600 hover:underline focus-visible:rounded"
                        >
                          {inc.title}
                        </button>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${sevMeta.badgeClass}`}
                        >
                          <span
                            className={`h-2 w-2 rounded-full ${sevMeta.dotClass}`}
                          />
                          {sevMeta.label}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${stMeta.badgeClass}`}
                        >
                          {stMeta.label}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs font-medium text-slate-700">
                        {formatDurationThai(inc.duration_minutes)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <IncidentFormModal
        open={selectedIncident !== null}
        incident={selectedIncident}
        systems={systems}
        readOnly={!canEdit}
        onClose={() => setSelectedIncident(null)}
        onSaved={() => {
          notifyIncidentChanged();
        }}
      />
    </div>
  );
}
