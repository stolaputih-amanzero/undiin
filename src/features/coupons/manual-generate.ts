import { z } from "zod";

export const MAX_MANUAL_COUPONS = 100_000;

export type GeneratedCoupon = {
  couponNumber: string;
  normalizedNumber: string;
  blockKey: string | null;
  holderName: string | null;
};

const affixSchema = z
  .string()
  .trim()
  .max(20)
  .regex(
    /^[A-Za-z0-9\-_/.]*$/,
    "Prefix/suffix hanya boleh huruf, angka, - _ / .",
  )
  .default("");

const blockSchema = z.discriminatedUnion("blockMode", [
  z.object({ blockMode: z.literal("none") }),
  z.object({
    blockMode: z.literal("fixed"),
    blockKey: z.string().trim().min(1, "Nama blok wajib diisi.").max(100),
  }),
  z.object({
    blockMode: z.literal("size"),
    blockSize: z.coerce.number().int().min(1).max(MAX_MANUAL_COUPONS),
  }),
]);

export const rangeInputSchema = z
  .object({
    mode: z.literal("range"),
    startNumber: z.coerce.number().int().min(0).max(999_999_999),
    endNumber: z.coerce.number().int().min(0).max(999_999_999).optional(),
    quantity: z.coerce.number().int().min(1).max(MAX_MANUAL_COUPONS).optional(),
    step: z.coerce.number().int().min(1).max(1000).default(1),
    padLength: z.coerce.number().int().min(0).max(12).default(0),
    prefix: affixSchema,
    suffix: affixSchema,
  })
  .and(blockSchema)
  .superRefine((value, ctx) => {
    if (value.endNumber === undefined && value.quantity === undefined) {
      ctx.addIssue({
        code: "custom",
        message: "Isi nomor akhir atau jumlah kupon.",
        path: ["quantity"],
      });
    }
    if (value.endNumber !== undefined && value.endNumber < value.startNumber) {
      ctx.addIssue({
        code: "custom",
        message: "Nomor akhir harus lebih besar atau sama dengan nomor awal.",
        path: ["endNumber"],
      });
    }
  });

export const listInputSchema = z
  .object({
    mode: z.literal("list"),
    text: z.string().max(5_000_000),
  })
  .and(blockSchema);

export const manualGenerateSchema = z.union([
  rangeInputSchema,
  listInputSchema,
]);
export type ManualGenerateInput = z.infer<typeof manualGenerateSchema>;

export class ManualGenerateError extends Error {}

function resolveBlock(
  input: ManualGenerateInput,
  index: number,
): string | null {
  if (input.blockMode === "fixed") return input.blockKey.toLocaleUpperCase();
  if (input.blockMode === "size") {
    return `B${String(Math.floor(index / input.blockSize) + 1).padStart(2, "0")}`;
  }
  return null;
}

/**
 * Builds coupon rows from a manual range/quantity specification or a pasted
 * list. Pure and deterministic so the preview and the persisted result match.
 */
export function buildManualCoupons(
  input: ManualGenerateInput,
): GeneratedCoupon[] {
  const rows: GeneratedCoupon[] = [];
  const seen = new Set<string>();

  if (input.mode === "range") {
    const total =
      input.quantity ??
      Math.floor((input.endNumber! - input.startNumber) / input.step) + 1;
    if (total > MAX_MANUAL_COUPONS) {
      throw new ManualGenerateError(
        `Maksimal ${MAX_MANUAL_COUPONS.toLocaleString("id-ID")} kupon per proses.`,
      );
    }
    for (let index = 0; index < total; index += 1) {
      const value = input.startNumber + index * input.step;
      if (input.endNumber !== undefined && value > input.endNumber) break;
      const couponNumber = `${input.prefix}${String(value).padStart(input.padLength, "0")}${input.suffix}`;
      if (couponNumber.length > 128) {
        throw new ManualGenerateError("Nomor kupon melebihi 128 karakter.");
      }
      rows.push({
        couponNumber,
        normalizedNumber: couponNumber.toLocaleUpperCase("en-US"),
        blockKey: resolveBlock(input, index),
        holderName: null,
      });
    }
    return rows;
  }

  const lines = input.text.split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const [numberPart, ...nameParts] = line.split(/[,;\t]/);
    const couponNumber = numberPart.trim();
    if (!couponNumber) continue;
    if (couponNumber.length > 128) {
      throw new ManualGenerateError(
        `Nomor kupon "${couponNumber.slice(0, 20)}…" melebihi 128 karakter.`,
      );
    }
    const normalizedNumber = couponNumber.toLocaleUpperCase("en-US");
    if (seen.has(normalizedNumber)) {
      throw new ManualGenerateError(
        `Nomor kupon ${couponNumber} tertulis lebih dari sekali.`,
      );
    }
    seen.add(normalizedNumber);
    const holderName = nameParts.join(" ").trim().slice(0, 255) || null;
    rows.push({
      couponNumber,
      normalizedNumber,
      blockKey: resolveBlock(input, rows.length),
      holderName,
    });
    if (rows.length > MAX_MANUAL_COUPONS) {
      throw new ManualGenerateError(
        `Maksimal ${MAX_MANUAL_COUPONS.toLocaleString("id-ID")} kupon per proses.`,
      );
    }
  }
  if (rows.length === 0) {
    throw new ManualGenerateError("Daftar nomor kupon masih kosong.");
  }
  return rows;
}
