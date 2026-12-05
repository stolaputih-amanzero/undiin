"use client";

import {
  Eye,
  EyeOff,
  KeyRound,
  Settings2,
  ShieldCheck,
  UserCog,
  UserPlus,
  Wand2,
  X,
} from "lucide-react";
import { useActionState, useEffect, useState } from "react";
import { useToast } from "@/components/ui/feedback";
import {
  createUser,
  resetUserPassword,
  updateUser,
  type UserActionState,
} from "./actions";

const roles = [
  "SUPER_ADMIN",
  "ADMIN",
  "OPERATOR",
  "AUDITOR",
  "VIEWER",
] as const;

const roleDescriptions: Record<(typeof roles)[number], string> = {
  SUPER_ADMIN: "Akses penuh seluruh sistem",
  ADMIN: "Kelola acara, kupon, hadiah, laporan",
  OPERATOR: "Menjalankan sesi undian panggung",
  AUDITOR: "Melihat konfigurasi, hasil, dan audit",
  VIEWER: "Hanya melihat hasil & presentasi",
};

const emptyState: UserActionState = {};

function ActionMessage({ state }: { state: UserActionState }) {
  if (state.error) {
    return (
      <p className="form-error" role="alert">
        {state.error}
      </p>
    );
  }
  if (state.success) {
    return (
      <p className="form-success" role="status">
        {state.success}
      </p>
    );
  }
  return null;
}

export function RoleBadge({ role }: { role: string }) {
  return (
    <span className={`role-badge role-${role.toLowerCase()}`}>
      {role.replace("_", " ")}
    </span>
  );
}

export function StatusBadge({ active }: { active: boolean }) {
  return (
    <span className={`status-dot-badge ${active ? "active" : "inactive"}`}>
      <span />
      {active ? "Aktif" : "Nonaktif"}
    </span>
  );
}

function generateStrongPassword(): string {
  const chars =
    "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  let out = "";
  for (let i = 0; i < 14; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function CreateUserForm({ onCreated }: { onCreated?: () => void }) {
  const [state, formAction, pending] = useActionState(createUser, emptyState);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const toast = useToast();

  useEffect(() => {
    if (state.success) {
      toast.success(state.success);
      onCreated?.();
    }
  }, [state.success, toast, onCreated]);

  return (
    <form action={formAction} className="user-create-form">
      <label className="form-field">
        <span>Nama</span>
        <input autoComplete="name" maxLength={200} name="name" required />
      </label>
      <label className="form-field">
        <span>Email</span>
        <input
          autoComplete="off"
          autoCapitalize="none"
          maxLength={254}
          name="email"
          required
          type="email"
        />
      </label>
      <label className="form-field">
        <span>Password awal (minimal 12 karakter)</span>
        <span className="password-input-wrap">
          <input
            autoComplete="new-password"
            maxLength={128}
            minLength={12}
            name="password"
            onChange={(e) => setPassword(e.target.value)}
            required
            type={showPassword ? "text" : "password"}
            value={password}
          />
          <button
            aria-label={
              showPassword ? "Sembunyikan password" : "Tampilkan password"
            }
            className="password-toggle"
            onClick={() => setShowPassword((prev) => !prev)}
            tabIndex={-1}
            type="button"
          >
            {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
        </span>
        <button
          className="text-link user-gen-pw-btn"
          onClick={() => {
            setPassword(generateStrongPassword());
            setShowPassword(true);
          }}
          type="button"
        >
          <Wand2 size={13} /> Buat password acak aman (14 karakter)
        </button>
      </label>
      <label className="form-field">
        <span>Role</span>
        <select defaultValue="OPERATOR" name="role">
          {roles.map((role) => (
            <option key={role} value={role}>
              {role} — {roleDescriptions[role]}
            </option>
          ))}
        </select>
      </label>
      {state.error && <ActionMessage state={{ error: state.error }} />}
      <button
        className="button button-primary"
        disabled={pending}
        type="submit"
      >
        {pending ? "Membuat..." : "Buat akun"}
      </button>
    </form>
  );
}

export function CreateUserModalTrigger() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        className="button button-primary"
        onClick={() => setOpen(true)}
        type="button"
      >
        <UserPlus size={16} /> Tambah Pengguna
      </button>

      {open && (
        <div
          aria-modal="true"
          className="modal-backdrop"
          onClick={() => setOpen(false)}
          role="dialog"
        >
          <div
            className="modal-card user-create-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <p className="eyebrow">ADMINISTRASI AKUN</p>
                <h3>Buat akun pengguna baru</h3>
              </div>
              <button
                aria-label="Tutup"
                className="modal-close"
                onClick={() => setOpen(false)}
                type="button"
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              <CreateUserForm onCreated={() => setOpen(false)} />
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function UserRowActions({
  user,
  canManageSuperAdmins,
}: {
  user: {
    id: string;
    name: string;
    email: string;
    role: (typeof roles)[number];
    isActive: boolean;
    isSuperAdmin: boolean;
  };
  canManageSuperAdmins: boolean;
}) {
  const [open, setOpen] = useState(false);
  const toast = useToast();
  const [updateState, updateAction, updating] = useActionState(
    updateUser,
    emptyState,
  );
  const [passwordState, passwordAction, resetting] = useActionState(
    resetUserPassword,
    emptyState,
  );
  const locked = user.isSuperAdmin && !canManageSuperAdmins;

  useEffect(() => {
    if (updateState.success) toast.success(updateState.success);
  }, [updateState.success, toast]);

  useEffect(() => {
    if (passwordState.success) toast.success(passwordState.success);
  }, [passwordState.success, toast]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <>
      <button
        className="button button-quiet button-sm"
        onClick={() => setOpen(true)}
        type="button"
      >
        <Settings2 size={14} /> Kelola
      </button>

      {open && (
        <div
          aria-modal="true"
          className="modal-backdrop"
          onClick={() => setOpen(false)}
          role="dialog"
        >
          <div
            className="modal-card exec-user-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="exec-user-modal-header">
              <span className="exec-password-icon">
                <UserCog size={18} />
              </span>
              <div>
                <h3>{user.name}</h3>
                <p>{user.email}</p>
              </div>
              <button
                aria-label="Tutup"
                className="exec-toast-close"
                onClick={() => setOpen(false)}
                type="button"
              >
                <X size={16} />
              </button>
            </div>

            <div className="exec-user-modal-body">
              <form action={updateAction} className="exec-user-section">
                <h4>
                  <ShieldCheck size={15} /> Role &amp; Status Akses
                </h4>
                <input name="userId" type="hidden" value={user.id} />
                <div className="exec-user-grid">
                  <label className="form-field">
                    <span>Role akun</span>
                    <select
                      defaultValue={user.role}
                      disabled={locked}
                      name="role"
                    >
                      {roles.map((role) => (
                        <option
                          disabled={role === "SUPER_ADMIN" && !canManageSuperAdmins}
                          key={role}
                          value={role}
                        >
                          {role}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="form-field">
                    <span>Status akun</span>
                    <select
                      defaultValue={String(user.isActive)}
                      disabled={locked}
                      name="isActive"
                    >
                      <option value="true">Aktif</option>
                      <option value="false">Nonaktif</option>
                    </select>
                  </label>
                </div>
                {updateState.error && <ActionMessage state={{ error: updateState.error }} />}
                <button
                  className="button button-primary button-sm"
                  disabled={updating || locked}
                  type="submit"
                >
                  {updating ? "Menyimpan..." : "Simpan Perubahan"}
                </button>
              </form>

              <form action={passwordAction} className="exec-user-section">
                <h4>
                  <KeyRound size={15} /> Reset Password
                </h4>
                <input name="userId" type="hidden" value={user.id} />
                <label className="form-field">
                  <span>Password baru (minimal 12 karakter)</span>
                  <input
                    autoComplete="new-password"
                    disabled={locked}
                    maxLength={128}
                    minLength={12}
                    name="password"
                    required
                    type="password"
                  />
                </label>
                {passwordState.error && <ActionMessage state={{ error: passwordState.error }} />}
                <button
                  className="button button-quiet button-sm"
                  disabled={resetting || locked}
                  type="submit"
                >
                  {resetting ? "Memproses..." : "Reset Password"}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
