"use server";

import { AuthError } from "@auth/core/errors";
import { signIn } from "@/auth";

export type LoginFormState = {
  error?: string;
};

function isNextRedirectError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    typeof (error as { digest?: unknown }).digest === "string" &&
    (error as { digest: string }).digest.startsWith("NEXT_REDIRECT")
  );
}

export async function authenticate(
  _previousState: LoginFormState,
  formData: FormData,
): Promise<LoginFormState> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  const password = String(formData.get("password") ?? "");
  const requestedUrl = String(formData.get("callbackUrl") ?? "");
  const callbackUrl =
    requestedUrl.startsWith("/") && !requestedUrl.startsWith("//")
      ? requestedUrl
      : "/dashboard";

  if (!email || !password || email.length > 254 || password.length > 128) {
    return { error: "Email atau password tidak valid." };
  }

  try {
    await signIn("credentials", { email, password, redirectTo: callbackUrl });
  } catch (error) {
    if (isNextRedirectError(error)) {
      throw error;
    }

    if (error instanceof AuthError) {
      switch (error.type) {
        case "CredentialsSignin":
        case "CallbackRouteError":
          return {
            error: "Email atau password salah, atau akun tidak aktif.",
          };
        default:
          return {
            error: "Autentikasi gagal. Silakan coba lagi.",
          };
      }
    }

    if (
      typeof error === "object" &&
      error !== null &&
      (("type" in error && typeof (error as { type?: unknown }).type === "string") ||
        ("name" in error &&
          ["AuthError", "CallbackRouteError", "CredentialsSignin"].includes(
            String((error as { name?: unknown }).name),
          )))
    ) {
      return {
        error: "Email atau password salah, atau akun tidak aktif.",
      };
    }

    throw error;
  }

  return {};
}
