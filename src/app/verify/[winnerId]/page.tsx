import { eq } from "drizzle-orm";
import {
  CheckCircle2,
  Clock,
  Dices,
  Gift,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  Ticket,
  Trophy,
  User,
} from "lucide-react";
import { notFound } from "next/navigation";
import {
  coupons,
  draws,
  events,
  prizes,
  prizeSlots,
  winners,
} from "@/db/schema";
import { db } from "@/lib/db";

type Props = {
  params: Promise<{ winnerId: string }>;
};

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function formatDateTimeWib(date: Date | null | undefined): string {
  if (!date) return "—";
  return (
    new Intl.DateTimeFormat("id-ID", {
      dateStyle: "long",
      timeStyle: "medium",
      timeZone: "Asia/Jakarta",
    }).format(date) + " WIB"
  );
}

export const dynamic = "force-dynamic";

export default async function PublicWinnerVerificationPage({ params }: Props) {
  const { winnerId } = await params;
  if (!uuidPattern.test(winnerId)) {
    notFound();
  }

  const [record] = await db
    .select({
      winnerId: winners.id,
      status: winners.status,
      voidedAt: winners.voidedAt,
      voidReason: winners.voidReason,
      eventTitle: events.title,
      eventLocation: events.location,
      eventAt: events.eventAt,
      couponNumber: coupons.couponNumber,
      holderName: coupons.holderName,
      prizeName: prizes.name,
      prizeCategory: prizes.category,
      prizeTier: prizes.tier,
      slotNumber: prizeSlots.slotNumber,
      strategy: draws.strategy,
      sequenceNo: draws.sequenceNo,
      finalizedAt: draws.finalizedAt,
      createdAt: winners.createdAt,
    })
    .from(winners)
    .innerJoin(events, eq(winners.eventId, events.id))
    .innerJoin(draws, eq(winners.drawId, draws.id))
    .innerJoin(coupons, eq(winners.couponId, coupons.id))
    .innerJoin(prizes, eq(winners.prizeId, prizes.id))
    .leftJoin(prizeSlots, eq(draws.prizeSlotId, prizeSlots.id))
    .where(eq(winners.id, winnerId))
    .limit(1);

  if (!record) {
    notFound();
  }

  const isConfirmed = record.status === "CONFIRMED";

  return (
    <main className="verify-page">
      <section className="verify-card">
        <div className="verify-brand">
          <Gift size={18} />
          <span>UNDIIN · VERIFIKASI SERTIFIKAT RESMI</span>
        </div>

        <div
          className={`verify-status-banner ${isConfirmed ? "confirmed" : "voided"}`}
        >
          {isConfirmed ? (
            <CheckCircle2 size={24} />
          ) : (
            <ShieldAlert size={24} />
          )}
          <div>
            <strong>
              {isConfirmed
                ? "TERVERIFIKASI SAH & BERLAKU"
                : "PEMENANG DIBATALKAN (VOID)"}
            </strong>
            <small>
              {isConfirmed
                ? "Catatan pengesahan cocok dengan audit log resmi server."
                : `Dibatalkan pada ${formatDateTimeWib(record.voidedAt)}${record.voidReason ? ` · ${record.voidReason}` : ""}`}
            </small>
          </div>
        </div>

        <div className="verify-hero">
          <span className="verify-coupon-label">
            <Ticket size={14} /> NOMOR KUPON
          </span>
          <strong className="verify-coupon-number">
            {record.couponNumber}
          </strong>
          <span className="verify-holder-name">
            {record.holderName || "Pemegang Kupon Terverifikasi"}
          </span>
        </div>

        <dl className="verify-details">
          <div>
            <dt>
              <Trophy size={14} /> Hadiah
            </dt>
            <dd>
              {record.prizeName} (Tier {record.prizeTier}
              {record.slotNumber ? ` · Slot #${record.slotNumber}` : ""})
            </dd>
          </div>
          <div>
            <dt>
              <User size={14} /> Acara Resmi
            </dt>
            <dd>{record.eventTitle}</dd>
          </div>
          {record.eventLocation && (
            <div>
              <dt>
                <MapPin size={14} /> Lokasi
              </dt>
              <dd>{record.eventLocation}</dd>
            </div>
          )}
          <div>
            <dt>
              <Clock size={14} /> Waktu Pengesahan
            </dt>
            <dd>
              {formatDateTimeWib(record.finalizedAt ?? record.createdAt)}
            </dd>
          </div>
          <div>
            <dt>
              <Dices size={14} /> Metode &amp; Putaran
            </dt>
            <dd>
              {record.strategy === "HYBRID"
                ? "Hybrid Pemerataan Blok"
                : "CSPRNG Random"}{" "}
              · Putaran #{record.sequenceNo}
            </dd>
          </div>
          <div>
            <dt>
              <ShieldCheck size={14} /> ID Audit Pemenang
            </dt>
            <dd className="verify-id-code">{record.winnerId.toUpperCase()}</dd>
          </div>
        </dl>
      </section>
    </main>
  );
}

