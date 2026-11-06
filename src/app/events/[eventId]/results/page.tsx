import Link from "next/link";
import {
  ArrowDownToLine,
  ArrowLeft,
  CheckCircle2,
  Gift,
  Printer,
  Trophy,
} from "lucide-react";
import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { EventSubnav } from "@/components/event-subnav";
import { auth } from "@/auth";
import { CompletionForm } from "@/features/events/completion-form";
import { getEventCompletionPreflight } from "@/features/events/completion";
import { getEventResults } from "@/features/events/results-data";
import { VoidWinnerForm } from "@/features/events/void-winner-form";
import { ArchiveEventForm } from "@/features/events/archive-event-form";
import { WinnerPhotoUpload } from "@/features/events/winner-photo-upload";

type Props = {
  params: Promise<{ eventId: string }>;
};

function formatDate(date: Date | null) {
  if (!date) return "—";
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  }).format(date);
}

const rejectionLabels: Record<string, string> = {
  IDENTITY_MISMATCH: "Kupon tidak memenuhi verifikasi",
  WINNER_ABSENT: "Pemenang tidak hadir",
  COUPON_INVALID: "Kupon tidak dapat divalidasi",
  OTHER: "Lainnya",
};

export const dynamic = "force-dynamic";

export default async function EventResultsPage({ params }: Props) {
  const { eventId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(eventId)) notFound();

  const [results, completion] = await Promise.all([
    getEventResults(eventId),
    getEventCompletionPreflight(eventId),
  ]);
  if (!results || !completion) notFound();
  const session = await auth();
  const canComplete =
    session?.user?.role === "ADMIN" || session?.user?.role === "SUPER_ADMIN";
  const canCorrectResults =
    session?.user?.role === "ADMIN" || session?.user?.role === "SUPER_ADMIN";

  const {
    event,
    summary,
    winners: eventWinners,
    rejectedDraws,
    winnerCorrections,
    archiveHistory,
  } = results;

  return (
    <AppShell>
      <div className="back-link-wrap">
        <Link className="back-link" href={`/events/${eventId}`}>
          <ArrowLeft size={15} /> Ringkasan acara
        </Link>
      </div>
      <div className="page-heading results-page-heading">
        <div>
          <p className="eyebrow">HASIL & PENUTUPAN</p>
          <h1>{event.title}</h1>
          <p className="page-description">
            Pemenang final, riwayat penolakan, dan preflight penyelesaian acara.
          </p>
        </div>
        <span className={`status-pill status-${event.status.toLowerCase()}`}>
          <span />
          {event.status}
        </span>
        <div className="results-export-actions">
          {(event.status === "COMPLETED" || event.status === "ARCHIVED") && (
            <Link
              className="button button-quiet"
              href={`/events/${eventId}/results/print`}
            >
              <Printer size={16} /> Cetak / PDF
            </Link>
          )}
          <a
            className="button button-quiet"
            href={`/api/events/${eventId}/results?format=csv`}
          >
            <ArrowDownToLine size={16} /> CSV
          </a>
          <a
            className="button button-primary"
            href={`/api/events/${eventId}/results?format=xlsx`}
          >
            <ArrowDownToLine size={16} /> XLSX
          </a>
        </div>
      </div>

      <EventSubnav active="results" eventId={event.id} status={event.status} />

      <section aria-label="Ringkasan hasil" className="results-summary">
        <article className="panel results-summary-card">
          <Gift size={18} />
          <span>Total hadiah</span>
          <strong>{summary.totalPrizes}</strong>
          <small>{summary.totalSlots} slot terkonfigurasi</small>
        </article>
        <article className="panel results-summary-card">
          <CheckCircle2 size={18} />
          <span>Hadiah selesai</span>
          <strong>{summary.completedPrizes}</strong>
          <small>dari {summary.totalPrizes} hadiah</small>
        </article>
        <article className="panel results-summary-card">
          <Trophy size={18} />
          <span>Total pemenang</span>
          <strong>{summary.totalWinners}</strong>
          <small>pemenang final</small>
        </article>
        <article className="panel results-summary-card">
          <span>Slot tersisa</span>
          <strong>{summary.remainingSlots}</strong>
          <small>slot hadiah aktif</small>
        </article>
      </section>

      <section className="panel results-panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">WINNER FINAL</p>
            <h2>Daftar pemenang</h2>
          </div>
          <span className="readiness-score">{eventWinners.length}</span>
        </div>
        {eventWinners.length > 0 ? (
          <div className="events-table-wrap">
            <table className="events-table results-table">
              <thead>
                <tr>
                  <th>FOTO DOKUMENTASI</th>
                  <th>HADIAH</th>
                  <th>SLOT</th>
                  <th>NOMOR KUPON</th>
                  <th>PEMENANG</th>
                  <th>WAKTU FINALISASI</th>
                  <th>STRATEGI</th>
                  {event.status === "COMPLETED" && canCorrectResults && (
                    <th>KOREKSI</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {eventWinners.map((winner) => (
                  <tr key={winner.id}>
                    <td>
                      <WinnerPhotoUpload
                        canEdit={canComplete || canCorrectResults}
                        eventId={eventId}
                        holderName={winner.holderName}
                        initialPhotoUrl={winner.photoUrl}
                        prizeName={winner.prizeName}
                        winnerId={winner.id}
                      />
                    </td>
                    <td>{winner.prizeName}</td>
                    <td>{winner.slotNumber ?? "—"}</td>
                    <td>
                      <strong>{winner.couponNumber}</strong>
                    </td>
                    <td>{winner.holderName || "—"}</td>
                    <td>
                      {formatDate(winner.finalizedAt ?? winner.createdAt)}
                    </td>
                    <td>{winner.strategy}</td>
                    {event.status === "COMPLETED" && canCorrectResults && (
                      <td>
                        <VoidWinnerForm
                          eventId={eventId}
                          winnerId={winner.id}
                        />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="results-empty-state">
            <Trophy size={24} />
            <p>Tidak ada pemenang final yang masih berlaku.</p>
          </div>
        )}
      </section>

      {winnerCorrections.length > 0 && (
        <section className="panel results-panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">AUDIT TRAIL</p>
              <h2>Koreksi hasil final</h2>
            </div>
            <span className="readiness-score">{winnerCorrections.length}</span>
          </div>
          <div className="events-table-wrap">
            <table className="events-table results-table">
              <thead>
                <tr>
                  <th>NOMOR KUPON</th>
                  <th>PEMENANG SEBELUM KOREKSI</th>
                  <th>ALASAN</th>
                  <th>DICATAT OLEH</th>
                  <th>WAKTU</th>
                </tr>
              </thead>
              <tbody>
                {winnerCorrections.map((correction) => {
                  const couponNumber = correction.beforeJson?.couponNumber;
                  const holderName = correction.beforeJson?.holderName;
                  return (
                    <tr key={correction.id}>
                      <td>
                        {typeof couponNumber === "string" ? couponNumber : "—"}
                      </td>
                      <td>
                        {typeof holderName === "string" && holderName
                          ? holderName
                          : "—"}
                      </td>
                      <td>{correction.reason || "—"}</td>
                      <td>{correction.actorName || "—"}</td>
                      <td>{formatDate(correction.createdAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {archiveHistory.length > 0 && (
        <section className="panel results-panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">AUDIT TRAIL</p>
              <h2>Riwayat arsip</h2>
            </div>
          </div>
          <div className="events-table-wrap">
            <table className="events-table results-table">
              <thead>
                <tr>
                  <th>STATUS</th>
                  <th>DIARSIPKAN OLEH</th>
                  <th>WAKTU</th>
                </tr>
              </thead>
              <tbody>
                {archiveHistory.map((entry) => (
                  <tr key={entry.id}>
                    <td>ARCHIVED</td>
                    <td>{entry.actorName || "—"}</td>
                    <td>{formatDate(entry.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="panel results-panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">RIWAYAT AUDIT</p>
            <h2>Draw yang ditolak</h2>
          </div>
          <span className="readiness-score">{rejectedDraws.length}</span>
        </div>
        {rejectedDraws.length > 0 ? (
          <div className="events-table-wrap">
            <table className="events-table results-table">
              <thead>
                <tr>
                  <th>HADIAH</th>
                  <th>SLOT</th>
                  <th>NOMOR KUPON</th>
                  <th>ALASAN</th>
                  <th>CATATAN</th>
                  <th>WAKTU DITOLAK</th>
                </tr>
              </thead>
              <tbody>
                {rejectedDraws.map((draw) => (
                  <tr key={draw.id}>
                    <td>{draw.prizeName}</td>
                    <td>{draw.slotNumber ?? "—"}</td>
                    <td>{draw.couponNumber ?? "—"}</td>
                    <td>
                      {draw.rejectionCode
                        ? (rejectionLabels[draw.rejectionCode] ??
                          draw.rejectionCode)
                        : "—"}
                    </td>
                    <td>{draw.rejectionReason || "—"}</td>
                    <td>{formatDate(draw.rejectedAt ?? draw.requestedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="results-empty-state">
            <p>Tidak ada draw yang ditolak.</p>
          </div>
        )}
      </section>

      {event.status === "RUNNING" && (
        <section className="panel completion-panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">COMPLETION PREFLIGHT</p>
              <h2>Selesaikan acara</h2>
            </div>
            <span
              className={`readiness-status ${completion.isReady ? "ready" : "pending"}`}
            >
              {completion.isReady ? "Siap diselesaikan" : "Belum siap"}
            </span>
          </div>
          <ul className="readiness-checklist">
            {completion.checks.map((check) => (
              <li key={check.label}>
                <span
                  aria-label={check.ready ? "Selesai" : "Belum"}
                  className={`readiness-check ${check.ready ? "complete" : ""}`}
                >
                  {check.ready ? "✓" : "!"}
                </span>
                <span>
                  <strong>{check.label}</strong>
                  <small>{check.detail}</small>
                </span>
              </li>
            ))}
          </ul>
          <p className="completion-warning">
            Setelah selesai, server akan menolak undian baru dan menutup sesi
            yang masih terbuka.
          </p>
          {canComplete && (
            <CompletionForm
              canComplete={completion.isReady}
              eventId={eventId}
            />
          )}
        </section>
      )}

      {event.status === "COMPLETED" && canComplete && (
        <section className="panel archive-panel">
          <div>
            <p className="eyebrow">READ-ONLY FINAL</p>
            <h2>Arsipkan acara</h2>
            <p>
              Arsip menghentikan koreksi administratif. Hasil dan audit tetap
              tersedia, tetapi data acara tidak dapat diubah.
            </p>
          </div>
          <ArchiveEventForm eventId={eventId} />
        </section>
      )}
    </AppShell>
  );
}
