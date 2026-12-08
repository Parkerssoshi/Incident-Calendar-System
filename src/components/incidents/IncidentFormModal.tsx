import { AlertCircle, Clock, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ApiError,
  incidentsApi,
  type IncidentRecord,
  type IncidentStatus,
  type Severity,
  type SystemRecord,
} from "../../lib/api";
import { SEVERITY_META, STATUS_META } from "../../lib/badges";
import {
  formatBangkokDateTime,
  formatDurationThai,
  fromBangkokDatetimeLocal,
  getBangkokToday,
  toBangkokDatetimeLocal,
} from "../../lib/date";

interface IncidentFormModalProps {
  open: boolean;
  incident: IncidentRecord | null;
  prefillDateKey?: string | null;
  systems: SystemRecord[];
  readOnly?: boolean;
  onClose: () => void;
  onSaved: (incident: IncidentRecord) => void;
}

const SEVERITY_OPTIONS: Severity[] = ["critical", "high", "medium", "low"];
const STATUS_OPTIONS: IncidentStatus[] = ["investigating", "mitigated", "resolved"];

function defaultOccurredLocal(prefillDateKey?: string | null): string {
  if (prefillDateKey) {
    const now = toBangkokDatetimeLocal(new Date().toISOString());
    const timePart = now.slice(11, 16) || "09:00";
    return `${prefillDateKey}T${timePart}`;
  }
  return toBangkokDatetimeLocal(new Date().toISOString());
}

export function IncidentFormModal({
  open,
  incident,
  prefillDateKey,
  systems,
  readOnly = false,
  onClose,
  onSaved,
}: IncidentFormModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const resolvedErrorId = useId();
  const isEdit = incident !== null;

  const selectableSystems = useMemo(
    () => systems.filter((s) => s.is_active || s.id === incident?.system_id),
    [systems, incident]
  );

  const [title, setTitle] = useState("");
  const [systemId, setSystemId] = useState("");
  const [severity, setSeverity] = useState<Severity>("high");
  const [status, setStatus] = useState<IncidentStatus>("investigating");
  const [occurredLocal, setOccurredLocal] = useState("");
  const [resolvedLocal, setResolvedLocal] = useState("");
  const [description, setDescription] = useState("");
  const [rootCause, setRootCause] = useState("");
  const [resolution, setResolution] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    setErrorMessage(null);
    setSubmitting(false);

    if (incident) {
      setTitle(incident.title);
      setSystemId(incident.system_id);
      setSeverity(incident.severity);
      setStatus(incident.status);
      setOccurredLocal(toBangkokDatetimeLocal(incident.occurred_at));
      setResolvedLocal(
        incident.resolved_at ? toBangkokDatetimeLocal(incident.resolved_at) : ""
      );
      setDescription(incident.description ?? "");
      setRootCause(incident.root_cause ?? "");
      setResolution(incident.resolution ?? "");
    } else {
      setTitle("");
      setSystemId("");
      setSeverity("high");
      setStatus("investigating");
      setOccurredLocal(defaultOccurredLocal(prefillDateKey));
      setResolvedLocal("");
      setDescription("");
      setRootCause("");
      setResolution("");
    }
  }, [open, incident, prefillDateKey]);

  // Backfill default system for new incidents without resetting user-entered fields
  useEffect(() => {
    if (!open || incident) {
      return;
    }
    if (!systemId || !selectableSystems.some((s) => s.id === systemId)) {
      setSystemId(selectableSystems[0]?.id ?? "");
    }
  }, [open, incident, systemId, selectableSystems]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Light-dismiss fallback only when readOnly on browsers lacking `closedby`
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !open || !readOnly || "closedBy" in HTMLDialogElement.prototype) {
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
  }, [open, readOnly, onClose]);

  const durationPreview = useMemo(() => {
    if (!resolvedLocal.trim()) {
      return { valid: true, minutes: null as number | null };
    }
    const occurredIso = fromBangkokDatetimeLocal(occurredLocal);
    const resolvedIso = fromBangkokDatetimeLocal(resolvedLocal);
    if (!occurredIso || !resolvedIso) {
      return { valid: false, minutes: null as number | null };
    }
    const diff = Date.parse(resolvedIso) - Date.parse(occurredIso);
    if (diff < 0) {
      return { valid: false, minutes: null as number | null };
    }
    return { valid: true, minutes: Math.round(diff / 60_000) };
  }, [occurredLocal, resolvedLocal]);

  const selectedSystem = useMemo(
    () => systems.find((s) => s.id === systemId) ?? null,
    [systems, systemId]
  );

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (readOnly || submitting) {
      return;
    }
    setErrorMessage(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setErrorMessage("กรุณาระบุหัวข้อปัญหา (Title)");
      return;
    }
    if (!systemId) {
      setErrorMessage("กรุณาเลือกระบบที่เกิดเหตุ");
      return;
    }
    const occurredIso = fromBangkokDatetimeLocal(occurredLocal);
    if (!occurredIso) {
      setErrorMessage("กรุณาระบุวัน-เวลาเกิดเหตุให้ถูกต้อง");
      return;
    }

    let resolvedIso: string | null = null;
    if (resolvedLocal.trim() !== "") {
      resolvedIso = fromBangkokDatetimeLocal(resolvedLocal);
      if (!resolvedIso) {
        setErrorMessage("รูปแบบวัน-เวลาแก้ไขเสร็จไม่ถูกต้อง");
        return;
      }
      if (Date.parse(resolvedIso) < Date.parse(occurredIso)) {
        setErrorMessage("เวลาแก้ไขเสร็จต้องไม่น้อยกว่าเวลาเกิดเหตุ");
        return;
      }
    }

    setSubmitting(true);
    try {
      const payload = {
        title: trimmedTitle,
        system_id: systemId,
        severity,
        status,
        occurred_at: occurredIso,
        resolved_at: resolvedIso,
        description: description.trim() || null,
        root_cause: rootCause.trim() || null,
        resolution: resolution.trim() || null,
      };

      const res = isEdit
        ? await incidentsApi.update(incident.id, payload)
        : await incidentsApi.create(payload);

      onSaved(res.incident);
      onClose();
    } catch (err) {
      setErrorMessage(
        err instanceof ApiError
          ? err.message
          : "ไม่สามารถบันทึก Incident ได้ กรุณาลองใหม่อีกครั้ง"
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      {...({ closedby: readOnly ? "any" : "closerequest" } as Record<
        string,
        string
      >)}
      onClose={() => {
        if (dialogRef.current) {
          dialogRef.current.returnValue = "";
        }
        if (open) {
          onClose();
        }
      }}
      className="m-auto w-[calc(100%-1.5rem)] max-w-2xl rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
        <div>
          <h1 id={titleId} className="text-lg font-semibold text-slate-900">
            {readOnly
              ? "รายละเอียด Incident"
              : isEdit
                ? "แก้ไขข้อมูล Incident"
                : "บันทึก Incident ใหม่"}
          </h1>
          <p className="text-xs text-slate-500">
            เวลาทั้งหมดแสดงและบันทึกในโซนเวลา Asia/Bangkok (UTC+7)
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="ปิดหน้าต่าง"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {readOnly && incident ? (
        <div className="space-y-4 p-6 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800"
            >
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: incident.system_color }}
              />
              {incident.system_name}
            </span>
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold ${SEVERITY_META[incident.severity].badgeClass}`}
            >
              {SEVERITY_META[incident.severity].label}
            </span>
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium ${STATUS_META[incident.status].badgeClass}`}
            >
              {STATUS_META[incident.status].label}
            </span>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-500">หัวข้อปัญหา</div>
            <div className="mt-1 text-base font-semibold text-slate-900">
              {incident.title}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-3">
            <div>
              <div className="text-xs text-slate-500">เวลาเกิดเหตุ</div>
              <div className="mt-0.5 font-medium text-slate-900">
                {formatBangkokDateTime(incident.occurred_at)}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">เวลาแก้ไขเสร็จ</div>
              <div className="mt-0.5 font-medium text-slate-900">
                {formatBangkokDateTime(incident.resolved_at)}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Downtime</div>
              <div className="mt-0.5 font-medium text-slate-900">
                {formatDurationThai(incident.duration_minutes)}
              </div>
            </div>
          </div>

          {incident.description && (
            <div>
              <div className="text-xs font-medium text-slate-500">รายละเอียด</div>
              <p className="mt-1 whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-3 text-slate-700">
                {incident.description}
              </p>
            </div>
          )}

          {incident.root_cause && (
            <div>
              <div className="text-xs font-medium text-slate-500">สาเหตุ (Root Cause)</div>
              <p className="mt-1 whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-3 text-slate-700">
                {incident.root_cause}
              </p>
            </div>
          )}

          {incident.resolution && (
            <div>
              <div className="text-xs font-medium text-slate-500">วิธีการแก้ไข</div>
              <p className="mt-1 whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-3 text-slate-700">
                {incident.resolution}
              </p>
            </div>
          )}

          <div className="flex justify-end border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              ปิด
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="max-h-[80vh] overflow-y-auto p-6 space-y-5">
          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="incident-title"
              className="block text-sm font-medium text-slate-700"
            >
              หัวข้อปัญหา (Title) <span className="text-red-600">*</span>
            </label>
            <input
              id="incident-title"
              name="title"
              type="text"
              required
              maxLength={200}
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="เช่น I-Loan อนุมัติสินเชื่อช้า / Timeout"
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="incident-system"
                className="block text-sm font-medium text-slate-700"
              >
                ระบบที่เกิดเหตุ (System) <span className="text-red-600">*</span>
              </label>
              <div className="relative mt-1.5 flex items-center">
                {selectedSystem && (
                  <span
                    className="pointer-events-none absolute left-3 h-3 w-3 rounded-full"
                    style={{ backgroundColor: selectedSystem.color }}
                  />
                )}
                <select
                  id="incident-system"
                  name="system_id"
                  required
                  value={systemId}
                  onChange={(e) => setSystemId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-8 pr-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                >
                  {selectableSystems.length === 0 && (
                    <option value="">ไม่มีระบบที่เปิดใช้งาน</option>
                  )}
                  {selectableSystems.map((sys) => (
                    <option key={sys.id} value={sys.id}>
                      {sys.name}
                      {!sys.is_active ? " (ปิดใช้งาน)" : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="incident-status"
                className="block text-sm font-medium text-slate-700"
              >
                สถานะ (Status) <span className="text-red-600">*</span>
              </label>
              <select
                id="incident-status"
                name="status"
                required
                value={status}
                onChange={(e) => setStatus(e.target.value as IncidentStatus)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              >
                {STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {STATUS_META[st].label} ({STATUS_META[st].enLabel})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <fieldset>
            <legend className="block text-sm font-medium text-slate-700">
              ระดับความสำคัญ (Severity) <span className="text-red-600">*</span>
            </legend>
            <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {SEVERITY_OPTIONS.map((sev) => {
                const meta = SEVERITY_META[sev];
                const checked = severity === sev;
                return (
                  <label
                    key={sev}
                    className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                      checked
                        ? `${meta.badgeClass} ring-2 ring-blue-500/30`
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <input
                      type="radio"
                      name="severity"
                      value={sev}
                      checked={checked}
                      onChange={() => setSeverity(sev)}
                      className="sr-only"
                    />
                    <span className={`h-2.5 w-2.5 rounded-full ${meta.dotClass}`} />
                    <span>{meta.label}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="incident-occurred-at"
                className="block text-sm font-medium text-slate-700"
              >
                เวลาเกิดเหตุ (Bangkok) <span className="text-red-600">*</span>
              </label>
              <input
                id="incident-occurred-at"
                name="occurred_at"
                type="datetime-local"
                required
                value={occurredLocal}
                onChange={(e) => setOccurredLocal(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="incident-resolved-at"
                  className="block text-sm font-medium text-slate-700"
                >
                  เวลาแก้ไขเสร็จ (ถ้าปิดเคสแล้ว)
                </label>
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      const today = getBangkokToday();
                      const now = toBangkokDatetimeLocal(new Date().toISOString());
                      setResolvedLocal(now || `${today.dateKey}T09:00`);
                    }}
                    className="font-medium text-blue-600 hover:text-blue-700"
                  >
                    ใช้เวลาปัจจุบัน
                  </button>
                  {resolvedLocal && (
                    <button
                      type="button"
                      onClick={() => setResolvedLocal("")}
                      className="font-medium text-slate-500 hover:text-slate-700"
                    >
                      ล้าง
                    </button>
                  )}
                </div>
              </div>
              <input
                id="incident-resolved-at"
                name="resolved_at"
                type="datetime-local"
                value={resolvedLocal}
                aria-invalid={!durationPreview.valid}
                aria-describedby={!durationPreview.valid ? resolvedErrorId : undefined}
                onChange={(e) => setResolvedLocal(e.target.value)}
                className={`mt-1.5 w-full rounded-xl border px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 ${
                  !durationPreview.valid
                    ? "border-red-400 bg-red-50/40 focus:border-red-500 focus:ring-red-500/20"
                    : "border-slate-300 bg-white focus:border-blue-500 focus:ring-blue-500/20"
                }`}
              />
              {!durationPreview.valid && (
                <p id={resolvedErrorId} className="mt-1 text-xs text-red-600">
                  เวลาแก้ไขเสร็จต้องไม่น้อยกว่าเวลาเกิดเหตุ
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-700">
            <Clock className="h-4 w-4 text-slate-500" />
            <span>
              ระยะเวลาขัดข้อง (Downtime) คำนวณอัตโนมัติ:{" "}
              <strong className="font-semibold text-slate-900">
                {!durationPreview.valid
                  ? "เวลาไม่ถูกต้อง"
                  : durationPreview.minutes === null
                    ? "ยังไม่ระบุเวลาแก้ไขเสร็จ"
                    : formatDurationThai(durationPreview.minutes)}
              </strong>
            </span>
          </div>

          <div>
            <label
              htmlFor="incident-description"
              className="block text-sm font-medium text-slate-700"
            >
              รายละเอียดผลกระทบ (Description)
            </label>
            <textarea
              id="incident-description"
              name="description"
              rows={2}
              maxLength={4000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="อธิบายอาการและผลกระทบที่พบ..."
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="incident-root-cause"
                className="block text-sm font-medium text-slate-700"
              >
                สาเหตุ (Root Cause)
              </label>
              <textarea
                id="incident-root-cause"
                name="root_cause"
                rows={2}
                maxLength={4000}
                value={rootCause}
                onChange={(e) => setRootCause(e.target.value)}
                placeholder="สาเหตุที่ทำให้เกิดเหตุ..."
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            <div>
              <label
                htmlFor="incident-resolution"
                className="block text-sm font-medium text-slate-700"
              >
                วิธีการแก้ไข (Resolution)
              </label>
              <textarea
                id="incident-resolution"
                name="resolution"
                rows={2}
                maxLength={4000}
                value={resolution}
                onChange={(e) => setResolution(e.target.value)}
                placeholder="แนวทางแก้ไข / ป้องกันซ้ำ..."
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={submitting || !durationPreview.valid}
              className="rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting
                ? "กำลังบันทึก..."
                : isEdit
                  ? "บันทึกการแก้ไข"
                  : "บันทึก Incident"}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
