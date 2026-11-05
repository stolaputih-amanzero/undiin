"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  ChevronDown,
  CircleHelp,
  Command,
  Gift,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  MonitorPlay,
  Search,
  Users,
  X,
} from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";
import { signOut, useSession } from "next-auth/react";

const navigation = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "Acara undian", href: "/events", icon: Gift },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const { data: session } = useSession();
  const displayName = session?.user?.name || session?.user?.email || "Pengguna";
  const canManageUsers =
    session?.user?.role === "ADMIN" || session?.user?.role === "SUPER_ADMIN";
  const roleLabel =
    session?.user?.role === "ADMIN" || session?.user?.role === "SUPER_ADMIN"
      ? "Administrator"
      : session?.user?.role === "OPERATOR"
        ? "Operator"
        : "Pengguna";
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  return (
    <div className="app-layout">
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
              <Gift size={19} strokeWidth={2.2} />
            </span>
            <span className="brand-name">
              undi<span>in</span>
              <small>EVENT MANAGEMENT</small>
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
          <span className="workspace-avatar">GN</span>
          <span className="workspace-copy">
            <strong>Grup Nusantara</strong>
            <small>Workspace utama</small>
          </span>
          <ChevronDown size={16} />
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
                <Icon size={18} strokeWidth={active ? 2.2 : 1.8} />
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
              <Users size={18} />
              <span>Pengguna</span>
            </Link>
          )}
        </nav>

        <div className="nav-section-label tools-label">TOOLS</div>
        <nav className="main-nav" aria-label="Tools">
          <Link
            className={`nav-link ${pathname.startsWith("/operator") ? "active" : ""}`}
            href="/operator"
            onClick={() => setMenuOpen(false)}
          >
            <Command size={18} />
            <span>Konsol operator</span>
          </Link>
          <Link
            className={`nav-link ${pathname.startsWith("/presentation") ? "active" : ""}`}
            href="/presentation"
            onClick={() => setMenuOpen(false)}
          >
            <MonitorPlay size={18} />
            <span>Layar presentasi</span>
            <span className="external-dot" />
          </Link>
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-help">
            <span className="help-icon">
              <LifeBuoy size={17} />
            </span>
            <span>
              <strong>Butuh bantuan?</strong>
              <small>Tim kami siap membantu</small>
            </span>
            <ChevronDown size={14} />
          </div>
          <div className="sidebar-divider" />
          <button
            className="profile-button"
            onClick={() => signOut({ redirectTo: "/login" })}
            type="button"
          >
            <span className="profile-avatar">{initials}</span>
            <span className="profile-copy">
              <strong>{displayName}</strong>
              <small>{roleLabel}</small>
            </span>
            <LogOut size={17} />
          </button>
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
          <div className="breadcrumb">
            <span>Workspace</span>
            <span className="breadcrumb-slash">/</span>
            <strong>
              {pathname === "/"
                ? "Dashboard"
                : pathname.startsWith("/dashboard")
                  ? "Dashboard"
                  : pathname.startsWith("/events")
                    ? "Acara undian"
                    : pathname.startsWith("/operator")
                      ? "Konsol operator"
                      : pathname.startsWith("/users")
                        ? "Pengguna"
                        : "Layar presentasi"}
            </strong>
          </div>
          <div className="topbar-actions">
            <button className="search-trigger" aria-label="Cari">
              <Search size={16} />
              <span>Cari sesuatu...</span>
              <kbd>⌘ K</kbd>
            </button>
            <button className="topbar-icon" aria-label="Pusat bantuan">
              <CircleHelp size={18} />
            </button>
            <button
              className="topbar-icon notification-button"
              aria-label="Notifikasi"
            >
              <Bell size={18} />
              <i />
            </button>
            <span className="topbar-divider" />
            <button
              className="topbar-profile"
              aria-label={`Akun ${displayName}`}
            >
              <span className="profile-avatar">{initials}</span>
              <ChevronDown size={15} />
            </button>
          </div>
        </header>
        <main className="main-content">{children}</main>
        <footer className="app-footer">
          <span>© 2025 undiin · Platform undian yang transparan</span>
          <span>
            <span className="footer-status" />
            Semua sistem beroperasi
          </span>
        </footer>
      </div>
    </div>
  );
}
