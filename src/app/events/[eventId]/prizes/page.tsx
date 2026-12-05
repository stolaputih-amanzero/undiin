import Link from "next/link";
import { asc, count, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { EventSubnav } from "@/components/event-subnav";
import {
  ConfiguredPrizesByTier,
  PrizeCreateSection,
  PrizeReorderBar,
} from "@/features/prizes/prize-management";
import { events, prizes, prizeSlots } from "@/db/schema";
import { db } from "@/lib/db";
import { requirePageRole } from "@/lib/auth/require-role";

type Props = {
  params: Promise<{ eventId: string }>;
};

export default async function EventPrizesPage({ params }: Props) {
  const actor = await requirePageRole([
    "ADMIN",
    "SUPER_ADMIN",
    "OPERATOR",
    "AUDITOR",
    "VIEWER",
  ]);
  const { eventId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(eventId)) {
    notFound();
  }

  const [eventRows, prizeRows, slotRows] = await Promise.all([
    db.select().from(events).where(eq(events.id, eventId)).limit(1),
    db
      .select()
      .from(prizes)
      .where(eq(prizes.eventId, eventId))
      .orderBy(asc(prizes.status), asc(prizes.drawOrder)),
    db
      .select({ prizeId: prizeSlots.prizeId, total: count() })
      .from(prizeSlots)
      .innerJoin(prizes, eq(prizeSlots.prizeId, prizes.id))
      .where(eq(prizes.eventId, eventId))
      .groupBy(prizeSlots.prizeId),
  ]);
  const [event] = eventRows;
  if (!event) {
    notFound();
  }

  const isAdmin = actor.role === "ADMIN" || actor.role === "SUPER_ADMIN";
  const canEdit =
    isAdmin && (event.status === "DRAFT" || event.status === "READY");
  const slotCounts = new Map(
    slotRows.map(({ prizeId, total }) => [prizeId, total]),
  );
  const totalActiveSlots = prizeRows
    .filter((prize) => prize.status === "ACTIVE")
    .reduce((total, prize) => total + (slotCounts.get(prize.id) ?? 0), 0);
  const nextDrawOrder =
    prizeRows.length > 0
      ? Math.max(...prizeRows.map((p) => p.drawOrder)) + 1
      : 1;

  return (
    <AppShell>
      <div className="back-link-wrap">
        <Link className="back-link" href={`/events/${eventId}`}>
          <ArrowLeft size={15} /> Ringkasan acara
        </Link>
      </div>
      <div className="page-heading">
        <div>
          <p className="eyebrow">KONFIGURASI HADIAH</p>
          <h1>Hadiah — {event.title}</h1>
          <p className="page-description">
            Kuantitas hadiah disimpan sebagai slot bernomor yang akan menjadi
            target undian. Kategori dapat dikembangkan sesuai kebutuhan acara.
          </p>
        </div>
        <span className="readiness-score">{totalActiveSlots} slot aktif</span>
      </div>

      <EventSubnav
        active="prizes"
        eventId={event.id}
        presentationToken={event.presentationToken}
        status={event.status}
      />

      {canEdit && (
        <PrizeCreateSection
          defaultDrawOrder={nextDrawOrder}
          eventId={eventId}
        />
      )}

      <section className="panel prize-list-panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">DAFTAR HADIAH</p>
            <h2>Hadiah terkonfigurasi</h2>
          </div>
          <span className="readiness-score">{prizeRows.length} hadiah</span>
        </div>
        <PrizeReorderBar
          canEdit={canEdit}
          eventId={eventId}
          totalPrizes={prizeRows.length}
        />
        <ConfiguredPrizesByTier
          canEdit={canEdit}
          defaultDrawOrder={nextDrawOrder}
          eventId={eventId}
          prizes={prizeRows.map((prize) => ({
            ...prize,
            slotCount: slotCounts.get(prize.id) ?? 0,
          }))}
        />
      </section>
      {!canEdit && (
        <p className="event-locked-note">
          Konfigurasi hadiah untuk acara yang sudah dikunci atau berlangsung hanya dapat dilihat.
        </p>
      )}
    </AppShell>
  );
}
