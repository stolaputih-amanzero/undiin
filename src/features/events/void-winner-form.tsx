"use client";

import { useActionState } from "react";
import { voidFinalWinner } from "./winner-correction-actions";
import type { WinnerCorrectionState } from "./winner-correction-actions";

const initialState: WinnerCorrectionState = {};

export function VoidWinnerForm({
  eventId,
  winnerId,
}: {
  eventId: string;
  winnerId: string;
}) {
  const [state, formAction, pending] = useActionState(
    voidFinalWinner,
    initialState,
  );

  return (
    <details className="winner-correction">
      <summary>Catat koreksi</summary>
      <form action={formAction} className="winner-correction-form">
        <input name="eventId" type="hidden" value={eventId} />
        <input name="winnerId" type="hidden" value={winnerId} />
        <p>
          Pemenang akan dibatalkan dari hasil resmi. Draw tidak diulang dan
          tindakan ini tidak dapat dibatalkan.
        </p>
        <label>
          Alasan pembatalan pemenang
          <textarea
            autoComplete="off"
            maxLength={1000}
            name="reason"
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
          className="button button-quiet"
          disabled={pending}
          type="submit"
        >
          {pending ? "Mencatat..." : "Batalkan pemenang"}
        </button>
      </form>
    </details>
  );
}
