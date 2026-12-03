import Link from "next/link";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { ArrowLeft, Dices, FileText, Sparkles } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { EventSubnav } from "@/components/event-subnav";
import { AnimationSettingsForm } from "@/features/events/animation-settings-form";
import { DrawStrategyForm } from "@/features/events/draw-strategy-form";
import { getHybridCategories } from "@/features/events/draw-strategy";
import { EventForm } from "@/features/events/event-form";
import { StageBrandingForm } from "@/features/events/stage-branding-form";
import { parseStageTheme } from "@/features/events/stage-theme";
import { updateEvent } from "@/features/events/actions";
import { requirePageRole } from "@/lib/auth/require-role";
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
  await requirePageRole(["ADMIN", "SUPER_ADMIN"]);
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

  const stageTheme = parseStageTheme(event.themeJson);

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
          <h1>Pengaturan — {event.title}</h1>
          <p className="page-description">
            Kelola konfigurasi identitas acara, algoritma undian, dan efek presentasi Big Screen.
          </p>
        </div>
      </div>

      <EventSubnav active="settings" eventId={event.id} status={event.status} />

      {/* Quick Settings Section Navigation */}
      <nav aria-label="Navigasi Pengaturan" className="settings-nav-bar">
        <a className="settings-nav-pill" href="#informasi-acara">
          <FileText size={14} /> Informasi Acara
        </a>
        <a className="settings-nav-pill" href="#strategi-undian">
          <Dices size={14} /> Strategi Undian
        </a>
        <a className="settings-nav-pill" href="#animasi-undian">
          <Sparkles size={14} /> Animasi & Presentasi
        </a>
        <a className="settings-nav-pill" href="#tema-panggung">
          <Sparkles size={14} /> Tema & Logo Panggung
        </a>
      </nav>

      {/* Section 1: Informasi Acara */}
      <section
        className="panel event-settings-panel"
        id="informasi-acara"
      >
        <div className="settings-section-heading">
          <div className="settings-section-icon-badge icon-badge-indigo">
            <FileText size={20} />
          </div>
          <div>
            <p className="eyebrow">INFORMASI DAN KEBIJAKAN</p>
            <h2>Informasi Acara</h2>
            <p>
              Atur nama resmi acara, jadwal pelaksanaan di zona WIB, dan kebijakan pembagian pemenang undian.
            </p>
          </div>
        </div>
        <EventForm
          action={updateEvent}
          initialValues={{
            eventId: event.id,
            title: event.title,
            location: event.location ?? "",
            description: event.description ?? "",
            eventAt: toWibInputValue(event.eventAt),
            allowRepeatWinner: config?.allowRepeatWinner ?? false,
          }}
          submitLabel="Simpan Perubahan Informasi"
        />
      </section>

      {/* Section 2: Strategi Undian */}
      <section
        className="panel event-settings-panel strategy-settings-panel"
        id="strategi-undian"
      >
        <div className="settings-section-heading">
          <div className="settings-section-icon-badge icon-badge-emerald">
            <Dices size={20} />
          </div>
          <div>
            <p className="eyebrow">PENGATURAN ALGORITMA</p>
            <h2>Strategi Undian</h2>
            <p>
              Tentukan metode pemilihan kupon: Random murni atau Hybrid dengan pemerataan blok kupon adil untuk hadiah hiburan.
            </p>
          </div>
        </div>
        <DrawStrategyForm
          canEdit
          drawStrategy={config?.drawStrategy ?? "RANDOM"}
          eventId={event.id}
          hybridCategories={getHybridCategories(config?.blockStrategy)}
        />
      </section>

      {/* Section 3: Animasi Undian & Presentasi */}
      <section
        className="panel event-settings-panel strategy-settings-panel"
        id="animasi-undian"
      >
        <div className="settings-section-heading">
          <div className="settings-section-icon-badge icon-badge-amber">
            <Sparkles size={20} />
          </div>
          <div>
            <p className="eyebrow">PENGALAMAN PRESENTASI</p>
            <h2>Animasi & Layar Presentasi</h2>
            <p>
              Kustomisasi pengalaman audio visual penonton di panggung Big Screen (efek suara dan confetti kemenangan).
            </p>
          </div>
        </div>
        <AnimationSettingsForm
          confettiEnabled={config?.animationConfig.confettiEnabled !== false}
          eventId={event.id}
          initialFanfareAudioUrl={
            typeof config?.animationConfig.fanfareAudioUrl === "string"
              ? config.animationConfig.fanfareAudioUrl
              : null
          }
          initialLockAudioUrl={
            typeof config?.animationConfig.lockAudioUrl === "string"
              ? config.animationConfig.lockAudioUrl
              : null
          }
          initialRollingAudioUrl={
            typeof config?.animationConfig.rollingAudioUrl === "string"
              ? config.animationConfig.rollingAudioUrl
              : null
          }
          soundEnabled={config?.animationConfig.soundEnabled !== false}
        />
      </section>

      {/* Section 4: Tema & Logo Panggung */}
      <section
        className="panel event-settings-panel"
        id="tema-panggung"
      >
        <div className="settings-section-heading">
          <div className="settings-section-icon-badge icon-badge-indigo">
            <Sparkles size={20} />
          </div>
          <div>
            <p className="eyebrow">BRANDING & VISUAL</p>
            <h2>Tema &amp; Logo Panggung</h2>
            <p>
              Unggah logo acara dan pilih tema visual layar Big Screen yang sesuai dengan karakter acara Anda.
            </p>
          </div>
        </div>
        <StageBrandingForm
          eventId={event.id}
          initialLogoUrl={event.logoUrl}
          initialPreset={stageTheme.preset}
          initialTagline={stageTheme.tagline}
        />
      </section>
    </AppShell>
  );
}
