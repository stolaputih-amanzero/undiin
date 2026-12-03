"use client";

import { Eye, EyeOff, Loader2 } from "lucide-react";
import { useActionState, useState } from "react";
import { authenticate } from "./actions";

export function LoginForm({ callbackUrl }: { callbackUrl?: string }) {
  const [state, formAction, pending] = useActionState(authenticate, {});
  const [showPassword, setShowPassword] = useState(false);

  return (
    <form action={formAction} className="login-form">
      <input
        name="callbackUrl"
        type="hidden"
        value={callbackUrl ?? "/dashboard"}
      />
      <label className="form-field">
        <span>Email</span>
        <input
          autoComplete="username"
          autoCapitalize="none"
          maxLength={254}
          name="email"
          placeholder="nama@perusahaan.com"
          required
          type="email"
        />
      </label>
      <label className="form-field">
        <span>Password</span>
        <span className="password-input-wrap">
          <input
            autoComplete="current-password"
            maxLength={128}
            name="password"
            required
            type={showPassword ? "text" : "password"}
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
            {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </span>
      </label>
      {state.error && (
        <p className="form-error" role="alert">
          {state.error}
        </p>
      )}
      <button
        className="button button-primary login-button"
        disabled={pending}
        type="submit"
      >
        {pending ? (
          <>
            <Loader2 className="spin" size={16} /> Memeriksa...
          </>
        ) : (
          "Masuk"
        )}
      </button>
    </form>
  );
}
