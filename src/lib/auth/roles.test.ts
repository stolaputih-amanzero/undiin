import { describe, expect, it } from "vitest";
import { canManageEvents, canOperateDraw, isUserRole } from "./roles";

describe("database roles", () => {
  it("validates only supported roles", () => {
    expect(isUserRole("SUPER_ADMIN")).toBe(true);
    expect(isUserRole("VIEWER")).toBe(true);
    expect(isUserRole("OWNER")).toBe(false);
    expect(isUserRole(undefined)).toBe(false);
  });

  it("allows operators to draw but not manage event configuration", () => {
    expect(canManageEvents("OPERATOR")).toBe(false);
    expect(canOperateDraw("OPERATOR")).toBe(true);
    expect(canManageEvents("ADMIN")).toBe(true);
    expect(canOperateDraw("AUDITOR")).toBe(false);
  });
});
