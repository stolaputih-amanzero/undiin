import Link from "next/link";
import { and, count, desc, ilike, or } from "drizzle-orm";
import {
  ArrowRight,
  CalendarDays,
  CirclePlus,
  Search,
  Ticket,
} from "lucide-react";
import { auth } from "@/auth";
import { AppShell } from "@/components/app-shell";
import { coupons, events, prizes } from "@/db/schema";
import { db } from "@/lib/db";
import { canManageEvents } from "@/lib/auth/roles";

export const dynamic = "force-dynamic";

type Props = {
  searchParams: Promise<{ q?: string }>;
};

const statusLabels = {
  DRAFT: "Draft",
  READY: "Siap dimulai",
  LOCKED: "Dikunci",
  RUNNING: "Berlangsung",
  COMPLETED: "Selesai",
  ARCHIVED: "Diarsipkan",
} as const;

function formatEventDate(date: Date | null) {
  if (!date) {
    return "Belum ditentukan";
  }

  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  }).format(date);
}

export default async function EventsPage({ searchParams }: Props) {
  const session = await auth();
  const canCreate = canManageEvents(session?.user?.role);
  const { q = "" } = await searchParams;
  const search = q.trim().slice(0, 100);
  const searchFilter = search
    ? or(
        ilike(events.title, `%${search.replace(/[%_\\]/g, "\\$&")}%`),
        ilike(events.description, `%${search.replace(/[%_\\]/g, "\\$&")}%`),
      )
    : undefined;
  const where = searchFilter ? and(searchFilter) : undefined;

  const [eventRows, couponCounts, prizeCounts] = await Promise.all([
    db
      .select()
      .from(events)
      .where(where)
      .orderBy(desc(events.createdAt))
      .limit(100),
    db
      .select({ eventId: coupons.eventId, total: count() })
      .from(coupons)
      .groupBy(coupons.eventId),
    db
      .select({ eventId: prizes.eventId, total: count() })
      .from(prizes)
      .groupBy(prizes.eventId),
  ]);
  const couponCountsByEvent = new Map(
    couponCounts.map(({ eventId, total }) => [eventId, total]),
  );
  const prizeCountsByEvent = new Map(
    prizeCounts.map(({ eventId, total }) => [eventId, total]),
  );

  return (
    <AppShell>
      <div className="page-heading">
        <div>
          <p className="eyebrow">MANAJEMEN ACARA</p>
          <h1>Acara undian</h1>
          <p className="page-description">
            Kelola seluruh acara undian, jadwal pelaksanaan, daftar kupon, dan hadiah.
          </p>
        </div>
        {canCreate && (
          <Link className="button button-primary" href="/events/new">
            <CirclePlus size={17} /> Buat acara
          </Link>
        )}
      </div>

      <section className="panel events-panel">
        <div className="events-toolbar">
          <p className="events-result-count">
            {eventRows.length} acara
            {eventRows.length === 100 ? " (maks. 100)" : ""}
          </p>
          <form action="/events" className="table-search" role="search">
            <Search size={16} />
            <input
              defaultValue={search}
              maxLength={100}
              name="q"
              placeholder="Cari acara..."
              aria-label="Cari acara"
            />
            <button type="submit">Cari</button>
          </form>
        </div>
        {eventRows.length > 0 ? (
          <>
            <div className="events-table-wrap">
              <table className="events-table">
                <thead>
                  <tr>
                    <th>NAMA ACARA</th>
                    <th>TANGGAL</th>
                    <th>STATUS</th>
                    <th>KUPON</th>
                    <th>HADIAH</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {eventRows.map((event, index) => (
                    <tr key={event.id}>
                      <td>
                        <Link
                          className="event-title-link"
                          href={`/events/${event.id}`}
                        >
                          <span
                            className={`event-mini-icon event-mini-${(index % 3) + 1}`}
                          >
                            <Ticket size={17} />
                          </span>
                          <span>
                            <strong>{event.title}</strong>
                            <small>{event.description || "—"}</small>
                          </span>
                        </Link>
                      </td>
                      <td>
                        <span className="table-date">
                          <CalendarDays size={15} />
                          {formatEventDate(event.eventAt)}
                        </span>
                      </td>
                      <td>
                        <span
                          className={`status-pill status-${event.status.toLowerCase()}`}
                        >
                          <span />
                          {statusLabels[event.status]}
                        </span>
                      </td>
                      <td>{(couponCountsByEvent.get(event.id) ?? 0).toLocaleString("id-ID")}</td>
                      <td>{(prizeCountsByEvent.get(event.id) ?? 0).toLocaleString("id-ID")}</td>
                      <td>
                        <Link
                          className="row-action"
                          href={`/events/${event.id}`}
                          aria-label={`Buka ${event.title}`}
                        >
                          <ArrowRight size={17} />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="table-footer">
              <span>
                Menampilkan {eventRows.length} acara
                {search ? ` untuk “${search}”` : ""}
              </span>
            </div>
          </>
        ) : (
          <div className="empty-state">
            <Ticket size={28} />
            <h2>{search ? "Acara tidak ditemukan" : "Belum ada acara"}</h2>
            <p>
              {search
                ? "Coba kata kunci lain."
                : "Buat acara pertama untuk mulai menyiapkan undian."}
            </p>
            {!search && canCreate && (
              <Link className="button button-primary" href="/events/new">
                <CirclePlus size={16} /> Buat acara pertama
              </Link>
            )}
          </div>
        )}
      </section>
    </AppShell>
  );
}
