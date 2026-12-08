import {
  BarChart3,
  CalendarDays,
  LogOut,
  Menu,
  Plus,
  Settings,
  ShieldAlert,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useIncidentEvents } from "../context/IncidentEventsContext";
import { systemsApi, type SystemRecord } from "../lib/api";
import { ROLE_META } from "../lib/badges";
import { IncidentFormModal } from "./incidents/IncidentFormModal";

export function Layout({ children }: { children: ReactNode }) {
  const { user, canEdit, isAdmin, logout } = useAuth();
  const { notifyIncidentChanged } = useIncidentEvents();
  const navigate = useNavigate();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [quickModalOpen, setQuickModalOpen] = useState(false);
  const [systems, setSystems] = useState<SystemRecord[]>([]);

  const loadSystems = useCallback(async () => {
    try {
      const res = await systemsApi.list(false);
      setSystems(res.systems);
    } catch {
      // Non-blocking: quick modal handles empty state gracefully
    }
  }, []);

  useEffect(() => {
    if (quickModalOpen) {
      void loadSystems();
    }
  }, [quickModalOpen, loadSystems]);

  async function handleLogout() {
    await logout();
    navigate("/login", { replace: true });
  }

  const navItems = [
    {
      to: "/calendar",
      label: "ปฏิทิน Incident",
      icon: CalendarDays,
      show: true,
    },
    {
      to: "/dashboard",
      label: "Dashboard ภาพรวม",
      icon: BarChart3,
      show: true,
    },
    {
      to: "/admin",
      label: "ตั้งค่าผู้ใช้งาน & ระบบ",
      icon: Settings,
      show: isAdmin,
    },
  ].filter((item) => item.show);

  const roleMeta = user ? ROLE_META[user.role] : null;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        aria-label="เมนูหลัก"
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-bold leading-tight text-slate-900">
                Incident Calendar
              </div>
              <div className="text-[11px] text-slate-500">
                Asia/Bangkok (UTC+7)
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="ปิดเมนู"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                    isActive
                      ? "bg-blue-50 text-blue-700"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        {user && (
          <div className="border-t border-slate-200 p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-slate-900">
                  {user.name}
                </div>
                <div className="truncate text-xs text-slate-500">{user.email}</div>
              </div>
              {roleMeta && (
                <span
                  className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${roleMeta.badgeClass}`}
                >
                  {roleMeta.label}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-red-600"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>ออกจากระบบ</span>
            </button>
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="เปิดเมนู"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden sm:block text-xs text-slate-500">
              ระบบบันทึก ติดตาม และวิเคราะห์เหตุการณ์ขัดข้องขององค์กร
            </div>
          </div>

          <div className="flex items-center gap-3">
            {canEdit && (
              <button
                type="button"
                onClick={() => setQuickModalOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
              >
                <Plus className="h-4 w-4" />
                <span>บันทึก Incident</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">{children}</main>
      </div>

      <IncidentFormModal
        open={quickModalOpen}
        incident={null}
        systems={systems}
        onClose={() => setQuickModalOpen(false)}
        onSaved={() => {
          notifyIncidentChanged();
        }}
      />
    </div>
  );
}
