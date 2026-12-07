import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { auth } from "@/auth";
import { notFound, redirect } from "next/navigation";
import { getCanonicalEventResults } from "@/features/events/results-export";
import { PrintResultsButton } from "@/features/events/print-results-button";
import { isUserRole } from "@/lib/auth/roles";

type Props = {
  params: Promise<{ eventId: string }>;
};

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function formatDate(date: Date | null) {
  if (!date) return "Tidak ditentukan";
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "long",
    timeZone: "Asia/Jakarta",
  }).format(date);
}

function formatDateTime(date: Date | null) {
  if (!date) return "—";
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  }).format(date);
}

export const dynamic = "force-dynamic";

export default async function PrintableEventResultsPage({ params }: Props) {
  const session = await auth();
  if (!session?.user?.id || !isUserRole(session.user.role)) {
    redirect("/login");
  }

  const { eventId } = await params;
  if (!uuidPattern.test(eventId)) notFound();

  const data = await getCanonicalEventResults(eventId);
  if (!data) notFound();

  return (
    <main className="official-results-page">
      <div className="official-results-actions">
        <Link className="back-link" href={`/events/${eventId}/results`}>
          <ArrowLeft size={15} /> Kembali ke hasil acara
        </Link>
        {(data.event.status === "COMPLETED" ||
          data.event.status === "ARCHIVED") && <PrintResultsButton />}
      </div>

      {data.event.status === "COMPLETED" || data.event.status === "ARCHIVED" ? (
        <>
          <header className="official-results-header">
            <p className="eyebrow">DOKUMEN RESMI</p>
            <h1>HASIL UNDIAN BERHADIAH</h1>
            <dl className="official-results-meta">
              <div>
                <dt>Nama Acara</dt>
                <dd>{data.event.title}</dd>
              </div>
              <div>
                <dt>Tanggal Acara</dt>
                <dd>{formatDate(data.event.eventAt)}</dd>
              </div>
              {data.event.location && (
                <div>
                  <dt>Tempat Pelaksanaan</dt>
                  <dd>{data.event.location}</dd>
                </div>
              )}
              <div>
                <dt>Status</dt>
                <dd>
                  {data.event.status === "ARCHIVED"
                    ? "ARCHIVED · HASIL COMPLETED"
                    : "COMPLETED"}
                </dd>
              </div>
            </dl>
          </header>

          <section className="official-results-section">
            <h2>RINGKASAN</h2>
            <dl className="official-results-summary">
              <div>
                <dt>Total hadiah</dt>
                <dd>{data.summary.totalPrizes}</dd>
              </div>
              <div>
                <dt>Total slot</dt>
                <dd>{data.summary.totalSlots}</dd>
              </div>
              <div>
                <dt>Total pemenang</dt>
                <dd>{data.summary.totalWinners}</dd>
              </div>
              {data.voidedWinners.length > 0 && (
                <div>
                  <dt>Total pembatalan</dt>
                  <dd>{data.voidedWinners.length}</dd>
                </div>
              )}
            </dl>
          </section>

          <section className="official-results-section">
            <h2>DAFTAR PEMENANG</h2>
            <div className="official-results-table-wrap">
              <table className="official-results-table">
                <thead>
                  <tr>
                    <th>No</th>
                    <th>Foto</th>
                    <th>Hadiah</th>
                    <th>Slot</th>
                    <th>Nomor Kupon</th>
                    <th>Nama</th>
                    <th>Strategi</th>
                    <th>Waktu</th>
                  </tr>
                </thead>
                <tbody>
                  {data.winners.length > 0 ? (
                    data.winners.map((winner, index) => (
                      <tr key={`${winner.couponNumber}-${index}`}>
                        <td>{index + 1}</td>
                        <td className="official-photo-col">
                          {winner.photoUrl ? (
                            <img
                              alt={`Foto ${winner.participant || "Pemenang"}`}
                              className="official-winner-photo"
                              src={winner.photoUrl}
                            />
                          ) : (
                            <span className="official-winner-no-photo">—</span>
                          )}
                        </td>
                        <td>{winner.prize}</td>
                        <td>{winner.slot ?? "—"}</td>
                        <td>{winner.couponNumber}</td>
                        <td>{winner.participant || "—"}</td>
                        <td>{winner.strategy}</td>
                        <td>{formatDateTime(winner.finalizedAt)}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={8}>Tidak ada pemenang final.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {data.voidedWinners.length > 0 && (
            <section className="official-results-section">
              <h2>PEMBATALAN PEMENANG &amp; KOREKSI HASIL</h2>
              <div className="official-results-table-wrap">
                <table className="official-results-table">
                  <thead>
                    <tr>
                      <th>No</th>
                      <th>Hadiah</th>
                      <th>Slot</th>
                      <th>Nomor Kupon</th>
                      <th>Nama Peserta</th>
                      <th>Status Koreksi</th>
                      <th>Alasan Pembatalan</th>
                      <th>Dicatat Oleh</th>
                      <th>Waktu</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.voidedWinners.map((item, index) => (
                      <tr key={`${item.couponNumber}-${index}`}>
                        <td>{index + 1}</td>
                        <td>{item.prize}</td>
                        <td>{item.slot ?? "—"}</td>
                        <td>{item.couponNumber}</td>
                        <td>{item.participant || "—"}</td>
                        <td>{item.modeLabel}</td>
                        <td>{item.reason || "—"}</td>
                        <td>{item.actorName || "—"}</td>
                        <td>{formatDateTime(item.voidedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <footer className="official-results-footer">
            Dokumen ini dihasilkan dari hasil final sistem.
          </footer>
        </>
      ) : (
        <section className="official-results-unavailable">
          <h1>Laporan resmi belum tersedia</h1>
          <p>
            Cetak atau simpan PDF hanya tersedia setelah acara berstatus
            COMPLETED.
          </p>
        </section>
      )}
    </main>
  );
}
