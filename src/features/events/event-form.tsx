"use client";

import { useActionState } from "react";
import type { EventFormState } from "./form-schema";

type Props = {
  action: (
    state: EventFormState,
    formData: FormData,
  ) => Promise<EventFormState>;
  submitLabel: string;
  initialValues?: {
    eventId: string;
    title: string;
    description: string;
    eventAt: string;
    allowRepeatWinner: boolean;
  };
};

const initialState: EventFormState = {};

export function EventForm({ action, submitLabel, initialValues }: Props) {
  const [state, formAction, pending] = useActionState(action, initialState);

  return (
    <form action={formAction} className="event-form">
      {initialValues && (
        <input type="hidden" name="eventId" value={initialValues.eventId} />
      )}
      <label className="form-field">
        <span>Nama acara *</span>
        <input
          autoComplete="off"
          defaultValue={initialValues?.title}
          maxLength={200}
          name="title"
          required
        />
        {state.fieldErrors?.title?.[0] && (
          <small className="field-error">{state.fieldErrors.title[0]}</small>
        )}
      </label>

      <label className="form-field">
        <span>Deskripsi</span>
        <textarea
          defaultValue={initialValues?.description}
          maxLength={2000}
          name="description"
          rows={4}
        />
        {state.fieldErrors?.description?.[0] && (
          <small className="field-error">
            {state.fieldErrors.description[0]}
          </small>
        )}
      </label>

      <label className="form-field">
        <span>Tanggal dan waktu acara (WIB)</span>
        <input
          defaultValue={initialValues?.eventAt}
          name="eventAt"
          type="datetime-local"
        />
        {state.fieldErrors?.eventAt?.[0] && (
          <small className="field-error">{state.fieldErrors.eventAt[0]}</small>
        )}
        <small>Waktu akan disimpan menggunakan zona Asia/Jakarta.</small>
      </label>

      {initialValues && (
        <>
          <label className="form-field form-checkbox">
            <input
              defaultChecked={initialValues.allowRepeatWinner}
              name="allowRepeatWinner"
              type="checkbox"
              value="true"
            />
            <span>
              Izinkan peserta yang sama memenangkan hadiah lebih dari sekali
            </span>
          </label>
          <input name="allowRepeatWinner" type="hidden" value="false" />
        </>
      )}

      {state.error && (
        <p className="form-error" role="alert">
          {state.error}
        </p>
      )}
      <div className="form-actions">
        <button
          className="button button-primary"
          disabled={pending}
          type="submit"
        >
          {pending ? "Menyimpan..." : submitLabel}
        </button>
      </div>
    </form>
  );
}
