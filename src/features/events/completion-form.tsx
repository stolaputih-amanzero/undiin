"use client";

import { useActionState } from "react";
import { completeEvent } from "./completion-actions";
import type { EventCompletionState } from "./completion-actions";

const initialState: EventCompletionState = {};

export function CompletionForm({
  eventId,
  canComplete,
}: {
  eventId: string;
  canComplete: boolean;
}) {
  const [state, formAction, pending] = useActionState(
    completeEvent,
    initialState,
  );

  return (
    <form action={formAction} className="completion-form">
      <input name="eventId" type="hidden" value={eventId} />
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
        className="button button-primary"
        disabled={!canComplete || pending}
        type="submit"
      >
        {pending ? "Menyelesaikan acara..." : "Selesaikan acara"}
      </button>
    </form>
  );
}
