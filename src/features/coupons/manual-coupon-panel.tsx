"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import { MAX_MANUAL_COUPONS } from "./manual-generate";

type Mode = "range" | "list";
type BlockMode = "none" | "fixed" | "size";

type Preview = {
  total: number;
  first: string | null;
  last: string | null;
  sample: {
    couponNumber: string;
    blockKey: string | null;
    holderName: string | null;
  }[];
  blocks: number;
  duplicateCount: number;
  duplicateSample: string[];
};

type Props = { eventId: string; canEdit: boolean };

export function ManualCouponPanel({ eventId, canEdit }: Props) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("range");
  const [rangeBy, setRangeBy] = useState<"quantity" | "end">("quantity");
  const [startNumber, setStartNumber] = useState("1");
  const [endNumber, setEndNumber] = useState("");
  const [quantity, setQuantity] = useState("100");
  const [step, setStep] = useState("1");
  const [padLength, setPadLength] = useState("4");
  const [prefix, setPrefix] = useState("");
  const [suffix, setSuffix] = useState("");
  const [listText, setListText] = useState("");
  const [blockMode, setBlockMode] = useState<BlockMode>("none");
  const [blockKey, setBlockKey] = useState("");
  const [blockSize, setBlockSize] = useState("100");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Poka-Yoke live validation & instant range estimation before submission
  const rangeCheck = useMemo(() => {
    if (mode !== "range") {
      return { valid: listText.trim().length > 0, error: null, estimate: null };
    }
    const start = Number(startNumber);
    const stepVal = Number(step);
    const padVal = Number(padLength);
    if (!startNumber.trim() || !Number.isInteger(start) || start < 0) {
      return { valid: false, error: "Nomor awal harus bilangan bulat ≥ 0.", estimate: null };
    }
    if (!Number.isInteger(stepVal) || stepVal < 1 || stepVal > 1000) {
      return { valid: false, error: "Kelipatan (step) harus antara 1 s/d 1.000.", estimate: null };
    }
    if (!Number.isInteger(padVal) || padVal < 0 || padVal > 12) {
      return { valid: false, error: "Panjang digit harus antara 0 s/d 12.", estimate: null };
    }

    let count = 0;
    let lastNum = start;
    if (rangeBy === "quantity") {
      const qty = Number(quantity);
      if (!quantity.trim() || !Number.isInteger(qty) || qty < 1) {
        return { valid: false, error: "Jumlah kupon minimal 1.", estimate: null };
      }
      if (qty > MAX_MANUAL_COUPONS) {
        return {
          valid: false,
          error: `Maksimal ${MAX_MANUAL_COUPONS.toLocaleString("id-ID")} kupon per proses.`,
          estimate: null,
        };
      }
      count = qty;
      lastNum = start + (qty - 1) * stepVal;
    } else {
      const end = Number(endNumber);
      if (!endNumber.trim() || !Number.isInteger(end) || end < 0) {
        return { valid: false, error: "Isi nomor akhir dengan bilangan bulat ≥ 0.", estimate: null };
      }
      if (end < start) {
        return {
          valid: false,
          error: `Nomor akhir (${end}) tidak boleh lebih kecil dari nomor awal (${start}).`,
          estimate: null,
        };
      }
      count = Math.floor((end - start) / stepVal) + 1;
      if (count > MAX_MANUAL_COUPONS) {
        return {
          valid: false,
          error: `Rentang menghasilkan ${count.toLocaleString("id-ID")} kupon (maksimal ${MAX_MANUAL_COUPONS.toLocaleString("id-ID")} per proses).`,
          estimate: null,
        };
      }
      lastNum = start + (count - 1) * stepVal;
    }

    if (blockMode === "size") {
      const bSize = Number(blockSize);
      if (!blockSize.trim() || !Number.isInteger(bSize) || bSize < 1) {
        return { valid: false, error: "Kupon per blok harus minimal 1.", estimate: null };
      }
    }

    const fmt = (n: number) => `${prefix}${String(n).padStart(padVal, "0")}${suffix}`;
    return {
      valid: true,
      error: null,
      estimate: `${count.toLocaleString("id-ID")} kupon (${fmt(start)} s/d ${fmt(lastNum)})`,
    };
  }, [
    mode,
    listText,
    startNumber,
    step,
    padLength,
    rangeBy,
    quantity,
    endNumber,
    blockMode,
    blockSize,
    prefix,
    suffix,
  ]);

  function buildInput() {
    const block =
      blockMode === "fixed"
        ? { blockMode, blockKey }
        : blockMode === "size"
          ? { blockMode, blockSize }
          : { blockMode };
    if (mode === "list") return { mode, text: listText, ...block };
    return {
      mode,
      startNumber,
      ...(rangeBy === "end" ? { endNumber } : { quantity }),
      step,
      padLength,
      prefix,
      suffix,
      ...block,
    };
  }

  function invalidate() {
    setPreview(null);
    setSuccess(null);
  }

  async function submit(dryRun: boolean) {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const response = await fetch(`/api/events/${eventId}/coupons/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dryRun, input: buildInput() }),
      });
      const result = (await response.json()) as {
        error?: string;
        preview?: Preview;
        created?: number;
      };
      if (result.preview) setPreview(result.preview);
      if (!response.ok) throw new Error(result.error ?? "Gagal memproses.");
      if (!dryRun) {
        setPreview(null);
        setSuccess(
          `${(result.created ?? 0).toLocaleString("id-ID")} kupon berhasil ditambahkan.`,
        );
        router.refresh();
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Gagal memproses.");
    } finally {
      setBusy(false);
    }
  }

  function onPreview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submit(true);
  }

  if (!canEdit) {
    return (
      <p className="event-locked-note">
        Kupon tidak dapat ditambahkan setelah acara dikunci.
      </p>
    );
  }

  return (
    <form
      className="manual-coupon-form"
      onChange={invalidate}
      onSubmit={onPreview}
    >
      <div className="segmented" role="tablist" aria-label="Metode input">
        <button
          aria-selected={mode === "range"}
          className={mode === "range" ? "active" : ""}
          onClick={() => {
            setMode("range");
            invalidate();
          }}
          role="tab"
          type="button"
        >
          Rentang / jumlah
        </button>
        <button
          aria-selected={mode === "list"}
          className={mode === "list" ? "active" : ""}
          onClick={() => {
            setMode("list");
            invalidate();
          }}
          role="tab"
          type="button"
        >
          Daftar nomor
        </button>
      </div>

      {mode === "range" ? (
        <div className="manual-coupon-grid">
          <label className="form-field">
            Nomor awal
            <input
              inputMode="numeric"
              min={0}
              onChange={(e) => setStartNumber(e.target.value)}
              required
              type="number"
              value={startNumber}
            />
          </label>
          <label className="form-field">
            Tentukan berdasarkan
            <select
              onChange={(e) => setRangeBy(e.target.value as "quantity" | "end")}
              value={rangeBy}
            >
              <option value="quantity">Jumlah kupon</option>
              <option value="end">Nomor akhir</option>
            </select>
          </label>
          {rangeBy === "quantity" ? (
            <label className="form-field">
              Jumlah kupon
              <input
                inputMode="numeric"
                max={MAX_MANUAL_COUPONS}
                min={1}
                onChange={(e) =>
                  setQuantity(e.target.value.replace(/[^\d]/g, ""))
                }
                required
                step={1}
                type="number"
                value={quantity}
              />
            </label>
          ) : (
            <label className="form-field">
              Nomor akhir
              <input
                inputMode="numeric"
                min={Math.max(0, Number(startNumber) || 0)}
                onChange={(e) =>
                  setEndNumber(e.target.value.replace(/[^\d]/g, ""))
                }
                required
                step={1}
                type="number"
                value={endNumber}
              />
            </label>
          )}
          <label className="form-field">
            Kelipatan (step)
            <input
              min={1}
              onChange={(e) => setStep(e.target.value)}
              type="number"
              value={step}
            />
          </label>
          <label className="form-field">
            Panjang digit (nol di depan)
            <input
              max={12}
              min={0}
              onChange={(e) => setPadLength(e.target.value)}
              type="number"
              value={padLength}
            />
            <small>Contoh 4 → 0001</small>
          </label>
          <label className="form-field">
            Prefix
            <input
              maxLength={20}
              onChange={(e) => setPrefix(e.target.value)}
              placeholder="mis. A-"
              value={prefix}
            />
          </label>
          <label className="form-field">
            Suffix
            <input
              maxLength={20}
              onChange={(e) => setSuffix(e.target.value)}
              placeholder="opsional"
              value={suffix}
            />
          </label>
          <div className="manual-coupon-example">
            <small>Contoh nomor</small>
            <strong>
              {prefix}
              {String(Number(startNumber) || 0).padStart(
                Number(padLength) || 0,
                "0",
              )}
              {suffix}
            </strong>
          </div>
        </div>
      ) : (
        <label className="form-field">
          Daftar nomor kupon
          <textarea
            onChange={(e) => setListText(e.target.value)}
            placeholder={"0001\n0002, Budi Santoso\n0003; Siti Aminah"}
            required
            rows={8}
            value={listText}
          />
          <small>
            Satu nomor per baris. Nama pemegang opsional setelah koma, titik
            koma, atau tab. Nol di depan tetap dipertahankan.
          </small>
        </label>
      )}

      <div className="manual-coupon-grid">
        <label className="form-field">
          Pembagian blok
          <select
            onChange={(e) => setBlockMode(e.target.value as BlockMode)}
            value={blockMode}
          >
            <option value="none">Tanpa blok</option>
            <option value="fixed">Satu blok untuk semua</option>
            <option value="size">Otomatis per jumlah kupon</option>
          </select>
        </label>
        {blockMode === "fixed" && (
          <label className="form-field">
            Nama blok
            <input
              maxLength={100}
              onChange={(e) => setBlockKey(e.target.value)}
              placeholder="mis. A"
              required
              value={blockKey}
            />
          </label>
        )}
        {blockMode === "size" && (
          <label className="form-field">
            Kupon per blok
            <input
              min={1}
              onChange={(e) => setBlockSize(e.target.value)}
              required
              type="number"
              value={blockSize}
            />
            <small>Blok dinamai B01, B02, …</small>
          </label>
        )}
      </div>

      {preview && (
        <div className="manual-coupon-preview">
          <div className="coupon-import-counts">
            <span>
              Total <strong>{preview.total.toLocaleString("id-ID")}</strong>
            </span>
            <span>
              Pertama <strong>{preview.first}</strong>
            </span>
            <span>
              Terakhir <strong>{preview.last}</strong>
            </span>
            <span>
              Blok <strong>{preview.blocks}</strong>
            </span>
            <span>
              Duplikat <strong>{preview.duplicateCount}</strong>
            </span>
          </div>
          {preview.duplicateCount > 0 && (
            <p className="form-error">
              Sudah terdaftar: {preview.duplicateSample.join(", ")}
              {preview.duplicateCount > preview.duplicateSample.length
                ? ", …"
                : ""}
            </p>
          )}
          <div className="manual-coupon-chips">
            {preview.sample.map((row) => (
              <span key={row.couponNumber}>
                {row.couponNumber}
                {row.blockKey ? ` · ${row.blockKey}` : ""}
                {row.holderName ? ` · ${row.holderName}` : ""}
              </span>
            ))}
            {preview.total > preview.sample.length && <span>…</span>}
          </div>
        </div>
      )}

      {rangeCheck.estimate && !preview && (
        <div className="poka-formula-pill">
          <span>Estimasi hasil: <strong>{rangeCheck.estimate}</strong></span>
        </div>
      )}

      {rangeCheck.error && (
        <p className="form-error" role="alert">
          {rangeCheck.error}
        </p>
      )}

      {error && !preview?.duplicateCount && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {success && <p className="form-success">{success}</p>}

      <div className="coupon-import-actions">
        <button
          className="button button-quiet"
          disabled={busy || !rangeCheck.valid}
          type="submit"
        >
          {busy ? "Memproses..." : "Pratinjau"}
        </button>
        <button
          className="button button-primary"
          disabled={busy || !preview || preview.duplicateCount > 0}
          onClick={() => void submit(false)}
          title={
            !preview
              ? "Klik Pratinjau terlebih dahulu untuk memeriksa nomor kupon"
              : undefined
          }
          type="button"
        >
          Simpan {preview ? preview.total.toLocaleString("id-ID") : ""} kupon
        </button>
        {!preview && (
          <small className="manual-save-hint">
            Klik <strong>Pratinjau</strong> terlebih dahulu untuk mengaktifkan tombol Simpan.
          </small>
        )}
      </div>
    </form>
  );
}
