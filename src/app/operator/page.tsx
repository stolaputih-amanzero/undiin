import Link from "next/link";
import { asc, inArray } from "drizzle-orm";
import { ArrowRight, CalendarClock, MonitorPlay } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { events } from "@/db/schema";
import { requirePageRole } from "@/lib/auth/require-role";
import { db } from "@/lib/db";

// Operator bergantung pada session dan state PostgreSQL saat request.
// Jangan prerender halaman ini saat next build.
export const dynamic = "force-dynamic";

export default async function OperatorPage() {
  await requirePageRole(["SUPER_ADMIN", "ADMIN", "OPERATOR"]);
  const activeEvents = await db
    .select({
      id: events.id,
      title: events.title,
      eventAt: events.eventAt,
      status: events.status,
    })
    .from(events)
    .where(inArray(events.status, ["LOCKED", "RUNNING"]))
    .orderBy(asc(events.eventAt), asc(events.title));

  return (
    <AppShell>
      <div className="page-heading">
        <div>
          <p className="eyebrow">RUANG KENDALI</p>
          <h1>Konsol operator</h1>
          <p className="page-description">
            Pilih acara yang sudah dikunci untuk mengelola pengundian.
          </p>
        </div>
      </div>

      {activeEvents.length === 0 ? (
        <section className="panel operator-empty">
          <h2>Belum ada acara yang siap dioperasikan</h2>
          <p>
            Acara akan muncul di sini setelah dikunci dan siap untuk pengundian.
          </p>
          <Link className="button button-quiet" href="/events">
            Lihat acara
          </Link>
        </section>
      ) : (
        <section className="panel operator-event-list">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">ACARA TERSEDIA</p>
              <h2>Pilih acara</h2>
            </div>
            <MonitorPlay size={19} />
          </div>
          <div className="operator-event-rows">
            {activeEvents.map((event) => (
              <Link
                className="operator-event-row"
                href={`/operator/${event.id}`}
                key={event.id}
              >
                <span>
                  <strong>{event.title}</strong>
                  <small>
                    <CalendarClock size={14} />
                    {event.eventAt
                      ? new Intl.DateTimeFormat("id-ID", {
                          dateStyle: "long",
                          timeStyle: "short",
                          timeZone: "Asia/Jakarta",
                        }).format(event.eventAt)
                      : "Tanggal acara belum ditentukan"}
                  </small>
                </span>
                <span className="operator-event-status">
                  {event.status === "RUNNING" ? "Berlangsung" : "Terkunci"}
                  <ArrowRight size={16} />
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </AppShell>
  );
}
