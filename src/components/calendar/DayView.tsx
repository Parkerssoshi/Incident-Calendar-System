import { CalendarPlus, Clock, Edit3, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import type { IncidentRecord, UserRole } from "../../lib/api";
import { SEVERITY_META, STATUS_META } from "../../lib/badges";
import {
  formatBangkokDateLong,
  formatBangkokTime,
  formatDurationThai,
} from "../../lib/date";

interface DayViewProps {
  dateKey: string;
  incidents: IncidentRecord[];
  canEdit: boolean;
  currentUserId: string | null;
  currentUserRole: UserRole | null;
  onAddForDay: (dateKey: string) => void;
  onEdit: (incident: IncidentRecord) => void;
  onView: (incident: IncidentRecord) => void;
  onDelete: (incident: IncidentRecord) => Promise<void>;
}

export function DayView({
  dateKey,
  incidents,
  canEdit,
  currentUserId,
  currentUserRole,
  onAddForDay,
  onEdit,
  onView,
  onDelete,
}: DayViewProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const sortedIncidents = useMemo(
    () =>
      [...incidents].sort(
        (a, b) => Date.parse(a.occurred_at) - Date.parse(b.occurred_at)
      ),
    [incidents]
  );

  async function handleConfirmDelete(incident: IncidentRecord) {
    setDeletingId(incident.id);
    try {
      await onDelete(incident);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            {formatBangkokDateLong(dateKey)}
          </h2>
          <p className="text-xs text-slate-500">
            พบทั้งหมด {sortedIncidents.length} Incident ในวันนี้ (Asia/Bangkok)
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => onAddForDay(dateKey)}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <CalendarPlus className="h-4 w-4" />
            <span>บันทึก Incident วันนี้</span>
          </button>
        )}
      </div>

      {sortedIncidents.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
          <div className="mb-3 rounded-2xl bg-slate-100 p-3 text-slate-400">
            <Clock className="h-7 w-7" />
          </div>
          <p className="text-sm font-medium text-slate-700">
            ไม่มี Incident ที่บันทึกไว้ในวันนี้
          </p>
          <p className="mt-1 text-xs text-slate-500">
            เลือกวันอื่นจากปฏิทิน หรือบันทึกเหตุการณ์ใหม่ได้ทันที
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200">
          {sortedIncidents.map((inc) => {
            const sevMeta = SEVERITY_META[inc.severity];
            const stMeta = STATUS_META[inc.status];
            const canDelete =
              currentUserRole === "admin" ||
              (currentUserRole === "member" && inc.created_by === currentUserId);

            return (
              <article key={inc.id} className="p-5 hover:bg-slate-50/70">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-xs font-medium text-slate-800">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: inc.system_color }}
                        />
                        {inc.system_name}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${sevMeta.badgeClass}`}
                      >
                        <span
                          className={`h-2 w-2 rounded-full ${sevMeta.dotClass}`}
                        />
                        {sevMeta.label}
                      </span>
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${stMeta.badgeClass}`}
                      >
                        {stMeta.label}
                      </span>
                    </div>

                    <h3 className="text-base font-semibold text-slate-900">
                      <button
                        type="button"
                        onClick={() => (canEdit ? onEdit(inc) : onView(inc))}
                        className="text-left hover:text-blue-600"
                      >
                        {inc.title}
                      </button>
                    </h3>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                      <span>
                        เกิดเหตุ:{" "}
                        <strong className="font-medium text-slate-900">
                          {formatBangkokTime(inc.occurred_at)}
                        </strong>
                      </span>
                      <span>
                        แก้ไขเสร็จ:{" "}
                        <strong className="font-medium text-slate-900">
                          {formatBangkokTime(inc.resolved_at)}
                        </strong>
                      </span>
                      <span>
                        Downtime:{" "}
                        <strong className="font-medium text-slate-900">
                          {formatDurationThai(inc.duration_minutes)}
                        </strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {canEdit ? (
                      <button
                        type="button"
                        onClick={() => onEdit(inc)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>แก้ไข</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onView(inc)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        ดูรายละเอียด
                      </button>
                    )}

                    {canDelete &&
                      (confirmDeleteId === inc.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={deletingId === inc.id}
                            onClick={() => void handleConfirmDelete(inc)}
                            className="rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                          >
                            {deletingId === inc.id ? "กำลังลบ..." : "ยืนยันลบ"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
                          >
                            ยกเลิก
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(inc.id)}
                          aria-label={`ลบ ${inc.title}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50/50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>ลบ</span>
                        </button>
                      ))}
                  </div>
                </div>

                {(inc.description || inc.root_cause || inc.resolution) && (
                  <div className="mt-3 grid grid-cols-1 gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-700 sm:grid-cols-3">
                    <div>
                      <span className="font-semibold text-slate-500">รายละเอียด: </span>
                      <span>{inc.description || "—"}</span>
                    </div>
                    <div>
                      <span className="font-semibold text-slate-500">สาเหตุ: </span>
                      <span>{inc.root_cause || "—"}</span>
                    </div>
                    <div>
                      <span className="font-semibold text-slate-500">การแก้ไข: </span>
                      <span>{inc.resolution || "—"}</span>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
