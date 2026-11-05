import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./password";

describe("password hashing", () => {
  it("verifies correct passwords and rejects incorrect passwords", async () => {
    const hash = await hashPassword("long-and-unique-passphrase");

    expect(hash).not.toContain("long-and-unique-passphrase");
    await expect(
      verifyPassword("long-and-unique-passphrase", hash),
    ).resolves.toBe(true);
    await expect(verifyPassword("incorrect-password", hash)).resolves.toBe(
      false,
    );
  });

  it("rejects missing and malformed hashes without throwing", async () => {
    await expect(verifyPassword("some-password", null)).resolves.toBe(false);
    await expect(
      verifyPassword("some-password", "not-a-valid-hash"),
    ).resolves.toBe(false);
  });
});
