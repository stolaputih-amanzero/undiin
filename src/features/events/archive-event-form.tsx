"use client";

import { useActionState } from "react";
import { archiveEvent } from "./actions";
import type { EventFormState } from "./form-schema";

const initialState: EventFormState = {};

export function ArchiveEventForm({ eventId }: { eventId: string }) {
  const [state, formAction, pending] = useActionState(
    archiveEvent,
    initialState,
  );

  return (
    <form action={formAction}>
      <input name="eventId" type="hidden" value={eventId} />
      {state.error && (
        <p className="form-error" role="alert">
          {state.error}
        </p>
      )}
      <label className="archive-confirmation">
        <input name="confirmArchive" required type="checkbox" value="yes" />
        Saya memahami arsip bersifat read-only dan koreksi hasil tidak lagi
        tersedia.
      </label>
      <button className="button button-danger" disabled={pending} type="submit">
        {pending ? "Mengarsipkan..." : "Arsipkan acara"}
      </button>
    </form>
  );
}
