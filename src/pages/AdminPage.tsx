import {
  AlertCircle,
  CheckCircle2,
  Edit3,
  Layers,
  Plus,
  Trash2,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../context/AuthContext";
import { useIncidentEvents } from "../context/IncidentEventsContext";
import {
  ApiError,
  systemsApi,
  usersApi,
  type AuthUser,
  type SystemRecord,
  type UserRole,
} from "../lib/api";
import { ROLE_META } from "../lib/badges";
import { formatBangkokDateTime } from "../lib/date";

const COLOR_PRESETS = [
  "#2563EB",
  "#7C3AED",
  "#059669",
  "#D97706",
  "#DC2626",
  "#0EA5E9",
  "#EC4899",
  "#475569",
] as const;

export function AdminPage() {
  const { user: currentUser, refreshUser } = useAuth();
  const { notifyIncidentChanged } = useIncidentEvents();

  const [activeTab, setActiveTab] = useState<"users" | "systems">("users");
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [systems, setSystems] = useState<SystemRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Add User state
  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserName, setNewUserName] = useState("");
  const [newUserRole, setNewUserRole] = useState<UserRole>("member");
  const [savingUser, setSavingUser] = useState(false);
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<string | null>(
    null
  );

  // Add System state
  const [newSystemName, setNewSystemName] = useState("");
  const [newSystemColor, setNewSystemColor] = useState<string>("#2563EB");
  const [newSystemDesc, setNewSystemDesc] = useState("");
  const [savingSystem, setSavingSystem] = useState(false);

  // Edit System inline state
  const [editingSystemId, setEditingSystemId] = useState<string | null>(null);
  const [editSystemName, setEditSystemName] = useState("");
  const [editSystemColor, setEditSystemColor] = useState("#2563EB");
  const [editSystemDesc, setEditSystemDesc] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [usersRes, systemsRes] = await Promise.all([
        usersApi.list(),
        systemsApi.list(false),
      ]);
      setUsers(usersRes.users);
      setSystems(systemsRes.systems);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "ไม่สามารถโหลดข้อมูลการตั้งค่าได้"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    if (savingUser) return;
    setError(null);
    setStatusMessage(null);
    setSavingUser(true);
    try {
      const res = await usersApi.create({
        email: newUserEmail.trim().toLowerCase(),
        name: newUserName.trim(),
        role: newUserRole,
      });
      setUsers((prev) => [...prev, res.user]);
      setNewUserEmail("");
      setNewUserName("");
      setNewUserRole("member");
      setStatusMessage(`เพิ่มผู้ใช้งาน ${res.user.email} เรียบร้อยแล้ว`);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "ไม่สามารถเพิ่มผู้ใช้งานได้"
      );
    } finally {
      setSavingUser(false);
    }
  }

  async function handleUpdateUser(
    targetUser: AuthUser,
    patch: Partial<{ role: UserRole; is_active: boolean }>
  ) {
    setError(null);
    setStatusMessage(null);
    try {
      const res = await usersApi.update(targetUser.id, patch);
      setUsers((prev) =>
        prev.map((u) => (u.id === targetUser.id ? res.user : u))
      );
      if (targetUser.id === currentUser?.id) {
        void refreshUser();
      }
      setStatusMessage(`อัปเดตสิทธิ์ผู้ใช้งาน ${res.user.email} แล้ว`);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "ไม่สามารถแก้ไขข้อมูลผู้ใช้งานได้"
      );
    }
  }

  async function handleDeleteUser(targetUser: AuthUser) {
    setError(null);
    setStatusMessage(null);
    try {
      await usersApi.remove(targetUser.id);
      setUsers((prev) => prev.filter((u) => u.id !== targetUser.id));
      setConfirmDeleteUserId(null);
      setStatusMessage(`ลบผู้ใช้งาน ${targetUser.email} เรียบร้อยแล้ว`);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "ไม่สามารถลบผู้ใช้งานได้"
      );
    }
  }

  async function handleCreateSystem(e: FormEvent) {
    e.preventDefault();
    if (savingSystem) return;
    setError(null);
    setStatusMessage(null);
    setSavingSystem(true);
    try {
      const res = await systemsApi.create({
        name: newSystemName.trim(),
        color: newSystemColor.trim(),
        description: newSystemDesc.trim() || null,
      });
      setSystems((prev) => [...prev, res.system]);
      setNewSystemName("");
      setNewSystemDesc("");
      setStatusMessage(`เพิ่มระบบ ${res.system.name} เรียบร้อยแล้ว`);
      notifyIncidentChanged();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "ไม่สามารถเพิ่มระบบได้"
      );
    } finally {
      setSavingSystem(false);
    }
  }

  function startEditSystem(sys: SystemRecord) {
    setEditingSystemId(sys.id);
    setEditSystemName(sys.name);
    setEditSystemColor(sys.color);
    setEditSystemDesc(sys.description ?? "");
  }

  async function handleSaveSystemEdit(sysId: string) {
    setError(null);
    setStatusMessage(null);
    try {
      const res = await systemsApi.update(sysId, {
        name: editSystemName.trim(),
        color: editSystemColor.trim(),
        description: editSystemDesc.trim() || null,
      });
      setSystems((prev) => prev.map((s) => (s.id === sysId ? res.system : s)));
      setEditingSystemId(null);
      setStatusMessage(`อัปเดตข้อมูลระบบ ${res.system.name} แล้ว`);
      notifyIncidentChanged();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "ไม่สามารถแก้ไขข้อมูลระบบได้"
      );
    }
  }

  async function handleToggleSystemActive(sys: SystemRecord) {
    setError(null);
    setStatusMessage(null);
    try {
      const res = await systemsApi.update(sys.id, {
        is_active: !sys.is_active,
      });
      setSystems((prev) => prev.map((s) => (s.id === sys.id ? res.system : s)));
      setStatusMessage(
        `${res.system.is_active ? "เปิดใช้งาน" : "ปิดใช้งาน"}ระบบ ${res.system.name} แล้ว`
      );
      notifyIncidentChanged();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "ไม่สามารถอัปเดตสถานะระบบได้"
      );
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h1 className="text-xl font-bold text-slate-900">
          ตั้งค่าผู้ใช้งานและรายชื่อระบบ (Admin)
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          กำหนดอีเมล Whitelist ที่อนุญาตให้เข้าสู่ระบบด้วย OTP และจัดการระบบที่ติดตาม Incident
        </p>

        <div
          role="tablist"
          aria-label="หมวดการตั้งค่า"
          className="mt-4 inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "users"}
            onClick={() => setActiveTab("users")}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${
              activeTab === "users"
                ? "bg-white text-blue-700 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Users className="h-4 w-4" />
            <span>จัดการผู้ใช้งาน ({users.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "systems"}
            onClick={() => setActiveTab("systems")}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${
              activeTab === "systems"
                ? "bg-white text-blue-700 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Layers className="h-4 w-4" />
            <span>จัดการรายชื่อระบบ ({systems.length})</span>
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

      {statusMessage && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {activeTab === "users" ? (
        <div role="tabpanel" className="space-y-6">
          {/* Add User Form */}
          <form
            onSubmit={handleCreateUser}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
          >
            <h2 className="text-base font-bold text-slate-900">
              เพิ่มผู้ใช้งานเข้า Whitelist
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label
                  htmlFor="admin-user-email"
                  className="block text-xs font-medium text-slate-600"
                >
                  อีเมล <span className="text-red-600">*</span>
                </label>
                <input
                  id="admin-user-email"
                  type="email"
                  required
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  placeholder="user@company.com"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>
              <div>
                <label
                  htmlFor="admin-user-name"
                  className="block text-xs font-medium text-slate-600"
                >
                  ชื่อ-นามสกุล <span className="text-red-600">*</span>
                </label>
                <input
                  id="admin-user-name"
                  type="text"
                  required
                  maxLength={100}
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  placeholder="ชื่อผู้ใช้งาน"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>
              <div>
                <label
                  htmlFor="admin-user-role"
                  className="block text-xs font-medium text-slate-600"
                >
                  สิทธิ์ (Role)
                </label>
                <select
                  id="admin-user-role"
                  value={newUserRole}
                  onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                >
                  {(["admin", "member", "viewer"] as const).map((r) => (
                    <option key={r} value={r}>
                      {ROLE_META[r].label} — {ROLE_META[r].description}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={savingUser}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  <Plus className="h-4 w-4" />
                  <span>{savingUser ? "กำลังเพิ่ม..." : "เพิ่มผู้ใช้งาน"}</span>
                </button>
              </div>
            </div>
          </form>

          {/* Users Table */}
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div
              tabIndex={0}
              role="region"
              aria-label="รายชื่อผู้ใช้งาน"
              className="overflow-x-auto"
            >
              <table className="w-full border-collapse text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="border-b border-slate-200 px-4 py-3">ชื่อ</th>
                    <th className="border-b border-slate-200 px-4 py-3">อีเมล</th>
                    <th className="border-b border-slate-200 px-4 py-3">Role</th>
                    <th className="border-b border-slate-200 px-4 py-3">สถานะ</th>
                    <th className="border-b border-slate-200 px-4 py-3">
                      เข้าสู่ระบบล่าสุด
                    </th>
                    <th className="border-b border-slate-200 px-4 py-3 text-right">
                      จัดการ
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-4 py-8 text-center text-slate-500"
                      >
                        กำลังโหลดข้อมูล...
                      </td>
                    </tr>
                  ) : (
                    users.map((u) => {
                      const isSelf = u.id === currentUser?.id;
                      return (
                        <tr key={u.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-medium text-slate-900">
                            {u.name}
                            {isSelf && (
                              <span className="ml-2 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                                คุณ
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-600">{u.email}</td>
                          <td className="px-4 py-3">
                            <select
                              aria-label={`สิทธิ์ของ ${u.email}`}
                              value={u.role}
                              onChange={(e) =>
                                void handleUpdateUser(u, {
                                  role: e.target.value as UserRole,
                                })
                              }
                              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800"
                            >
                              <option value="admin">Admin</option>
                              <option value="member">Member</option>
                              <option value="viewer">Viewer</option>
                            </select>
                          </td>
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() =>
                                void handleUpdateUser(u, {
                                  is_active: !u.is_active,
                                })
                              }
                              className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                                u.is_active
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                  : "border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200"
                              }`}
                            >
                              {u.is_active ? "Active" : "Disabled"}
                            </button>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                            {formatBangkokDateTime(u.last_login_at)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {confirmDeleteUserId === u.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteUser(u)}
                                  className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700"
                                >
                                  ยืนยันลบ
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteUserId(null)}
                                  className="rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-600"
                                >
                                  ยกเลิก
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={isSelf}
                                onClick={() => setConfirmDeleteUserId(u.id)}
                                title={
                                  isSelf
                                    ? "ไม่สามารถลบบัญชีตนเองได้"
                                    : `ลบ ${u.email}`
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50/60 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>ลบ</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div role="tabpanel" className="space-y-6">
          {/* Add System Form */}
          <form
            onSubmit={handleCreateSystem}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
          >
            <h2 className="text-base font-bold text-slate-900">
              เพิ่มระบบใหม่สำหรับติดตาม Incident
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label
                  htmlFor="admin-sys-name"
                  className="block text-xs font-medium text-slate-600"
                >
                  ชื่อระบบ <span className="text-red-600">*</span>
                </label>
                <input
                  id="admin-sys-name"
                  type="text"
                  required
                  maxLength={80}
                  value={newSystemName}
                  onChange={(e) => setNewSystemName(e.target.value)}
                  placeholder="เช่น I-Loan, Payment Gateway"
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-sys-color"
                  className="block text-xs font-medium text-slate-600"
                >
                  สีประจำระบบ (Hex) <span className="text-red-600">*</span>
                </label>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type="color"
                    aria-label="เลือกสีประจำระบบ"
                    value={
                      /^#[0-9A-Fa-f]{6}$/.test(newSystemColor)
                        ? newSystemColor
                        : "#2563EB"
                    }
                    onChange={(e) =>
                      setNewSystemColor(e.target.value.toUpperCase())
                    }
                    className="h-9 w-11 cursor-pointer rounded-lg border border-slate-300 bg-white p-0.5"
                  />
                  <input
                    id="admin-sys-color"
                    type="text"
                    required
                    pattern="^#[0-9A-Fa-f]{6}$"
                    value={newSystemColor}
                    onChange={(e) => setNewSystemColor(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm uppercase focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {COLOR_PRESETS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setNewSystemColor(hex)}
                      aria-label={`เลือกสี ${hex}`}
                      className={`h-5 w-5 rounded-full border ${
                        newSystemColor.toUpperCase() === hex
                          ? "ring-2 ring-blue-600 ring-offset-1 border-white"
                          : "border-slate-300"
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="admin-sys-desc"
                  className="block text-xs font-medium text-slate-600"
                >
                  คำอธิบายระบบ
                </label>
                <input
                  id="admin-sys-desc"
                  type="text"
                  maxLength={300}
                  value={newSystemDesc}
                  onChange={(e) => setNewSystemDesc(e.target.value)}
                  placeholder="รายละเอียดเพิ่มเติม..."
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>

              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={savingSystem}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  <Plus className="h-4 w-4" />
                  <span>{savingSystem ? "กำลังเพิ่ม..." : "เพิ่มระบบ"}</span>
                </button>
              </div>
            </div>
          </form>

          {/* Systems Table */}
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div
              tabIndex={0}
              role="region"
              aria-label="รายชื่อระบบ"
              className="overflow-x-auto"
            >
              <table className="w-full border-collapse text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="border-b border-slate-200 px-4 py-3">ระบบ</th>
                    <th className="border-b border-slate-200 px-4 py-3">คำอธิบาย</th>
                    <th className="border-b border-slate-200 px-4 py-3">สถานะ</th>
                    <th className="border-b border-slate-200 px-4 py-3 text-right">
                      จัดการ
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {systems.map((sys) => {
                    const isEditing = editingSystemId === sys.id;
                    return (
                      <tr key={sys.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          {isEditing ? (
                            <div className="flex items-center gap-2">
                              <input
                                type="color"
                                value={
                                  /^#[0-9A-Fa-f]{6}$/.test(editSystemColor)
                                    ? editSystemColor
                                    : "#2563EB"
                                }
                                onChange={(e) =>
                                  setEditSystemColor(e.target.value.toUpperCase())
                                }
                                className="h-8 w-10 rounded border border-slate-300 p-0.5"
                              />
                              <input
                                type="text"
                                value={editSystemName}
                                onChange={(e) => setEditSystemName(e.target.value)}
                                className="w-40 rounded-lg border border-slate-300 px-2.5 py-1 text-sm"
                              />
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-2">
                              <span
                                className="h-3.5 w-3.5 rounded-full border border-black/10"
                                style={{ backgroundColor: sys.color }}
                              />
                              <span>{sys.name}</span>
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {isEditing ? (
                            <input
                              type="text"
                              value={editSystemDesc}
                              onChange={(e) => setEditSystemDesc(e.target.value)}
                              className="w-full min-w-[200px] rounded-lg border border-slate-300 px-2.5 py-1 text-sm"
                            />
                          ) : (
                            sys.description || "—"
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => void handleToggleSystemActive(sys)}
                            className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                              sys.is_active
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                : "border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200"
                            }`}
                          >
                            {sys.is_active ? "Active" : "Inactive"}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {isEditing ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleSaveSystemEdit(sys.id)}
                                className="rounded-lg bg-blue-600 px-3 py-1 text-xs font-semibold text-white hover:bg-blue-700"
                              >
                                บันทึก
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingSystemId(null)}
                                className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-600"
                              >
                                ยกเลิก
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => startEditSystem(sys)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              <span>แก้ไข</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
