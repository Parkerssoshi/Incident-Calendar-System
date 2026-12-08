import { CalendarPlus, Clock, Edit3, Trash2, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { IncidentRecord, UserRole } from "../../lib/api";
import { SEVERITY_META, STATUS_META } from "../../lib/badges";
import {
  formatBangkokDateLong,
  formatBangkokTime,
  formatDurationThai,
} from "../../lib/date";

interface DayDetailDrawerProps {
  open: boolean;
  dateKey: string | null;
  incidents: IncidentRecord[];
  canEdit: boolean;
  currentUserId: string | null;
  currentUserRole: UserRole | null;
  onClose: () => void;
  onAddForDay: (dateKey: string) => void;
  onEdit: (incident: IncidentRecord) => void;
  onView: (incident: IncidentRecord) => void;
  onDelete: (incident: IncidentRecord) => Promise<void>;
}

export function DayDetailDrawer({
  open,
  dateKey,
  incidents,
  canEdit,
  currentUserId,
  currentUserRole,
  onClose,
  onAddForDay,
  onEdit,
  onView,
  onDelete,
}: DayDetailDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    setConfirmDeleteId(null);
  }, [dateKey, open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Light-dismiss fallback for browsers without <dialog closedby="any">
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !open || "closedBy" in HTMLDialogElement.prototype) {
      return;
    }
    const handleClick = (event: MouseEvent) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) {
        onClose();
      }
    };
    dialog.addEventListener("click", handleClick);
    return () => dialog.removeEventListener("click", handleClick);
  }, [open, onClose]);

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
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      {...({ closedby: "any" } as Record<string, string>)}
      onClose={() => {
        if (dialogRef.current) {
          dialogRef.current.returnValue = "";
        }
        if (open) {
          onClose();
        }
      }}
      className="fixed inset-y-0 right-0 m-0 ml-auto h-dvh max-h-none w-full max-w-lg border-l border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h1 id={headingId} className="text-base font-bold text-slate-900">
              {dateKey ? formatBangkokDateLong(dateKey) : "รายละเอียดรายวัน"}
            </h1>
            <p className="text-xs text-slate-500">
              พบทั้งหมด {incidents.length} Incident ในวันนี้
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดแผงรายละเอียด"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {canEdit && dateKey && (
            <button
              type="button"
              onClick={() => onAddForDay(dateKey)}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-blue-300 bg-blue-50/70 px-4 py-2.5 text-sm font-semibold text-blue-700 hover:bg-blue-100/70"
            >
              <CalendarPlus className="h-4 w-4" />
              <span>บันทึก Incident ในวันนี้</span>
            </button>
          )}

          {incidents.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 px-6 py-12 text-center">
              <Clock className="mb-2 h-7 w-7 text-slate-400" />
              <div className="text-sm font-medium text-slate-700">
                ไม่มี Incident ในวันนี้
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {canEdit
                  ? "กดปุ่มด้านบนเพื่อบันทึก Incident ใหม่"
                  : "ระบบทำงานปกติในวันนี้"}
              </div>
            </div>
          ) : (
            incidents.map((inc) => {
              const sevMeta = SEVERITY_META[inc.severity];
              const stMeta = STATUS_META[inc.status];
              const canDelete =
                currentUserRole === "admin" ||
                (currentUserRole === "member" &&
                  inc.created_by === currentUserId);

              return (
                <article
                  key={inc.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-800">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: inc.system_color }}
                      />
                      {inc.system_name}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${sevMeta.badgeClass}`}
                    >
                      <span className={`h-2 w-2 rounded-full ${sevMeta.dotClass}`} />
                      {sevMeta.label}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${stMeta.badgeClass}`}
                    >
                      {stMeta.label}
                    </span>
                  </div>

                  <div>
                    <h2 className="text-sm font-bold text-slate-900">
                      {inc.title}
                    </h2>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600">
                      <span>เกิดเหตุ: {formatBangkokTime(inc.occurred_at)}</span>
                      <span>แก้ไขเสร็จ: {formatBangkokTime(inc.resolved_at)}</span>
                      <span>
                        Downtime:{" "}
                        <strong className="text-slate-900">
                          {formatDurationThai(inc.duration_minutes)}
                        </strong>
                      </span>
                    </div>
                  </div>

                  {inc.description && (
                    <p className="rounded-lg bg-slate-50 p-2.5 text-xs text-slate-700 whitespace-pre-wrap">
                      <strong className="text-slate-600">รายละเอียด: </strong>
                      {inc.description}
                    </p>
                  )}

                  {(inc.root_cause || inc.resolution) && (
                    <div className="space-y-1.5 text-xs text-slate-700">
                      {inc.root_cause && (
                        <div>
                          <span className="font-semibold text-slate-500">
                            สาเหตุ:{" "}
                          </span>
                          <span>{inc.root_cause}</span>
                        </div>
                      )}
                      {inc.resolution && (
                        <div>
                          <span className="font-semibold text-slate-500">
                            การแก้ไข:{" "}
                          </span>
                          <span>{inc.resolution}</span>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-between border-t border-slate-100 pt-2.5">
                    <span className="text-[11px] text-slate-400">
                      โดย {inc.created_by_name || inc.created_by_email || "ระบบ"}
                    </span>
                    <div className="flex items-center gap-2">
                      {canEdit ? (
                        <button
                          type="button"
                          onClick={() => onEdit(inc)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          <span>แก้ไข</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onView(inc)}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          ดูเพิ่มเติม
                        </button>
                      )}

                      {canDelete &&
                        (confirmDeleteId === inc.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={deletingId === inc.id}
                              onClick={() => void handleConfirmDelete(inc)}
                              className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                            >
                              {deletingId === inc.id ? "กำลังลบ..." : "ยืนยัน"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
                            >
                              ยกเลิก
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(inc.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50/60 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>ลบ</span>
                          </button>
                        ))}
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </div>
    </dialog>
  );
}
