"use client";

import { useActionState } from "react";
import { authenticate } from "./actions";

export function LoginForm({ callbackUrl }: { callbackUrl?: string }) {
  const [state, formAction, pending] = useActionState(authenticate, {});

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
          required
          type="email"
        />
      </label>
      <label className="form-field">
        <span>Password</span>
        <input
          autoComplete="current-password"
          maxLength={128}
          name="password"
          required
          type="password"
        />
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
        {pending ? "Memeriksa..." : "Masuk"}
      </button>
    </form>
  );
}
