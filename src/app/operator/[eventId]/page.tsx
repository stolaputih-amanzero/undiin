import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { OperatorConsole } from "@/features/draws/operator-console";
import { getOperatorSnapshot } from "@/features/draws/operator-data";

type Props = {
  params: Promise<{ eventId: string }>;
};

export default async function OperatorEventPage({ params }: Props) {
  const { eventId } = await params;
  const snapshot = await getOperatorSnapshot(eventId);
  if (!snapshot) {
    notFound();
  }

  return (
    <AppShell>
      <OperatorConsole eventId={eventId} initialSnapshot={snapshot} />
    </AppShell>
  );
}
