import { getHybridCategories, isHybridBlockStrategy } from "./draw-strategy";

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

export type ReadinessTarget =
  | "settings"
  | "coupons"
  | "coupons-blocks"
  | "prizes";

export type ReadinessCheck = {
  label: string;
  ready: boolean;
  detail: string;
  target: ReadinessTarget;
  actionLabel: string;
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
  const hybridCategorySet = new Set(getHybridCategories(input.blockStrategy));
  const hybridAppliesToPrize = input.activePrizeOrders.some(({ category }) =>
    hybridCategorySet.has((category ?? "").trim().toUpperCase()),
  );
  const strategyPolicyValid = isHybridBlockStrategy(input.blockStrategy);
  const strategyIsValid =
    input.drawStrategy === "RANDOM" ||
    (input.drawStrategy === "HYBRID" &&
      strategyPolicyValid &&
      hybridAppliesToPrize &&
      input.unassignedCouponCount === 0 &&
      input.activeBlockCount >= 2);

  let strategyDetail = "Pilih strategi undian dan lengkapi kebijakan blok.";
  let strategyTarget: ReadinessTarget = "settings";
  let strategyAction = "Atur Strategi";

  if (input.drawStrategy === "HYBRID" && strategyIsValid) {
    strategyDetail = `Hybrid aktif (${input.activeBlockCount} blok seimbang untuk kategori ${[...hybridCategorySet].join(", ")}).`;
    strategyTarget = "coupons-blocks";
    strategyAction = "Lihat Blok";
  } else if (input.drawStrategy === "RANDOM") {
    strategyDetail = "Random menggunakan satu pool kupon eligible.";
    strategyTarget = "settings";
    strategyAction = "Ubah Strategi";
  } else if (input.drawStrategy === "HYBRID") {
    if (!strategyPolicyValid) {
      strategyDetail = "Kebijakan blok Hybrid belum valid. Simpan ulang strategi di Pengaturan.";
      strategyTarget = "settings";
      strategyAction = "Perbaiki Strategi";
    } else if (!hybridAppliesToPrize) {
      strategyDetail = `Belum ada hadiah aktif pada kategori Hybrid (${[...hybridCategorySet].join(", ")}).`;
      strategyTarget = "prizes";
      strategyAction = "Atur Hadiah";
    } else if (input.unassignedCouponCount > 0) {
      strategyDetail = `${input.unassignedCouponCount.toLocaleString("id-ID")} kupon aktif belum memiliki blok. Jalankan Bagi Blok Otomatis.`;
      strategyTarget = "coupons-blocks";
      strategyAction = "Bagi Blok Otomatis";
    } else if (input.activeBlockCount < 2) {
      strategyDetail = `Baru ada ${input.activeBlockCount} blok aktif (minimal 2 blok untuk strategi Hybrid).`;
      strategyTarget = "coupons-blocks";
      strategyAction = "Bagi Blok Otomatis";
    }
  }

  const checks: ReadinessCheck[] = [
    {
      label: "Nama acara",
      ready: input.title.trim().length >= 2,
      detail:
        input.title.trim().length >= 2
          ? "Nama acara sudah diatur."
          : "Nama acara wajib diisi.",
      target: "settings",
      actionLabel: input.title.trim().length >= 2 ? "Edit Info" : "Isi Nama",
    },
    {
      label: "Kupon",
      ready: input.couponCount > 0 && input.unresolvedImportCount === 0,
      detail:
        input.couponCount > 0 && input.unresolvedImportCount === 0
          ? `${input.couponCount.toLocaleString("id-ID")} kupon aktif siap diundi dan seluruh proses import selesai.`
          : input.unresolvedImportCount > 0
            ? `Ada ${input.unresolvedImportCount} proses import kupon yang belum dikonfirmasi atau dibatalkan.`
            : "Belum ada kupon aktif. Import atau buat kupon sebelum acara dikunci.",
      target: "coupons",
      actionLabel:
        input.couponCount > 0 && input.unresolvedImportCount === 0
          ? "Lihat Kupon"
          : "Kelola Kupon",
    },
    {
      label: "Hadiah aktif",
      ready: input.activePrizeOrders.length > 0,
      detail:
        input.activePrizeOrders.length > 0
          ? `${input.activePrizeOrders.length} hadiah aktif · ${activeSlotCount.toLocaleString("id-ID")} slot.`
          : "Tambahkan setidaknya satu hadiah aktif.",
      target: "prizes",
      actionLabel:
        input.activePrizeOrders.length > 0 ? "Lihat Hadiah" : "Tambah Hadiah",
    },
    {
      label: "Konfigurasi hadiah",
      ready: prizeConfigurationIsValid,
      detail: prizeConfigurationIsValid
        ? "Tier dan jumlah slot hadiah valid."
        : "Setiap hadiah aktif harus memiliki tier positif dan 1–25.000 slot.",
      target: "prizes",
      actionLabel: prizeConfigurationIsValid ? "Lihat Hadiah" : "Perbaiki Hadiah",
    },
    {
      label: "Urutan hadiah",
      ready: drawOrderIsValid,
      detail: drawOrderIsValid
        ? "Urutan hadiah aktif valid dan tidak duplikat."
        : "Setiap hadiah aktif harus memiliki urutan positif yang unik.",
      target: "prizes",
      actionLabel: drawOrderIsValid ? "Lihat Urutan" : "Atur Urutan",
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
      target: "settings",
      actionLabel: "Atur Kebijakan",
    },
    {
      label: "Strategi undian",
      ready: strategyIsValid,
      detail: strategyDetail,
      target: strategyTarget,
      actionLabel: strategyAction,
    },
  ];

  return {
    checks,
    isReady: checks.every((check) => check.ready),
  };
}
