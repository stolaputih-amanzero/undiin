"use client";

import { useActionState } from "react";
import { saveAnimationSettings } from "./actions";
import type { EventFormState } from "./form-schema";

const initialState: EventFormState = {};

export function AnimationSettingsForm({
  eventId,
  soundEnabled,
  confettiEnabled,
}: {
  eventId: string;
  soundEnabled: boolean;
  confettiEnabled: boolean;
}) {
  const [state, formAction, pending] = useActionState(
    saveAnimationSettings,
    initialState,
  );

  return (
    <form action={formAction} className="event-form">
      <input name="eventId" type="hidden" value={eventId} />
      <label className="form-field form-checkbox">
        <input
          defaultChecked={soundEnabled}
          name="soundEnabled"
          type="checkbox"
          value="true"
        />
        <span>Aktifkan suara selama animasi undian</span>
      </label>
      <input name="soundEnabled" type="hidden" value="false" />
      <label className="form-field form-checkbox">
        <input
          defaultChecked={confettiEnabled}
          name="confettiEnabled"
          type="checkbox"
          value="true"
        />
        <span>Tampilkan confetti saat pemenang diumumkan</span>
      </label>
      <input name="confettiEnabled" type="hidden" value="false" />
      <p className="event-locked-note">
        Mode reveal: kiri ke kanan. Animasi hanya memengaruhi layar presentasi,
        bukan pemilihan kupon.
      </p>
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
      <div className="form-actions">
        <button
          className="button button-primary"
          disabled={pending}
          type="submit"
        >
          {pending ? "Menyimpan..." : "Simpan animasi"}
        </button>
      </div>
    </form>
  );
}
