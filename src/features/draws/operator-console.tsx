"use client";

import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Gift,
  MonitorPlay,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Ticket,
  Trophy,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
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
  const [selectedPrizeId, setSelectedPrizeId] = useState<string | null>(
    initialSnapshot.nextSlot?.prizeId ?? null,
  );
  const selectedPrizeIdRef = useRef<string | null>(
    initialSnapshot.nextSlot?.prizeId ?? null,
  );
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [freshDrawId, setFreshDrawId] = useState<string | null>(null);
  const [reasonCode, setReasonCode] = useState<string>(
    rejectionReasons[0].code,
  );
  const [reasonNote, setReasonNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const presentationHref = snapshot.event.presentationToken
    ? `/presentation/${eventId}?token=${encodeURIComponent(snapshot.event.presentationToken)}`
    : `/presentation/${eventId}`;

  async function handleCopyPresentationLink() {
    try {
      const fullUrl = new URL(presentationHref, window.location.origin).toString();
      await navigator.clipboard.writeText(fullUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      setError("Gagal menyalin tautan layar Big Screen.");
    }
  }

  const refresh = useCallback(
    async (targetPrizeId?: string | null) => {
      const activePrizeId =
        targetPrizeId !== undefined
          ? targetPrizeId
          : selectedPrizeIdRef.current;
      const url = activePrizeId
        ? `/api/events/${eventId}/operator?prizeId=${encodeURIComponent(activePrizeId)}`
        : `/api/events/${eventId}/operator`;
      const response = await fetch(url, {
        cache: "no-store",
      });
      const body = (await response.json()) as
        | OperatorSnapshot
        | { error?: string };
      if (!response.ok) {
        throw new Error(
          "error" in body && body.error
            ? body.error
            : "Status undian tidak dapat dimuat.",
        );
      }
      const nextSnapshot = body as OperatorSnapshot;
      setSnapshot(nextSnapshot);

      if (nextSnapshot.draw) {
        const drawPrizeId = nextSnapshot.nextSlot?.prizeId;
        if (drawPrizeId && drawPrizeId !== selectedPrizeIdRef.current) {
          selectedPrizeIdRef.current = drawPrizeId;
          setSelectedPrizeId(drawPrizeId);
        }
      } else if (
        nextSnapshot.nextSlot?.prizeId &&
        (!selectedPrizeIdRef.current ||
          !nextSnapshot.availablePrizes.some(
            (p) => p.prizeId === selectedPrizeIdRef.current,
          ))
      ) {
        selectedPrizeIdRef.current = nextSnapshot.nextSlot.prizeId;
        setSelectedPrizeId(nextSnapshot.nextSlot.prizeId);
      }
    },
    [eventId],
  );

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
    }, 3000);
    return () => window.clearInterval(timer);
  }, [busy, refresh]);

  async function handleSelectPrize(prizeId: string) {
    if (busy || prizeId === selectedPrizeId) return;
    setSelectedPrizeId(prizeId);
    selectedPrizeIdRef.current = prizeId;
    await refresh(prizeId);
  }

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
        activeDraw?: { id?: string } | null;
      };
      if (!response.ok) {
        throw new Error(result.error ?? "Tindakan tidak dapat diproses.");
      }
      const createdDrawId = result.activeDraw?.id ?? result.draw?.id;
      if (
        result.drawOutcome === "STARTED" &&
        typeof createdDrawId === "string"
      ) {
        setFreshDrawId(createdDrawId);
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
      prizeId: selectedPrizeId ?? snapshot.nextSlot?.prizeId ?? undefined,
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
  const activeStep = !nextSlot
    ? 4
    : !draw
      ? 1
      : draw.status === "SELECTED"
        ? 2
        : 3;

  return (
    <>
      <div className="page-heading">
        <div>
          <Link className="operator-back-link" href="/operator">
            <ArrowLeft size={15} /> Pilih acara lain
          </Link>
          <p className="eyebrow">
            STUDIO KENDALI LANGSUNG · {snapshot.event.status}
          </p>
          <h1>Konsol operator</h1>
          <p className="page-description">{snapshot.event.title}</p>
        </div>
        <div className="event-heading-actions">
          <Link className="button button-quiet" href={`/events/${eventId}`}>
            Detail acara
          </Link>
          <button
            className="button button-quiet"
            onClick={() => void handleCopyPresentationLink()}
            title="Salin tautan rahasia proyektor Big Screen"
            type="button"
          >
            {copiedLink ? <Check size={16} /> : <Copy size={16} />}
            {copiedLink ? "Tautan Disalin" : "Salin Link Proyektor"}
          </button>
          <Link
            className="button button-primary"
            href={presentationHref}
            target="_blank"
          >
            <MonitorPlay size={16} /> Buka layar Big Screen
          </Link>
        </div>
      </div>

      <div className="operator-grid">
        <section className="panel operator-card operator-live-card">
          <div className="operator-stage-bar">
            <span className="operator-live-badge">
              <Radio size={14} />
              {draw
                ? draw.status === "SELECTED"
                  ? "ON AIR · MENUNGGU VERIFIKASI"
                  : "ON AIR · SIAP FINALISASI"
                : nextSlot
                  ? "SIAP UNDI · STANDBY PANGGUNG"
                  : "SELESAI · SEMUA SLOT TERISI"}
            </span>
            <span className="operator-screen-hint">
              Layar Presentasi:{" "}
              <strong>
                {draw
                  ? draw.status === "SELECTED"
                    ? "Memutar & Menampilkan Nomor Terpilih"
                    : "Menampilkan Nomor Terkonfirmasi"
                  : nextSlot
                    ? "Siap Menyambut Undian Berikutnya"
                    : "Menampilkan Pemenang Terakhir"}
              </strong>
            </span>
          </div>

          {nextSlot && (
            <div className="operator-stepper" aria-label="Tahapan pengundian">
              <div
                className={`operator-step ${activeStep === 1 ? "active" : activeStep > 1 ? "done" : ""}`}
              >
                <span className="operator-step-num">
                  {activeStep > 1 ? "✓" : "1"}
                </span>
                <span>Putar Undian</span>
              </div>
              <div className="operator-step-line" />
              <div
                className={`operator-step ${activeStep === 2 ? "active" : activeStep > 2 ? "done" : ""}`}
              >
                <span className="operator-step-num">
                  {activeStep > 2 ? "✓" : "2"}
                </span>
                <span>Verifikasi Kupon</span>
              </div>
              <div className="operator-step-line" />
              <div
                className={`operator-step ${activeStep === 3 ? "active" : ""}`}
              >
                <span className="operator-step-num">3</span>
                <span>Sahkan Pemenang</span>
              </div>
            </div>
          )}

          {!draw && snapshot.availablePrizes.length > 1 && (
            <div className="operator-prize-selector-card">
              <div className="operator-prize-selector-header">
                <span className="operator-prize-selector-title">
                  <Gift size={16} /> PILIH HADIAH YANG AKAN DIUNDI:
                </span>
                <span className="operator-prize-selector-count">
                  {snapshot.availablePrizes.length} hadiah tersedia
                </span>
              </div>
              <div className="operator-prize-select-row">
                <select
                  aria-label="Pilih hadiah undian"
                  className="operator-prize-dropdown"
                  disabled={busy}
                  onChange={(e) => void handleSelectPrize(e.target.value)}
                  value={selectedPrizeId ?? snapshot.nextSlot?.prizeId ?? ""}
                >
                  {snapshot.availablePrizes.map((p) => (
                    <option key={p.prizeId} value={p.prizeId}>
                      Tier {p.tier} — {p.prizeName} ({p.remainingSlots} slot tersisa)
                    </option>
                  ))}
                </select>
              </div>
              <div className="operator-prize-chips">
                {snapshot.availablePrizes.map((p) => {
                  const isSelected =
                    (selectedPrizeId ?? snapshot.nextSlot?.prizeId) ===
                    p.prizeId;
                  return (
                    <button
                      className={`operator-prize-chip ${isSelected ? "selected" : ""}`}
                      disabled={busy}
                      key={p.prizeId}
                      onClick={() => void handleSelectPrize(p.prizeId)}
                      type="button"
                    >
                      <span className={`operator-chip-tier tier-${p.tier}`}>
                        Tier {p.tier}
                      </span>
                      <span className="operator-chip-name">{p.prizeName}</span>
                      <span className="operator-chip-slots">
                        {p.remainingSlots} slot
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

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
                  <Gift size={16} /> Slot #{nextSlot.number} ·{" "}
                  <strong>{snapshot.remainingSlots} slot tersisa</strong>
                </span>
                <span>
                  <Ticket size={16} />{" "}
                  <strong>
                    {draw?.poolSize ?? nextSlot.eligibleCount} kupon eligible
                  </strong>
                </span>
              </div>
              <div className="operator-prize">
                <span className="prize-label">
                  <Sparkles size={13} /> STRATEGI · {nextSlot.strategy}
                  {nextSlot.strategy === "HYBRID" ? " · PEMERATAAN BLOK" : ""}
                </span>
                {nextSlot.strategy === "HYBRID" && (
                  <small>
                    Blok eligible: {nextSlot.blocks.join(" · ") || "Tidak ada"}
                  </small>
                )}
                {draw ? (
                  <div className="operator-drawn-box">
                    <span className="operator-result-label">
                      NOMOR KUPON TERPILIH
                    </span>
                    <RollingReveal
                      className="operator-result-number"
                      key={draw.id}
                      mode={freshDrawId === draw.id ? "operator" : "recovery"}
                      number={draw.couponNumber}
                      tier={draw.prizeTier ?? nextSlot?.tier}
                    />
                    {draw.holderName && (
                      <strong className="operator-holder-name">
                        {draw.holderName}
                      </strong>
                    )}
                    <small className="operator-draw-meta">
                      {draw.prizeName} · Draw #{draw.sequenceNo}
                    </small>
                    {draw.strategy === "HYBRID" && draw.selectedBlock && (
                      <span className="operator-selected-block">
                        Blok terpilih: {draw.selectedBlock}
                      </span>
                    )}
                    {draw.prizeImageUrl && (
                      <div className="operator-prize-preview">
                        <img
                          alt={draw.prizeName}
                          className="operator-prize-thumb"
                          src={draw.prizeImageUrl}
                        />
                        {draw.prizeDescription && (
                          <small className="operator-prize-desc">
                            {draw.prizeDescription}
                          </small>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="operator-ready-box">
                    {nextSlot.imageUrl ? (
                      <img
                        alt={nextSlot.prizeName}
                        className="operator-prize-thumb-lg"
                        src={nextSlot.imageUrl}
                      />
                    ) : (
                      <Trophy size={28} />
                    )}
                    <strong>Siap mengundi {nextSlot.prizeName}</strong>
                    {nextSlot.description && (
                      <span className="operator-prize-desc-badge">
                        {nextSlot.description}
                      </span>
                    )}
                    <small>
                      Pemenang dipilih secara kriptografis di server sebelum
                      animasi reel diputar di layar panggung.
                    </small>
                  </div>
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
                  {busy ? <RefreshCw size={18} /> : <ArrowRight size={18} />}
                </button>
              )}
              {draw?.status === "SELECTED" && (
                <div className="operator-actions">
                  <button
                    className="button button-primary draw-action-large"
                    disabled={busy}
                    onClick={() => void confirmDraw()}
                    type="button"
                  >
                    <Check size={17} /> Konfirmasi hasil
                  </button>
                  <button
                    className="button button-danger draw-action-large"
                    disabled={busy}
                    onClick={() => setRejecting(true)}
                    type="button"
                  >
                    <X size={17} /> Tolak hasil
                  </button>
                </div>
              )}
              {draw?.status === "CONFIRMED" && (
                <button
                  className="button button-primary draw-button finalize-button"
                  disabled={busy}
                  onClick={() => void finalizeDraw()}
                  type="button"
                >
                  {busy ? "Memproses..." : "Finalisasi pemenang"}
                  <Check size={18} />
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
              <span className="operator-complete-badge">
                <Trophy size={28} />
              </span>
              <strong>Seluruh slot hadiah telah difinalisasi.</strong>
              <span>
                Hasil resmi telah tersimpan. Anda dapat melanjutkan ke halaman
                Hasil &amp; Penutupan untuk menyelesaikan acara.
              </span>
              <Link
                className="button button-primary"
                href={`/events/${eventId}/results`}
              >
                Buka Hasil &amp; Penutupan <ArrowRight size={16} />
              </Link>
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
                Catatan audit (wajib)
                <textarea
                  maxLength={1000}
                  onChange={(event) => setReasonNote(event.target.value)}
                  placeholder="Tuliskan alasan verifikasi mengapa kupon ini digugurkan..."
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
                  Tolak &amp; undi ulang
                </button>
              </div>
            </form>
          )}
        </section>

        <aside className="operator-side">
          <section className="panel operator-status-card">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">INTEGRITAS DRAW ENGINE</p>
                <h2>{draw ? `Hasil ${draw.status}` : "Siap untuk acara"}</h2>
              </div>
              <span className="status-check">
                <ShieldCheck size={20} />
              </span>
            </div>
            <ul className="operator-checks">
              <li>
                <span className="green-check">✓</span>Data acara &amp; slot
                terkunci
              </li>
              <li>
                <span className="green-check">✓</span>Draw Engine server-side
                otoritatif
              </li>
              <li>
                <span className="green-check">✓</span>State dipulihkan otomatis
                dari database
              </li>
              <li>
                <span className="green-check">✓</span>Animasi panggung murni
                presentasi
              </li>
            </ul>
          </section>
          <section className="panel operator-tip">
            <div className="tip-bulb">✦</div>
            <div>
              <strong>Anti-Double Draw &amp; Refresh Aman</strong>
              <p>
                Hasil SELECTED yang sedang aktif dikunci di database. Menekan
                refresh browser atau koneksi terputus tidak akan membuat undian
                ganda.
              </p>
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}
