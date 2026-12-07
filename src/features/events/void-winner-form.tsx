"use client";

import { useActionState, useState } from "react";
import { voidFinalWinner } from "./winner-correction-actions";
import type { WinnerCorrectionState } from "./winner-correction-actions";

const initialState: WinnerCorrectionState = {};

type CorrectionMode = "CANCEL_SLOT" | "REDRAW";

export function VoidWinnerForm({
  eventId,
  winnerId,
}: {
  eventId: string;
  winnerId: string;
}) {
  const [mode, setMode] = useState<CorrectionMode>("CANCEL_SLOT");
  const [state, formAction, pending] = useActionState(
    voidFinalWinner,
    initialState,
  );

  return (
    <details className="winner-correction">
      <summary>Koreksi / Batalkan</summary>
      <form action={formAction} className="winner-correction-form">
        <input name="eventId" type="hidden" value={eventId} />
        <input name="winnerId" type="hidden" value={winnerId} />
        <input name="mode" type="hidden" value={mode} />

        <div className="winner-correction-modes" role="radiogroup" aria-label="Jenis pembatalan pemenang">
          <label className={`winner-correction-mode-option ${mode === "CANCEL_SLOT" ? "is-selected" : ""}`}>
            <input
              checked={mode === "CANCEL_SLOT"}
              name={`mode-choice-${winnerId}`}
              onChange={() => setMode("CANCEL_SLOT")}
              type="radio"
              value="CANCEL_SLOT"
            />
            <span>
              <strong>Batalkan tanpa undian ulang</strong>
              <small>Slot hadiah ditutup permanen; status acara tetap selesai.</small>
            </span>
          </label>
          <label className={`winner-correction-mode-option ${mode === "REDRAW" ? "is-selected" : ""}`}>
            <input
              checked={mode === "REDRAW"}
              name={`mode-choice-${winnerId}`}
              onChange={() => setMode("REDRAW")}
              type="radio"
              value="REDRAW"
            />
            <span>
              <strong>Batalkan &amp; undi ulang slot</strong>
              <small>Slot dibuka kembali untuk undian ulang (acara dibuka lagi jika sudah selesai).</small>
            </span>
          </label>
        </div>

        <p>
          {mode === "CANCEL_SLOT"
            ? "Pemenang akan dibatalkan (VOID) dan slot hadiahnya dihapus dari kuota aktif tanpa undian ulang. Tindakan ini tidak dapat dibatalkan."
            : "Pemenang ini akan dibatalkan dan slot hadiahnya dibuka untuk undian ulang. Jika acara sudah selesai, acara akan dibuka kembali. Tindakan ini tidak dapat dibatalkan."}
        </p>

        <label>
          Alasan pembatalan pemenang
          <textarea
            autoComplete="off"
            maxLength={1000}
            name="reason"
            placeholder="Contoh: Hadiah hiburan tidak tersedia, dibatalkan atas permintaan panitia"
            required
            rows={3}
          />
        </label>
        {state.error && (
          <p className="form-error" role="alert">
            {state.error}
          </p>
        )}
        {state.success && (
          <p className="form-success" role="status">
            {state.success}
          </p>
        )}
        <button
          className="button button-danger"
          disabled={pending}
          type="submit"
        >
          {pending
            ? "Memproses..."
            : mode === "CANCEL_SLOT"
              ? "Batalkan & tutup slot"
              : "Batalkan & buka undian ulang"}
        </button>
      </form>
    </details>
  );
}
