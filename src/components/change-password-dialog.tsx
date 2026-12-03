"use client";

import { KeyRound, ShieldCheck, X } from "lucide-react";
import { useActionState, useEffect } from "react";
import { useToast } from "@/components/ui/feedback";
import {
  changeOwnPassword,
  type ChangePasswordState,
} from "@/features/users/profile-actions";

const initialState: ChangePasswordState = {};

export function ChangePasswordDialog({ onClose }: { onClose: () => void }) {
  const [state, formAction, pending] = useActionState(
    changeOwnPassword,
    initialState,
  );
  const toast = useToast();

  useEffect(() => {
    if (state.success) {
      toast.success("Password berhasil diperbarui.");
      onClose();
    }
  }, [state.success, toast, onClose]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      aria-modal="true"
      className="modal-backdrop no-print"
      onClick={onClose}
      role="dialog"
    >
      <div
        className="modal-card exec-password-card"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="exec-password-header">
          <span className="exec-password-icon">
            <KeyRound size={18} />
          </span>
          <div>
            <h3>Ubah Password Saya</h3>
            <p>Gunakan kombinasi minimal 12 karakter yang unik.</p>
          </div>
          <button
            aria-label="Tutup"
            className="exec-toast-close"
            onClick={onClose}
            type="button"
          >
            <X size={16} />
          </button>
        </div>

        <form action={formAction} className="exec-password-form">
          <label className="form-field">
            <span>Password saat ini</span>
            <input
              autoComplete="current-password"
              autoFocus
              maxLength={128}
              name="currentPassword"
              required
              type="password"
            />
          </label>
          <label className="form-field">
            <span>Password baru (minimal 12 karakter)</span>
            <input
              autoComplete="new-password"
              maxLength={128}
              minLength={12}
              name="newPassword"
              required
              type="password"
            />
          </label>
          <label className="form-field">
            <span>Ulangi password baru</span>
            <input
              autoComplete="new-password"
              maxLength={128}
              minLength={12}
              name="confirmPassword"
              required
              type="password"
            />
          </label>
          {state.error && (
            <p className="form-error" role="alert">
              {state.error}
            </p>
          )}
          <div className="exec-password-footer">
            <span className="exec-password-hint">
              <ShieldCheck size={14} /> Perubahan tercatat di audit log
            </span>
            <div className="exec-confirm-actions">
              <button
                className="button button-quiet"
                onClick={onClose}
                type="button"
              >
                Batal
              </button>
              <button
                className="button button-primary"
                disabled={pending}
                type="submit"
              >
                {pending ? "Menyimpan..." : "Simpan Password"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

