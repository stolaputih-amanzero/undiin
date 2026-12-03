"use client";

import { useActionState, useRef } from "react";
import { Lock } from "lucide-react";
import { useConfirm } from "@/components/ui/feedback";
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
  const confirm = useConfirm();
  const formRef = useRef<HTMLFormElement | null>(null);
  const confirmedRef = useRef(false);

  async function handleConfirmLock() {
    const accepted = await confirm({
      title: "Kunci Konfigurasi Acara?",
      description:
        "Setelah acara dikunci, strategi pengundian, kebijakan pemenang berulang, daftar hadiah, dan kupon tidak dapat diubah lagi demi menjaga integritas audit.",
      confirmLabel: "Ya, Kunci Acara",
      cancelLabel: "Periksa Lagi",
    });
    if (accepted) {
      confirmedRef.current = true;
      formRef.current?.requestSubmit();
    }
  }

  return (
    <div className="readiness-lock">
      {canLock && (
        <form
          action={formAction}
          onSubmit={(event) => {
            if (!confirmedRef.current) {
              event.preventDefault();
              void handleConfirmLock();
              return;
            }
            confirmedRef.current = false;
          }}
          ref={formRef}
        >
          <input name="eventId" type="hidden" value={eventId} />
          <button
            className="button button-primary"
            disabled={pending}
            type="submit"
          >
            <Lock size={15} />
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
