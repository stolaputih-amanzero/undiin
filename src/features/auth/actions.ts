"use server";

import { CredentialsSignin } from "next-auth";
import { signIn } from "@/auth";

export type LoginFormState = {
  error?: string;
};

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
      : "/events";

  if (!email || !password || email.length > 254 || password.length > 128) {
    return { error: "Email atau password tidak valid." };
  }

  try {
    await signIn("credentials", { email, password, redirectTo: callbackUrl });
  } catch (error) {
    if (error instanceof CredentialsSignin) {
      return {
        error: "Email atau password salah, atau akun tidak aktif.",
      };
    }

    throw error;
  }

  return {};
}
