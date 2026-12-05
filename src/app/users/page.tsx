import { desc, ilike, or } from "drizzle-orm";
import { Search } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { auth } from "@/auth";
import { users } from "@/db/schema";
import { requirePageRole } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import {
  CreateUserModalTrigger,
  RoleBadge,
  StatusBadge,
  UserRowActions,
} from "@/features/users/user-management";

export const dynamic = "force-dynamic";

type Props = {
  searchParams: Promise<{ q?: string }>;
};

export default async function UsersPage({ searchParams }: Props) {
  await requirePageRole(["ADMIN", "SUPER_ADMIN"]);
  const [session, query] = await Promise.all([auth(), searchParams]);
  const currentUserId = session?.user?.id ?? null;
  const canManageSuperAdmins = session?.user?.role === "SUPER_ADMIN";
  const search = (query.q ?? "").trim().slice(0, 100);
  const escaped = search.replace(/[%_\\]/g, "\\$&");

  const userRows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      isActive: users.isActive,
      createdAt: users.createdAt,
      lastLoginAt: users.lastLoginAt,
    })
    .from(users)
    .where(
      search
        ? or(ilike(users.name, `%${escaped}%`), ilike(users.email, `%${escaped}%`))
        : undefined,
    )
    .orderBy(desc(users.createdAt))
    .limit(200);

  return (
    <AppShell>
      <div className="page-heading">
        <div>
          <p className="eyebrow">ADMINISTRASI</p>
          <h1>Pengguna</h1>
          <p className="page-description">
            Kelola akun internal, tetapkan peran akses, aktifkan atau nonaktifkan pengguna, dan reset password.
          </p>
        </div>
        <CreateUserModalTrigger />
      </div>

      <section className="panel users-list-panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">AKUN TERDAFTAR</p>
            <h2>Daftar pengguna</h2>
          </div>
          <span className="readiness-score">{userRows.length} akun</span>
        </div>

        <div className="events-toolbar">
          <p className="events-result-count">
            Menampilkan {userRows.length} akun{search ? ` untuk "${search}"` : ""}
          </p>
          <form action="/users" className="table-search" role="search">
            <Search size={15} />
            <input
              aria-label="Cari nama atau email pengguna"
              defaultValue={search}
              maxLength={100}
              name="q"
              placeholder="Cari nama atau email..."
            />
            <button type="submit">Cari</button>
          </form>
        </div>

        <div className="events-table-wrap">
          <table className="events-table users-table">
            <thead>
              <tr>
                <th>NAMA / EMAIL</th>
                <th>ROLE</th>
                <th>STATUS</th>
                <th>LOGIN TERAKHIR</th>
                <th>AKSI</th>
              </tr>
            </thead>
            <tbody>
              {userRows.map((user) => (
                <tr key={user.id}>
                  <td>
                    <div className="user-name-cell">
                      <strong>{user.name}</strong>
                      {user.id === currentUserId && (
                        <span className="user-self-badge">Anda</span>
                      )}
                    </div>
                    <small className="user-email">{user.email}</small>
                  </td>
                  <td>
                    <RoleBadge role={user.role} />
                  </td>
                  <td>
                    <StatusBadge active={user.isActive} />
                  </td>
                  <td>
                    {user.lastLoginAt
                      ? new Intl.DateTimeFormat("id-ID", {
                          dateStyle: "medium",
                          timeStyle: "short",
                          timeZone: "Asia/Jakarta",
                        }).format(user.lastLoginAt)
                      : "Belum pernah"}
                  </td>
                  <td>
                    <UserRowActions
                      canManageSuperAdmins={canManageSuperAdmins}
                      user={{
                        ...user,
                        isSuperAdmin: user.role === "SUPER_ADMIN",
                      }}
                    />
                  </td>
                </tr>
              ))}
              {userRows.length === 0 && (
                <tr>
                  <td colSpan={5}>
                    {search ? "Pengguna tidak ditemukan." : "Belum ada akun."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}
