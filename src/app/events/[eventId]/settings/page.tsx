import Link from "next/link";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { EventSubnav } from "@/components/event-subnav";
import { AnimationSettingsForm } from "@/features/events/animation-settings-form";
import { DrawStrategyForm } from "@/features/events/draw-strategy-form";
import { EventForm } from "@/features/events/event-form";
import { updateEvent } from "@/features/events/actions";
import { eventConfigs, events } from "@/db/schema";
import { db } from "@/lib/db";

type Props = {
  params: Promise<{ eventId: string }>;
};

function toWibInputValue(date: Date | null): string {
  if (!date) {
    return "";
  }

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((value) => value.type === type)?.value ?? "";

  return `${part("year")}-${part("month")}-${part("day")}T${part("hour")}:${part("minute")}`;
}

export default async function EventSettingsPage({ params }: Props) {
  const { eventId } = await params;

  if (!/^[0-9a-f-]{36}$/i.test(eventId)) {
    notFound();
  }

  const [eventRows, configRows] = await Promise.all([
    db.select().from(events).where(eq(events.id, eventId)).limit(1),
    db
      .select()
      .from(eventConfigs)
      .where(eq(eventConfigs.eventId, eventId))
      .limit(1),
  ]);
  const [event] = eventRows;
  const [config] = configRows;

  if (!event) {
    notFound();
  }

  if (event.status !== "DRAFT" && event.status !== "READY") {
    notFound();
  }

  return (
    <AppShell>
      <div className="back-link-wrap">
        <Link className="back-link" href={`/events/${event.id}`}>
          <ArrowLeft size={15} /> Ringkasan acara
        </Link>
      </div>
      <div className="page-heading">
        <div>
          <p className="eyebrow">PENGATURAN ACARA</p>
          <h1>{event.title}</h1>
          <p className="page-description">
            Perubahan tercatat di audit log. Acara terkunci tidak dapat diubah.
          </p>
        </div>
      </div>

      <EventSubnav active="settings" eventId={event.id} status={event.status} />

      <section
        className="panel event-settings-panel strategy-settings-panel"
        id="strategi-undian"
      >
        <div className="settings-section-heading">
          <p className="eyebrow">PENGATURAN UNDIAN</p>
          <h2>Strategi undian</h2>
          <p>
            Pilih cara pemilihan kupon. Strategi default adalah Random; Hybrid
            menerapkan pemerataan blok hanya untuk hadiah kategori Hiburan.
          </p>
        </div>
        <DrawStrategyForm
          canEdit
          drawStrategy={config?.drawStrategy ?? "RANDOM"}
          eventId={event.id}
        />
      </section>
      <section className="panel event-settings-panel">
        <div className="settings-section-heading">
          <p className="eyebrow">INFORMASI DAN KEBIJAKAN</p>
          <h2>Informasi acara</h2>
          <p>
            Atur informasi dasar dan kebijakan apakah peserta boleh menang lebih
            dari sekali.
          </p>
        </div>
        <EventForm
          action={updateEvent}
          initialValues={{
            eventId: event.id,
            title: event.title,
            description: event.description ?? "",
            eventAt: toWibInputValue(event.eventAt),
            allowRepeatWinner: config?.allowRepeatWinner ?? false,
          }}
          submitLabel="Simpan perubahan"
        />
      </section>
      <section className="panel event-settings-panel strategy-settings-panel">
        <div className="settings-section-heading">
          <p className="eyebrow">PRESENTASI</p>
          <h2>Animasi undian</h2>
          <p>
            Pengaturan ini hanya mengubah pengalaman visual dan audio, bukan
            probabilitas atau pemilihan kupon.
          </p>
        </div>
        <AnimationSettingsForm
          confettiEnabled={config?.animationConfig.confettiEnabled !== false}
          eventId={event.id}
          soundEnabled={config?.animationConfig.soundEnabled !== false}
        />
      </section>
    </AppShell>
  );
}
