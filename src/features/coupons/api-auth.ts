import { auth } from "@/auth";
import type { UserRole } from "@/db/schema";
import { isUserRole } from "@/lib/auth/roles";

const managers: readonly UserRole[] = ["ADMIN", "SUPER_ADMIN"];
const readers: readonly UserRole[] = ["SUPER_ADMIN", "ADMIN"];

export async function authorizeCoupons(
  mode: "read" | "manage",
): Promise<
  | { actor: { id: string; role: string }; response: null }
  | { actor: null; response: Response }
> {
  const session = await auth();
  const user = session?.user;

  if (!user?.id || !isUserRole(user.role)) {
    return {
      actor: null,
      response: Response.json(
        { error: "Silakan masuk terlebih dahulu." },
        { status: 401 },
      ),
    };
  }

  const allowed = mode === "manage" ? managers : readers;
  if (!allowed.includes(user.role)) {
    return {
      actor: null,
      response: Response.json(
        { error: "Anda tidak memiliki akses." },
        { status: 403 },
      ),
    };
  }

  return { actor: { id: user.id, role: user.role }, response: null };
}
