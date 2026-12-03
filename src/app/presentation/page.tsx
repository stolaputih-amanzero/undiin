import Link from "next/link";
import { asc, inArray } from "drizzle-orm";
import { AppShell } from "@/components/app-shell";
import { events } from "@/db/schema";
import { ensureEventPresentationToken } from "@/lib/auth/presentation-token";
import { requirePageRole } from "@/lib/auth/require-role";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function PresentationIndexPage() {
  await requirePageRole([
    "SUPER_ADMIN",
    "ADMIN",
    "OPERATOR",
    "AUDITOR",
    "VIEWER",
  ]);

  const activeEvents = await db
    .select({
      id: events.id,
      title: events.title,
      status: events.status,
      presentationToken: events.presentationToken,
    })
    .from(events)
    .where(inArray(events.status, ["LOCKED", "RUNNING"]))
    .orderBy(asc(events.title));

  const eventsWithTokens = await Promise.all(
    activeEvents.map(async (event) => ({
      ...event,
      token:
        event.presentationToken ??
        (await ensureEventPresentationToken(event.id)),
    })),
  );

  return (
    <AppShell>
      <div className="page-heading">
        <div>
          <p className="eyebrow">LAYAR BACA SAJA</p>
          <h1>Layar presentasi</h1>
          <p className="page-description">
            Pilih acara untuk membuka tautan layar Big Screen ber-token resmi.
          </p>
        </div>
      </div>
      <section className="panel operator-event-list">
        {eventsWithTokens.length === 0 ? (
          <p>Belum ada acara terkunci atau berlangsung.</p>
        ) : (
          <div className="operator-event-rows">
            {eventsWithTokens.map((event) => (
              <Link
                className="operator-event-row"
                href={
                  event.token
                    ? `/presentation/${event.id}?token=${encodeURIComponent(event.token)}`
                    : `/presentation/${event.id}`
                }
                key={event.id}
                target="_blank"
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
