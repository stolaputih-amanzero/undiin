import { ShieldAlert } from "lucide-react";
import { notFound } from "next/navigation";
import { getEventForPresentation } from "@/features/draws/operator-data";
import { PresentationLive } from "@/features/draws/presentation-live";
import { verifyPresentationAccess } from "@/lib/auth/presentation-token";

type Props = {
  params: Promise<{ eventId: string }>;
  searchParams: Promise<{ token?: string }>;
};

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export const dynamic = "force-dynamic";

export default async function PresentationPage({
  params,
  searchParams,
}: Props) {
  const [{ eventId }, query] = await Promise.all([params, searchParams]);
  if (!uuidPattern.test(eventId)) {
    notFound();
  }

  const access = await verifyPresentationAccess(eventId, query.token);
  if (!access.exists) {
    notFound();
  }

  if (!access.authorized) {
    return (
      <main className="presentation-page stage-standby">
        <div className="presentation-content">
          <div className="presentation-winner presentation-standby-card">
            <span className="presentation-winner-kicker">
              <ShieldAlert size={16} /> AKSES LAYAR PANGGUNG TERKUNCI
            </span>
            <strong>Tautan Proyektor Tidak Valid</strong>
            <small>
              Gunakan tautan resmi ber-token rahasia yang dibuka atau disalin
              dari Konsol Operator untuk menayangkan layar Big Screen acara ini.
            </small>
          </div>
        </div>
      </main>
    );
  }

  const data = await getEventForPresentation(eventId);
  if (!data) {
    notFound();
  }

  return (
    <PresentationLive
      eventId={eventId}
      initialSnapshot={data}
      presentationToken={access.canonicalToken}
    />
  );
}
