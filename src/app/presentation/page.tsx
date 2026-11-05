import Link from "next/link";
import { asc, inArray } from "drizzle-orm";
import { AppShell } from "@/components/app-shell";
import { events } from "@/db/schema";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function PresentationIndexPage() {
  const activeEvents = await db
    .select({
      id: events.id,
      title: events.title,
      status: events.status,
    })
    .from(events)
    .where(inArray(events.status, ["LOCKED", "RUNNING"]))
    .orderBy(asc(events.title));

  return (
    <AppShell>
      <div className="page-heading">
        <div>
          <p className="eyebrow">LAYAR BACA SAJA</p>
          <h1>Layar presentasi</h1>
          <p className="page-description">
            Pilih acara untuk menampilkan pemenang yang sudah difinalisasi.
          </p>
        </div>
      </div>
      <section className="panel operator-event-list">
        {activeEvents.length === 0 ? (
          <p>Belum ada acara terkunci atau berlangsung.</p>
        ) : (
          <div className="operator-event-rows">
            {activeEvents.map((event) => (
              <Link
                className="operator-event-row"
                href={`/presentation/${event.id}`}
                key={event.id}
              >
                <span>
                  <strong>{event.title}</strong>
                  <small>
                    {event.status === "RUNNING" ? "Berlangsung" : "Terkunci"}
                  </small>
                </span>
                <span className="operator-event-status">Buka layar</span>
              </Link>
            ))}
          </div>
        )}
      </section>
    </AppShell>
  );
}
