"use client";

import { useActionState } from "react";
import { lockEvent } from "./actions";
import type { EventFormState } from "./form-schema";

const initialState: EventFormState = {};

export function LockEventForm({
  eventId,
  canLock,
}: {
  eventId: string;
  canLock: boolean;
}) {
  const [state, formAction, pending] = useActionState(lockEvent, initialState);

  return (
    <div className="readiness-lock">
      {canLock && (
        <form
          action={formAction}
          onSubmit={(event) => {
            if (
              !window.confirm(
                "Kunci acara? Strategi, kebijakan pemenang, dan pengaturan acara tidak dapat diedit setelah dikunci.",
              )
            ) {
              event.preventDefault();
            }
          }}
        >
          <input name="eventId" type="hidden" value={eventId} />
          <button
            className="button button-primary"
            disabled={pending}
            type="submit"
          >
            {pending ? "Memeriksa kesiapan..." : "Kunci acara"}
          </button>
        </form>
      )}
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
    </div>
  );
}
