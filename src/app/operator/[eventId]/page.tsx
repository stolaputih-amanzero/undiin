import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { OperatorConsole } from "@/features/draws/operator-console";
import { getOperatorSnapshot } from "@/features/draws/operator-data";
import { requirePageRole } from "@/lib/auth/require-role";

type Props = {
  params: Promise<{ eventId: string }>;
};

export default async function OperatorEventPage({ params }: Props) {
  await requirePageRole(["SUPER_ADMIN", "ADMIN", "OPERATOR"]);
  const { eventId } = await params;
  const snapshot = await getOperatorSnapshot(eventId);
  if (!snapshot) {
    notFound();
  }

  return (
    <AppShell defaultCollapsed>
      <OperatorConsole eventId={eventId} initialSnapshot={snapshot} />
    </AppShell>
  );
}
