"use client";

import { useActionState } from "react";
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

export function CreateUserForm() {
  const [state, formAction, pending] = useActionState(createUser, emptyState);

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
        <input
          autoComplete="new-password"
          maxLength={128}
          minLength={12}
          name="password"
          required
          type="password"
        />
      </label>
      <label className="form-field">
        <span>Role</span>
        <select defaultValue="VIEWER" name="role">
          {roles.map((role) => (
            <option key={role} value={role}>
              {role}
            </option>
          ))}
        </select>
      </label>
      <ActionMessage state={state} />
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

export function UserRowActions({
  user,
  canManageSuperAdmins,
}: {
  user: {
    id: string;
    role: (typeof roles)[number];
    isActive: boolean;
    isSuperAdmin: boolean;
  };
  canManageSuperAdmins: boolean;
}) {
  const [updateState, updateAction, updating] = useActionState(
    updateUser,
    emptyState,
  );
  const [passwordState, passwordAction, resetting] = useActionState(
    resetUserPassword,
    emptyState,
  );

  return (
    <div className="user-row-actions">
      <form action={updateAction} className="user-update-form">
        <input name="userId" type="hidden" value={user.id} />
        <select
          aria-label="Role akun"
          defaultValue={user.role}
          disabled={user.isSuperAdmin && !canManageSuperAdmins}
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
        <select
          aria-label="Status akun"
          defaultValue={String(user.isActive)}
          disabled={user.isSuperAdmin && !canManageSuperAdmins}
          name="isActive"
        >
          <option value="true">Aktif</option>
          <option value="false">Nonaktif</option>
        </select>
        <button
          className="button button-secondary"
          disabled={updating}
          type="submit"
        >
          Simpan
        </button>
        <ActionMessage state={updateState} />
      </form>
      <form action={passwordAction} className="user-password-form">
        <input name="userId" type="hidden" value={user.id} />
        <input
          aria-label="Password baru"
          autoComplete="new-password"
          maxLength={128}
          minLength={12}
          name="password"
          placeholder="Password baru (min. 12 karakter)"
          required
          type="password"
        />
        <button
          className="button button-secondary"
          disabled={resetting}
          type="submit"
        >
          Reset password
        </button>
        <ActionMessage state={passwordState} />
      </form>
    </div>
  );
}
