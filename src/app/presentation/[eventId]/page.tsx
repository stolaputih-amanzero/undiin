import { notFound } from "next/navigation";
import { getEventForPresentation } from "@/features/draws/operator-data";
import { PresentationLive } from "@/features/draws/presentation-live";

type Props = { params: Promise<{ eventId: string }> };

export const dynamic = "force-dynamic";
export default async function PresentationPage({ params }: Props) {
  const { eventId } = await params;
  const data = await getEventForPresentation(eventId);
  if (!data) notFound();
  return <PresentationLive eventId={eventId} initialSnapshot={data} />;
}
