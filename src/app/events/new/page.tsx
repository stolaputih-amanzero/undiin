import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { EventForm } from "@/features/events/event-form";
import { createEvent } from "@/features/events/actions";
import { requirePageRole } from "@/lib/auth/require-role";

export default async function NewEventPage() {
  await requirePageRole(["ADMIN", "SUPER_ADMIN"]);
  return (
    <AppShell>
      <div className="back-link-wrap">
        <Link className="back-link" href="/events">
          <ArrowLeft size={15} /> Semua acara
        </Link>
      </div>
      <div className="page-heading">
        <div>
          <p className="eyebrow">MANAJEMEN ACARA</p>
          <h1>Buat acara</h1>
          <p className="page-description">
            Informasi awal disimpan sebagai draft. Pengaturan undian dapat
            dilengkapi sebelum data dikunci.
          </p>
        </div>
      </div>
      <section className="panel event-settings-panel">
        <EventForm action={createEvent} submitLabel="Buat acara" />
      </section>
    </AppShell>
  );
}
