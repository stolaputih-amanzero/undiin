"use client";

import { CopyPlus, Loader2 } from "lucide-react";
import { useTransition } from "react";
import { useConfirm, useToast } from "@/components/ui/feedback";
import { duplicateEvent } from "@/features/events/actions";

export function DuplicateEventButton({ eventId }: { eventId: string }) {
  const [pending, startTransition] = useTransition();
  const confirm = useConfirm();
  const toast = useToast();

  async function handleDuplicate() {
    const accepted = await confirm({
      title: "Duplikat Konfigurasi Acara?",
      description:
        "Sistem akan membuat acara baru berstatus Draft dengan salinan pengaturan undian, tema panggung, logo, dan seluruh daftar hadiah aktif (kupon peserta tidak ikut disalin).",
      confirmLabel: "Ya, Duplikat Acara",
      cancelLabel: "Batal",
    });
    if (!accepted) return;

    startTransition(async () => {
      const result = await duplicateEvent(eventId);
      if (result?.error) {
        toast.error(result.error);
      }
    });
  }

  return (
    <button
      className="button button-quiet button-sm"
      disabled={pending}
      onClick={() => void handleDuplicate()}
      title="Salin konfigurasi dan hadiah ke acara baru"
      type="button"
    >
      {pending ? (
        <>
          <Loader2 className="spin" size={14} /> Menduplikasi...
        </>
      ) : (
        <>
          <CopyPlus size={14} /> Duplikat Acara
        </>
      )}
    </button>
  );
}

