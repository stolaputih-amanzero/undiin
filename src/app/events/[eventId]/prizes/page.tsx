import Link from "next/link";
import { asc, count, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { ArrowLeft, Gift } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { EventSubnav } from "@/components/event-subnav";
import { PrizeEditor } from "@/features/prizes/prize-management";
import { events, prizes, prizeSlots } from "@/db/schema";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth/require-role";

type Props = {
  params: Promise<{ eventId: string }>;
};

const prizeStatusLabels = {
  ACTIVE: "Aktif",
  INACTIVE: "Nonaktif",
  COMPLETED: "Selesai",
} as const;

export default async function EventPrizesPage({ params }: Props) {
  await requireRole(["ADMIN", "SUPER_ADMIN"]);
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

  const canEdit = event.status === "DRAFT" || event.status === "READY";
  const slotCounts = new Map(
    slotRows.map(({ prizeId, total }) => [prizeId, total]),
  );
  const totalActiveSlots = prizeRows
    .filter((prize) => prize.status === "ACTIVE")
    .reduce((total, prize) => total + (slotCounts.get(prize.id) ?? 0), 0);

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

      <EventSubnav active="prizes" eventId={event.id} status={event.status} />

      {canEdit && (
        <section className="panel prize-create-panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">HADIAH BARU</p>
              <h2>Tambahkan hadiah</h2>
            </div>
          </div>
          <PrizeEditor eventId={eventId} />
        </section>
      )}

      <section className="panel prize-list-panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">DAFTAR HADIAH</p>
            <h2>Hadiah terkonfigurasi</h2>
          </div>
          <span className="readiness-score">{prizeRows.length}</span>
        </div>
        {prizeRows.length ? (
          <div className="prize-management-list">
            {prizeRows.map((prize) => {
              const slotCount = slotCounts.get(prize.id) ?? 0;
              return (
                <article className="prize-management-item" key={prize.id}>
                  <div className="prize-management-heading">
                    <span className="detail-prize-icon">
                      <Gift size={16} />
                    </span>
                    <div>
                      <h3>{prize.name}</h3>
                      <p>
                        {prize.category || "Tanpa kategori"} · Tier {prize.tier}{" "}
                        · Urutan {prize.drawOrder}
                      </p>
                    </div>
                    <span
                      className={`status-pill status-${prize.status.toLowerCase()}`}
                    >
                      <span />
                      {prizeStatusLabels[prize.status]}
                    </span>
                  </div>
                  <p className="prize-slot-summary">
                    {slotCount} dari {prize.quantity} slot tersimpan
                    {slotCount > 0
                      ? ` · Slot #1–#${slotCount}`
                      : " · Slot belum dibuat"}
                  </p>
                  {canEdit && prize.status !== "COMPLETED" ? (
                    <PrizeEditor
                      eventId={eventId}
                      prize={{
                        ...prize,
                        slotCount,
                      }}
                    />
                  ) : (
                    <p className="event-locked-note">
                      {prize.status === "COMPLETED"
                        ? "Hadiah yang sudah selesai tidak dapat diubah."
                        : "Hadiah tidak dapat diubah setelah acara dikunci."}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        ) : (
          <p className="event-description">
            Belum ada hadiah. Tambahkan hadiah agar acara dapat lolos preflight.
          </p>
        )}
      </section>
      {!canEdit && (
        <p className="event-locked-note">
          Konfigurasi hadiah acara {event.status.toLowerCase()} hanya dapat
          dilihat.
        </p>
      )}
    </AppShell>
  );
}
