type CompletionInput = {
  eventStatus: string;
  activeSlotCount: number;
  finalizedSlotCount: number;
  unresolvedDrawCount: number;
  openSessionCount: number;
};

export function evaluateCompletionPreflight(input: CompletionInput) {
  const checks = [
    {
      label: "Acara sedang berjalan",
      ready: input.eventStatus === "RUNNING",
      detail:
        input.eventStatus === "RUNNING"
          ? "Status acara RUNNING."
          : `Status saat ini ${input.eventStatus}.`,
    },
    {
      label: "Semua slot hadiah aktif selesai",
      ready:
        input.activeSlotCount > 0 &&
        input.finalizedSlotCount >= input.activeSlotCount,
      detail: `${input.finalizedSlotCount} dari ${input.activeSlotCount} slot hadiah aktif sudah difinalisasi.`,
    },
    {
      label: "Tidak ada undian yang menggantung",
      ready: input.unresolvedDrawCount === 0,
      detail:
        input.unresolvedDrawCount === 0
          ? "Tidak ada hasil REQUESTED, SELECTED, atau CONFIRMED."
          : `${input.unresolvedDrawCount} hasil masih perlu diselesaikan.`,
    },
    {
      label: "Sesi undian dapat ditutup",
      ready: input.unresolvedDrawCount === 0,
      detail:
        input.openSessionCount === 0
          ? "Tidak ada sesi undian yang masih terbuka."
          : `${input.openSessionCount} sesi terbuka akan ditutup saat acara diselesaikan.`,
    },
  ];

  return {
    checks,
    isReady: checks.every((check) => check.ready),
    activeSlotCount: input.activeSlotCount,
    finalizedSlotCount: input.finalizedSlotCount,
    unresolvedDrawCount: input.unresolvedDrawCount,
    openSessionCount: input.openSessionCount,
  };
}
