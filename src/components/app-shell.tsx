"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Command,
  Gift,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  MonitorPlay,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { signOut, useSession } from "next-auth/react";
import { ChangePasswordDialog } from "@/components/change-password-dialog";

const SIDEBAR_STORAGE_KEY = "undiin.sidebar.collapsed";

const navigation = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "Acara undian", href: "/events", icon: Gift },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const { data: session, status, update } = useSession();
  const syncedRef = useRef(false);

  useEffect(() => {
    if (!session && status !== "loading" && !syncedRef.current) {
      syncedRef.current = true;
      void update();
    }
  }, [session, status, update]);

  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1");
    } catch {
      // storage unavailable
    }
  }, []);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // storage unavailable
      }
      return next;
    });
  }
  const displayName = session?.user?.name || session?.user?.email || "Pengguna";
  const canManageUsers =
    session?.user?.role === "ADMIN" || session?.user?.role === "SUPER_ADMIN";
  const roleLabel =
    session?.user?.role === "SUPER_ADMIN"
      ? "Super Admin"
      : session?.user?.role === "ADMIN"
        ? "Administrator"
        : session?.user?.role === "OPERATOR"
          ? "Operator"
          : session?.user?.role === "AUDITOR"
            ? "Auditor"
            : session?.user?.role === "VIEWER"
              ? "Penonton"
              : "Pengguna";
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  const currentSectionLabel =
    pathname === "/" || pathname.startsWith("/dashboard")
      ? "Dashboard"
      : pathname.startsWith("/events")
        ? "Acara undian"
        : pathname.startsWith("/operator")
          ? "Konsol operator"
          : pathname.startsWith("/users")
            ? "Pengguna"
            : "Layar presentasi";

  return (
    <div className={`app-layout ${collapsed ? "sidebar-collapsed" : ""}`}>
      {passwordOpen && (
        <ChangePasswordDialog onClose={() => setPasswordOpen(false)} />
      )}
      {menuOpen && (
        <button
          className="mobile-backdrop"
          onClick={() => setMenuOpen(false)}
          aria-label="Tutup menu"
        />
      )}
      <aside className={`sidebar ${menuOpen ? "sidebar-open" : ""}`}>
        <div className="brand-row">
          <Link className="brand" href="/" onClick={() => setMenuOpen(false)}>
            <span className="brand-mark">
              <Gift size={20} strokeWidth={2.3} />
            </span>
            <span className="brand-name">
              undi<span>in</span>
              <small>GRAND DRAW · LIVE EXPERIENCE</small>
            </span>
          </Link>
          <button
            className="mobile-close"
            aria-label="Tutup menu"
            onClick={() => setMenuOpen(false)}
          >
            <X size={18} />
          </button>
        </div>

        <div className="workspace-switcher">
          <span className="workspace-avatar">
            <Sparkles size={16} />
          </span>
          <span className="workspace-copy">
            <strong>Live Draw Engine</strong>
            <small>Server-side · Terverifikasi</small>
          </span>
        </div>

        <div className="nav-section-label">MENU UTAMA</div>
        <nav className="main-nav" aria-label="Navigasi utama">
          {navigation.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);
            return (
              <Link
                className={`nav-link ${active ? "active" : ""}`}
                href={item.href}
                key={item.label}
                onClick={() => setMenuOpen(false)}
              >
                <Icon size={18} strokeWidth={active ? 2.3 : 1.9} />
                <span>{item.label}</span>
              </Link>
            );
          })}
          {canManageUsers && (
            <Link
              className={`nav-link ${pathname.startsWith("/users") ? "active" : ""}`}
              href="/users"
              onClick={() => setMenuOpen(false)}
            >
              <Users
                size={18}
                strokeWidth={pathname.startsWith("/users") ? 2.3 : 1.9}
              />
              <span>Pengguna</span>
            </Link>
          )}
        </nav>

        <div className="nav-section-label tools-label">PANGGUNG &amp; LIVE</div>
        <nav className="main-nav" aria-label="Tools">
          <Link
            className={`nav-link ${pathname.startsWith("/operator") ? "active" : ""}`}
            href="/operator"
            onClick={() => setMenuOpen(false)}
          >
            <Command
              size={18}
              strokeWidth={pathname.startsWith("/operator") ? 2.3 : 1.9}
            />
            <span>Konsol operator</span>
          </Link>
          <Link
            className={`nav-link ${pathname.startsWith("/presentation") ? "active" : ""}`}
            href="/presentation"
            onClick={() => setMenuOpen(false)}
          >
            <MonitorPlay
              size={18}
              strokeWidth={pathname.startsWith("/presentation") ? 2.3 : 1.9}
            />
            <span>Layar presentasi</span>
            <span className="external-dot" title="Siap untuk Big Screen" />
          </Link>
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-help">
            <span className="help-icon">
              <ShieldCheck size={17} />
            </span>
            <span>
              <strong>Audit &amp; Integritas Aktif</strong>
              <small>Semua undian tercatat otomatis</small>
            </span>
          </div>
          <div className="sidebar-divider" />
          <div className="profile-card">
            <span className="profile-avatar">{initials}</span>
            <span className="profile-copy">
              <strong>{displayName}</strong>
              <small>{roleLabel}</small>
            </span>
            <button
              aria-label="Ubah password saya"
              className="profile-icon-btn"
              onClick={() => setPasswordOpen(true)}
              title="Ubah password saya"
              type="button"
            >
              <KeyRound size={16} />
            </button>
            <button
              aria-label="Keluar dari sesi"
              className="profile-icon-btn"
              onClick={() => signOut({ redirectTo: "/login" })}
              title="Keluar dari sesi"
              type="button"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <button
            className="menu-toggle"
            onClick={() => setMenuOpen(true)}
            aria-label="Buka menu"
          >
            <Menu size={20} />
          </button>
          <button
            aria-label={collapsed ? "Perluas sidebar" : "Ciutkan sidebar"}
            className="sidebar-collapse-btn"
            onClick={toggleCollapsed}
            title={collapsed ? "Perluas sidebar" : "Ciutkan sidebar"}
            type="button"
          >
            {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
          <div className="breadcrumb">
            <span>Undiin</span>
            <span className="breadcrumb-slash">/</span>
            <strong>{currentSectionLabel}</strong>
          </div>
          <div className="topbar-actions">
            <Link className="topbar-quick-link" href="/operator">
              <Command size={15} />
              <span>Operator</span>
            </Link>
            <Link
              className="topbar-quick-link presentation"
              href="/presentation"
            >
              <MonitorPlay size={15} />
              <span>Big Screen</span>
            </Link>
            <span className="topbar-divider" />
            <div className="topbar-profile" aria-label={`Akun ${displayName}`}>
              <span className="profile-avatar">{initials}</span>
              <span className="topbar-profile-meta">
                <strong>{displayName}</strong>
                <small>{roleLabel}</small>
              </span>
            </div>
          </div>
        </header>
        <main className="main-content">{children}</main>
        <footer className="app-footer">
          <span>
            © 2026 Undiin · Sistem Undian Berhadiah Transparan &amp; Teraudit
          </span>
          <span>
            <span className="footer-status" />
            Draw Engine &amp; Audit Trail Aktif
          </span>
        </footer>
      </div>
    </div>
  );
}
