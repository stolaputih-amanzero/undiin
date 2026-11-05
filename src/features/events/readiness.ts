import { isHybridBlockStrategy } from "./draw-strategy";

export type EventReadinessInput = {
  title: string;
  couponCount: number;
  unresolvedImportCount: number;
  activePrizeOrders: Array<{
    drawOrder: number;
    category: string | null;
    tier: number;
    quantity: number;
    slotCount: number;
  }>;
  unassignedCouponCount: number;
  activeBlockCount: number;
  allowRepeatWinner: unknown;
  drawStrategy: unknown;
  blockStrategy: unknown;
};

export type ReadinessCheck = {
  label: string;
  ready: boolean;
  detail: string;
};

export function getEventReadiness(input: EventReadinessInput) {
  const drawOrderIsValid =
    input.activePrizeOrders.length > 0 &&
    input.activePrizeOrders.every(
      ({ drawOrder }) => Number.isInteger(drawOrder) && drawOrder > 0,
    ) &&
    new Set(input.activePrizeOrders.map(({ drawOrder }) => drawOrder)).size ===
      input.activePrizeOrders.length;
  const prizeConfigurationIsValid =
    input.activePrizeOrders.length > 0 &&
    input.activePrizeOrders.every(
      ({ tier, quantity, slotCount }) =>
        Number.isInteger(tier) &&
        tier > 0 &&
        Number.isInteger(quantity) &&
        quantity > 0 &&
        quantity <= 25_000 &&
        slotCount === quantity,
    );
  const activeSlotCount = input.activePrizeOrders.reduce(
    (total, prize) => total + prize.slotCount,
    0,
  );
  const hybridAppliesToPrize = input.activePrizeOrders.some(
    ({ category }) => category?.trim().toUpperCase() === "HIBURAN",
  );
  const strategyIsValid =
    input.drawStrategy === "RANDOM" ||
    (input.drawStrategy === "HYBRID" &&
      isHybridBlockStrategy(input.blockStrategy) &&
      hybridAppliesToPrize &&
      input.unassignedCouponCount === 0 &&
      input.activeBlockCount >= 2);
  const checks: ReadinessCheck[] = [
    {
      label: "Nama acara",
      ready: input.title.trim().length >= 2,
      detail:
        input.title.trim().length >= 2
          ? "Nama acara sudah diatur."
          : "Nama acara wajib diisi.",
    },
    {
      label: "Kupon",
      ready: input.couponCount > 0 && input.unresolvedImportCount === 0,
      detail:
        input.couponCount > 0 && input.unresolvedImportCount === 0
          ? `${input.couponCount} kupon tersedia dan seluruh proses import selesai.`
          : input.unresolvedImportCount > 0
            ? "Selesaikan atau batalkan seluruh proses import yang belum selesai."
            : "Import kupon sebelum acara dikunci.",
    },
    {
      label: "Hadiah aktif",
      ready: input.activePrizeOrders.length > 0,
      detail:
        input.activePrizeOrders.length > 0
          ? `${input.activePrizeOrders.length} hadiah aktif · ${activeSlotCount} slot.`
          : "Tambahkan setidaknya satu hadiah aktif.",
    },
    {
      label: "Konfigurasi hadiah",
      ready: prizeConfigurationIsValid,
      detail: prizeConfigurationIsValid
        ? "Tier dan jumlah slot hadiah valid."
        : "Setiap hadiah aktif harus memiliki tier positif dan 1–25.000 slot.",
    },
    {
      label: "Urutan hadiah",
      ready: drawOrderIsValid,
      detail: drawOrderIsValid
        ? "Urutan hadiah aktif valid dan tidak duplikat."
        : "Setiap hadiah aktif harus memiliki urutan positif yang unik.",
    },
    {
      label: "Kebijakan pemenang",
      ready: typeof input.allowRepeatWinner === "boolean",
      detail:
        typeof input.allowRepeatWinner === "boolean"
          ? input.allowRepeatWinner
            ? "Pemenang boleh menang lebih dari sekali."
            : "Pemenang tidak boleh menang ulang."
          : "Atur kebijakan pemenang.",
    },
    {
      label: "Strategi undian",
      ready: strategyIsValid,
      detail:
        input.drawStrategy === "HYBRID" && strategyIsValid
          ? "Hybrid untuk hadiah Hiburan; kupon aktif terbagi ke minimal dua blok."
          : input.drawStrategy === "RANDOM"
            ? "Random menggunakan satu pool kupon eligible."
            : input.drawStrategy === "HYBRID"
              ? "Hybrid memerlukan hadiah aktif kategori Hiburan, minimal dua blok, dan semua kupon aktif memiliki blok."
              : "Pilih strategi undian dan lengkapi kebijakan blok.",
    },
  ];

  return {
    checks,
    isReady: checks.every((check) => check.ready),
  };
}
