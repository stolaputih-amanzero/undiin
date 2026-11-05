import type { UserRole } from "@/db/schema";

export function isUserRole(value: unknown): value is UserRole {
  return (
    value === "SUPER_ADMIN" ||
    value === "ADMIN" ||
    value === "OPERATOR" ||
    value === "AUDITOR" ||
    value === "VIEWER"
  );
}

export function canManageEvents(role: unknown): boolean {
  return role === "ADMIN" || role === "SUPER_ADMIN";
}

export function canOperateDraw(role: unknown): boolean {
  return canManageEvents(role) || role === "OPERATOR";
}
