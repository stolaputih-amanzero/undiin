"use client";

import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Gift,
  MonitorPlay,
  RefreshCw,
  Ticket,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import type { OperatorSnapshot } from "./operator-data";
import { RollingReveal } from "./rolling-reveal";

type Props = {
  eventId: string;
  initialSnapshot: OperatorSnapshot;
};

const rejectionReasons = [
  { code: "IDENTITY_MISMATCH", label: "Kupon tidak memenuhi verifikasi" },
  { code: "WINNER_ABSENT", label: "Pemenang tidak hadir" },
  { code: "COUPON_INVALID", label: "Kupon tidak dapat divalidasi" },
  { code: "OTHER", label: "Lainnya" },
] as const;

export function OperatorConsole({ eventId, initialSnapshot }: Props) {
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [freshDrawId, setFreshDrawId] = useState<string | null>(null);
  const [reasonCode, setReasonCode] = useState<string>(
    rejectionReasons[0].code,
  );
  const [reasonNote, setReasonNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const response = await fetch(`/api/events/${eventId}/operator`, {
      cache: "no-store",
    });
    const body = (await response.json()) as
      OperatorSnapshot | { error?: string };
    if (!response.ok) {
      throw new Error(
        "error" in body && body.error
          ? body.error
          : "Status undian tidak dapat dimuat.",
      );
    }
    setSnapshot(body as OperatorSnapshot);
  }, [eventId]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!busy) {
        void refresh().catch((cause: unknown) => {
          setError(
            cause instanceof Error
              ? cause.message
              : "Status undian tidak dapat dimuat.",
          );
        });
      }
    }, 5000);
    return () => window.clearInterval(timer);
  }, [busy, refresh]);

  async function sendAction(url: string, body?: unknown): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const result = (await response.json()) as {
        error?: string;
        drawOutcome?: string;
        draw?: { id?: string } | null;
      };
      if (!response.ok) {
        throw new Error(result.error ?? "Tindakan tidak dapat diproses.");
      }
      if (
        result.drawOutcome === "STARTED" &&
        typeof result.draw?.id === "string"
      ) {
        setFreshDrawId(result.draw.id);
      }
      await refresh();
      return true;
    } catch (cause) {
      let message =
        cause instanceof Error ? cause.message : "Tindakan tidak berhasil.";
      try {
        await refresh();
      } catch {
        message = `${message} Status terbaru belum dapat dimuat.`;
      }
      setError(message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  function startDraw() {
    return sendAction(`/api/events/${eventId}/operator`, {
      idempotencyKey: crypto.randomUUID(),
    });
  }

  function confirmDraw() {
    if (!snapshot.draw) return;
    return sendAction(`/api/draws/${snapshot.draw.id}/confirm`);
  }

  function finalizeDraw() {
    if (!snapshot.draw) return;
    return sendAction(`/api/draws/${snapshot.draw.id}/finalize`);
  }

  async function rejectDraw(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!snapshot.draw) return;
    const succeeded = await sendAction(
      `/api/draws/${snapshot.draw.id}/reject`,
      {
        reasonCode,
        reasonNote,
      },
    );
    if (!succeeded) return;
    setRejecting(false);
    setReasonNote("");
  }

  const { draw, nextSlot } = snapshot;

  return (
    <>
      <div className="page-heading">
        <div>
          <Link className="operator-back-link" href="/operator">
            <ArrowLeft size={15} /> Pilih acara lain
          </Link>
          <p className="eyebrow">RUANG KENDALI · {snapshot.event.status}</p>
          <h1>Konsol operator</h1>
          <p className="page-description">{snapshot.event.title}</p>
        </div>
        <Link
          className="button button-quiet"
          href={`/presentation/${eventId}`}
          target="_blank"
        >
          <MonitorPlay size={16} /> Buka layar presentasi
        </Link>
      </div>

      <div className="operator-grid">
        <section className="panel operator-card operator-live-card">
          <p className="eyebrow">
            {draw
              ? draw.status === "SELECTED"
                ? "HASIL TERPILIH"
                : "MENUNGGU FINALISASI"
              : nextSlot
                ? "HADIAH BERIKUTNYA"
                : "PENGUNDIAN SELESAI"}
          </p>
          {nextSlot ? (
            <>
              <h2>{nextSlot.prizeName}</h2>
              <div className="operator-facts">
                <span>
                  <Gift size={16} /> Slot {nextSlot.number} ·{" "}
                  {snapshot.remainingSlots} slot tersisa
                </span>
                <span>
                  <Ticket size={16} />{" "}
                  {draw?.poolSize ?? nextSlot.eligibleCount} kupon eligible
                </span>
              </div>
              <div className="operator-prize">
                <span className="prize-label">
                  STRATEGI · {nextSlot.strategy}
                  {nextSlot.strategy === "HYBRID" ? " · PEMERATAAN BLOK" : ""}
                </span>
                {nextSlot.strategy === "HYBRID" && (
                  <small>
                    Blok eligible: {nextSlot.blocks.join(" · ") || "Tidak ada"}
                  </small>
                )}
                {draw ? (
                  <>
                    <span className="operator-result-label">
                      NOMOR KUPON TERPILIH
                    </span>
                    <RollingReveal
                      className="operator-result-number"
                      key={draw.id}
                      mode={freshDrawId === draw.id ? "operator" : "recovery"}
                      number={draw.couponNumber}
                    />
                    {draw.holderName && <small>{draw.holderName}</small>}
                    <small>
                      {draw.prizeName} · Draw #{draw.sequenceNo}
                    </small>
                    {draw.strategy === "HYBRID" && draw.selectedBlock && (
                      <span className="operator-selected-block">
                        Blok terpilih: {draw.selectedBlock}
                      </span>
                    )}
                  </>
                ) : (
                  <small>
                    Pemenang akan dipilih server-side sebelum hasil ditampilkan.
                  </small>
                )}
              </div>

              {!draw && (
                <button
                  className="button button-primary draw-button"
                  disabled={busy || nextSlot.eligibleCount === 0}
                  onClick={() => void startDraw()}
                  type="button"
                >
                  {busy ? "Memproses..." : "Mulai pengundian"}
                  {busy ? <RefreshCw size={16} /> : <ArrowRight size={17} />}
                </button>
              )}
              {draw?.status === "SELECTED" && (
                <div className="operator-actions">
                  <button
                    className="button button-primary"
                    disabled={busy}
                    onClick={() => void confirmDraw()}
                    type="button"
                  >
                    <Check size={16} /> Konfirmasi hasil
                  </button>
                  <button
                    className="button button-danger"
                    disabled={busy}
                    onClick={() => setRejecting(true)}
                    type="button"
                  >
                    <X size={16} /> Tolak hasil
                  </button>
                </div>
              )}
              {draw?.status === "CONFIRMED" && (
                <button
                  className="button button-primary draw-button"
                  disabled={busy}
                  onClick={() => void finalizeDraw()}
                  type="button"
                >
                  {busy ? "Memproses..." : "Finalisasi pemenang"}
                  <Check size={16} />
                </button>
              )}
              {!draw && nextSlot.eligibleCount === 0 && (
                <p className="operator-disabled-note">
                  Tidak ada kupon eligible untuk slot ini.
                </p>
              )}
            </>
          ) : (
            <div className="operator-complete">
              <Check size={22} />
              <strong>Seluruh slot hadiah telah difinalisasi.</strong>
              <span>
                Hasil tersimpan dan dapat dilihat pada layar presentasi.
              </span>
            </div>
          )}

          {error && (
            <p className="operator-error" role="alert">
              {error}
            </p>
          )}
          {rejecting && draw && (
            <form className="operator-reject-form" onSubmit={rejectDraw}>
              <label>
                Alasan penolakan
                <select
                  onChange={(event) => setReasonCode(event.target.value)}
                  value={reasonCode}
                >
                  {rejectionReasons.map((reason) => (
                    <option key={reason.code} value={reason.code}>
                      {reason.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Catatan
                <textarea
                  maxLength={1000}
                  onChange={(event) => setReasonNote(event.target.value)}
                  required
                  value={reasonNote}
                />
              </label>
              <div className="operator-actions">
                <button
                  className="button button-quiet"
                  onClick={() => setRejecting(false)}
                  type="button"
                >
                  Batal
                </button>
                <button
                  className="button button-danger"
                  disabled={busy || reasonNote.trim().length === 0}
                  type="submit"
                >
                  Tolak & undi ulang
                </button>
              </div>
            </form>
          )}
        </section>

        <aside className="operator-side">
          <section className="panel operator-status-card">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">STATUS SISTEM</p>
                <h2>{draw ? `Hasil ${draw.status}` : "Siap untuk acara"}</h2>
              </div>
              <span className="status-check">
                <Check size={19} />
              </span>
            </div>
            <ul className="operator-checks">
              <li>
                <span className="green-check">✓</span>Data acara tersimpan
              </li>
              <li>
                <span className="green-check">✓</span>Draw Engine server-side
              </li>
              <li>
                <span className="green-check">✓</span>Status dipulihkan dari
                database
              </li>
              <li>
                <span className="green-check">✓</span>Animasi tidak menentukan
                hasil
              </li>
            </ul>
          </section>
          <section className="panel operator-tip">
            <div className="tip-bulb">✦</div>
            <div>
              <strong>Refresh aman</strong>
              <p>
                Hasil SELECTED yang tersimpan akan dimuat kembali. Refresh tidak
                akan membuat undian baru.
              </p>
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}
