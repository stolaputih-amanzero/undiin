import { describe, expect, it, vi } from "vitest";
import { AuthError } from "@auth/core/errors";
import { authenticate } from "./actions";

vi.mock("@/auth", () => ({
  signIn: vi.fn(),
}));

import { signIn } from "@/auth";

describe("authenticate action", () => {
  it("rejects invalid or empty email and password", async () => {
    const formData = new FormData();
    formData.append("email", "");
    formData.append("password", "");

    const result = await authenticate({}, formData);
    expect(result.error).toBe("Email atau password tidak valid.");
  });

  it("handles CredentialsSignin and CallbackRouteError gracefully", async () => {
    const error = new AuthError("Callback route error");
    error.type = "CallbackRouteError";
    vi.mocked(signIn).mockRejectedValueOnce(error);

    const formData = new FormData();
    formData.append("email", "admin@undiin.local");
    formData.append("password", "wrongpassword");

    const result = await authenticate({}, formData);
    expect(result.error).toBe("Email atau password salah, atau akun tidak aktif.");
  });

  it("re-throws NEXT_REDIRECT error on successful login", async () => {
    const redirectError = new Error("NEXT_REDIRECT");
    (redirectError as unknown as { digest: string }).digest = "NEXT_REDIRECT;replace;/events;303;";
    vi.mocked(signIn).mockRejectedValueOnce(redirectError);

    const formData = new FormData();
    formData.append("email", "admin@undiin.local");
    formData.append("password", "correctpassword");

    await expect(authenticate({}, formData)).rejects.toThrow("NEXT_REDIRECT");
  });
});
