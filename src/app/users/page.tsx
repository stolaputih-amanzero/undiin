import { desc } from "drizzle-orm";
import { AppShell } from "@/components/app-shell";
import { auth } from "@/auth";
import { users } from "@/db/schema";
import { requirePageRole } from "@/lib/auth/require-role";
import { db } from "@/lib/db";
import {
  CreateUserForm,
  RoleBadge,
  StatusBadge,
  UserRowActions,
} from "@/features/users/user-management";

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  await requirePageRole(["ADMIN", "SUPER_ADMIN"]);
  const session = await auth();
  const canManageSuperAdmins = session?.user?.role === "SUPER_ADMIN";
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
    .orderBy(desc(users.createdAt))
    .limit(200);

  return (
    <AppShell>
      <div className="page-heading">
        <div>
          <p className="eyebrow">ADMINISTRASI</p>
          <h1>Pengguna</h1>
          <p className="page-description">
            Buat akun internal, tetapkan role, aktifkan atau nonaktifkan akses,
            dan reset password.
          </p>
        </div>
      </div>

      <section className="panel users-create-panel">
        <div className="panel-heading">
          <h2>Buat akun pengguna</h2>
        </div>
        <CreateUserForm />
      </section>

      <section className="panel users-list-panel">
        <div className="panel-heading">
          <h2>Daftar pengguna</h2>
          <span>{userRows.length} akun (maks. 200)</span>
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
                    <strong>{user.name}</strong>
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
                  <td colSpan={5}>Belum ada akun.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}
