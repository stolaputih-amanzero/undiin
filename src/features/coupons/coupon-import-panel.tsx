"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { ChangeEvent, DragEvent } from "react";
import { z } from "zod";
import { useConfirm } from "@/components/ui/feedback";
import type { CouponColumnMapping, CouponBlockMode } from "./import-file";

type ImportListItem = {
  id: string;
  filename: string;
  status: string;
  totalRows: number;
  validRows: number;
  invalidRows: number;
};

type PreviewRow = {
  rowNumber: number;
  couponNumber: string;
  holderName: string | null;
  blockKey: string | null;
  couponStatus?: "ACTIVE" | "INACTIVE";
  errors?: string[];
};

type ImportPreview = ImportListItem & {
  importId: string;
  status: string;
  activeRows?: number;
  inactiveRows?: number;
  firstCoupon?: string | null;
  lastCoupon?: string | null;
  validPreview: PreviewRow[];
  inactivePreview?: PreviewRow[];
  invalidPreview: PreviewRow[];
  errorCounts?: Record<string, number>;
};

type ApiResult = {
  error?: string;
  headers?: string[];
  defaultMapping?: Partial<CouponColumnMapping>;
  preview?: ImportPreview;
  importId?: string;
  filename?: string;
  status?: string;
  totalRows?: number;
  validRows?: number;
  activeRows?: number;
  inactiveRows?: number;
  firstCoupon?: string | null;
  lastCoupon?: string | null;
  invalidRows?: number;
  validPreview?: PreviewRow[];
  inactivePreview?: PreviewRow[];
  invalidPreview?: PreviewRow[];
  errorCounts?: Record<string, number>;
  importedRows?: number;
  success?: boolean;
};

const previewRowSchema = z.object({
  rowNumber: z.number(),
  couponNumber: z.string(),
  holderName: z.string().nullable(),
  blockKey: z.string().nullable(),
  couponStatus: z.enum(["ACTIVE", "INACTIVE"]).optional(),
  errors: z.array(z.string()).optional(),
});
const apiResultSchema = z.object({
  error: z.string().optional(),
  headers: z.array(z.string()).optional(),
  filename: z.string().optional(),
  defaultMapping: z
    .object({
      couponNumber: z.string().optional(),
      holderName: z.string().optional(),
      phone: z.string().optional(),
      email: z.string().optional(),
      blockKey: z.string().optional(),
      status: z.string().optional(),
      notes: z.string().optional(),
    })
    .optional(),
  importId: z.string().optional(),
  status: z.string().optional(),
  totalRows: z.number().optional(),
  validRows: z.number().optional(),
  activeRows: z.number().optional(),
  inactiveRows: z.number().optional(),
  firstCoupon: z.string().nullable().optional(),
  lastCoupon: z.string().nullable().optional(),
  invalidRows: z.number().optional(),
  validPreview: z.array(previewRowSchema).optional(),
  inactivePreview: z.array(previewRowSchema).optional(),
  invalidPreview: z.array(previewRowSchema).optional(),
  errorCounts: z.record(z.string(), z.number()).optional(),
  importedRows: z.number().optional(),
  success: z.boolean().optional(),
});

const mappingFields: Array<{
  key: keyof CouponColumnMapping;
  label: string;
  required?: boolean;
}> = [
  { key: "couponNumber", label: "Nomor kupon", required: true },
  { key: "holderName", label: "Nama pemegang / pembeli" },
  { key: "status", label: "Status / Remarks (PAID = Aktif)" },
  { key: "phone", label: "Telepon" },
  { key: "email", label: "Email" },
  { key: "blockKey", label: "Blok" },
  { key: "notes", label: "Catatan" },
];

const emptyMapping: Partial<CouponColumnMapping> = {};

export function CouponImportPanel({
  eventId,
  canEdit,
  recentImports,
}: {
  eventId: string;
  canEdit: boolean;
  recentImports: ImportListItem[];
}) {
  const router = useRouter();
  const confirm = useConfirm();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [mapping, setMapping] =
    useState<Partial<CouponColumnMapping>>(emptyMapping);
  const [blockMode, setBlockMode] = useState<CouponBlockMode>("none");
  const [blockSize, setBlockSize] = useState("1000");
  const [expandRanges, setExpandRanges] = useState(true);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  function rejectFile(reason: string) {
    setFile(null);
    setHeaders([]);
    setPreview(null);
    setMessage("");
    setError(reason);
  }

  function handleFileDrop(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    setIsDragging(false);
    if (!canEdit || busy) {
      return;
    }

    const files = Array.from(event.dataTransfer.files);
    if (files.length !== 1) {
      rejectFile("Pilih satu file CSV atau XLSX untuk diunggah.");
      return;
    }
    void chooseFile(files[0]);
  }

  function handleFileDragOver(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    if (canEdit && !busy) {
      setIsDragging(true);
    }
  }

  function handleFileDragLeave(event: DragEvent<HTMLButtonElement>) {
    const nextTarget = event.relatedTarget;
    if (
      !(nextTarget instanceof Node) ||
      !event.currentTarget.contains(nextTarget)
    ) {
      setIsDragging(false);
    }
  }

  function chooseFile(selected: File) {
    const extension = selected.name.split(".").at(-1)?.toLowerCase();
    if (extension !== "csv" && extension !== "xlsx") {
      rejectFile("Format file harus CSV atau XLSX.");
      return;
    }
    if (selected.size > 4 * 1024 * 1024) {
      rejectFile("Ukuran file maksimal 4 MB.");
      return;
    }
    void inspectFile(selected);
  }

  async function readResponse(response: Response): Promise<ApiResult> {
    const payload: unknown = await response.json();
    return apiResultSchema.parse(payload);
  }

  async function inspectFile(selected: File) {
    setBusy(true);
    setError("");
    setMessage("");
    setPreview(null);
    setHeaders([]);
    setFile(selected);
    const formData = new FormData();
    formData.set("file", selected);
    formData.set("inspect", "true");

    try {
      const response = await fetch(`/api/events/${eventId}/coupon-imports`, {
        method: "POST",
        body: formData,
      });
      const result = await readResponse(response);
      if (!response.ok || !result.headers) {
        throw new Error(result.error ?? "File tidak dapat diperiksa.");
      }

      setHeaders(result.headers);
      setMapping(result.defaultMapping ?? emptyMapping);
      setBlockMode(result.defaultMapping?.blockKey ? "column" : "none");
      setMessage(
        `Header terdeteksi dengan ${result.totalRows ?? 0} baris data.`,
      );
    } catch (caught) {
      setFile(null);
      setError(
        caught instanceof Error
          ? caught.message
          : "File tidak dapat diperiksa.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function createPreview() {
    if (!file || !mapping.couponNumber) {
      setError("Pilih kolom nomor kupon terlebih dahulu.");
      return;
    }
    if (blockMode === "column" && !mapping.blockKey) {
      setError("Pilih kolom blok atau gunakan metode blok otomatis.");
      return;
    }

    setBusy(true);
    setError("");
    setMessage("");
    const formData = new FormData();
    formData.set("file", file);
    formData.set(
      "mapping",
      JSON.stringify({
        couponNumber: mapping.couponNumber,
        holderName: mapping.holderName,
        phone: mapping.phone,
        email: mapping.email,
        blockKey: mapping.blockKey,
        status: mapping.status,
        notes: mapping.notes,
      }),
    );
    formData.set("blockMode", blockMode);
    formData.set("blockSize", blockSize);
    formData.set("expandRanges", expandRanges ? "true" : "false");

    try {
      const response = await fetch(`/api/events/${eventId}/coupon-imports`, {
        method: "POST",
        body: formData,
      });
      const result = await readResponse(response);
      if (!response.ok || !result.importId) {
        throw new Error(result.error ?? "Validasi kupon gagal.");
      }
      setPreview({
        id: result.importId,
        importId: result.importId,
        filename: file.name,
        status: result.status ?? "INVALID",
        totalRows: result.totalRows ?? 0,
        validRows: result.validRows ?? 0,
        activeRows: result.activeRows,
        inactiveRows: result.inactiveRows,
        firstCoupon: result.firstCoupon ?? null,
        lastCoupon: result.lastCoupon ?? null,
        invalidRows: result.invalidRows ?? 0,
        validPreview: result.validPreview ?? [],
        inactivePreview: result.inactivePreview ?? [],
        invalidPreview: result.invalidPreview ?? [],
        errorCounts: result.errorCounts,
      });
      setMessage("Preview import siap diperiksa.");
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Validasi kupon gagal.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function loadPreview(importId: string) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(
        `/api/events/${eventId}/coupon-imports/${importId}`,
      );
      const result = await readResponse(response);
      if (!response.ok) {
        throw new Error(result.error ?? "Preview import tidak dapat dimuat.");
      }
      setPreview({
        id: importId,
        importId,
        filename: String(result.filename ?? ""),
        status: String(result.status ?? ""),
        totalRows: Number(result.totalRows ?? 0),
        validRows: Number(result.validRows ?? 0),
        activeRows: result.activeRows,
        inactiveRows: result.inactiveRows,
        firstCoupon: result.firstCoupon ?? null,
        lastCoupon: result.lastCoupon ?? null,
        invalidRows: Number(result.invalidRows ?? 0),
        validPreview: result.validPreview ?? [],
        inactivePreview: result.inactivePreview ?? [],
        invalidPreview: result.invalidPreview ?? [],
      });
      setHeaders([]);
      setFile(null);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Preview import tidak dapat dimuat.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function confirmImport() {
    if (!preview) {
      return;
    }
    if (preview.invalidRows > 0) {
      const accepted = await confirm({
        title: "Abaikan Baris Tidak Valid?",
        description: `Impor ${preview.validRows.toLocaleString("id-ID")} kupon valid dan lewati ${preview.invalidRows.toLocaleString("id-ID")} baris yang memiliki kesalahan format?`,
        confirmLabel: "Impor Kupon Valid",
        cancelLabel: "Tinjau Kembali",
      });
      if (!accepted) {
        return;
      }
    }

    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(
        `/api/events/${eventId}/coupon-imports/${preview.importId}/confirm`,
        { method: "POST" },
      );
      const result = await readResponse(response);
      if (!response.ok) {
        throw new Error(result.error ?? "Import kupon gagal.");
      }
      setMessage(`${result.importedRows ?? 0} kupon berhasil diimport.`);
      setPreview(null);
      setHeaders([]);
      setFile(null);
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Import kupon gagal.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function cancelImport() {
    if (!preview) {
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(
        `/api/events/${eventId}/coupon-imports/${preview.importId}`,
        { method: "DELETE" },
      );
      const result = await readResponse(response);
      if (!response.ok) {
        throw new Error(
          result.error ?? "Preview import tidak dapat dibatalkan.",
        );
      }
      setPreview(null);
      setHeaders([]);
      setFile(null);
      setMessage("Preview import dibatalkan.");
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Preview import tidak dapat dibatalkan.",
      );
    } finally {
      setBusy(false);
    }
  }

  function updateMapping(
    key: keyof CouponColumnMapping,
    event: ChangeEvent<HTMLSelectElement>,
  ) {
    setMapping((current) => ({
      ...current,
      [key]: event.target.value || undefined,
    }));
  }

  return (
    <div className="coupon-import-workflow">
      {canEdit && (
        <div className="coupon-import-upload">
          <div className="coupon-import-file-picker">
            <input
              accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              aria-label="Pilih file kupon CSV atau XLSX"
              disabled={busy}
              onChange={(event) => {
                const selected = event.target.files?.[0];
                event.target.value = "";
                if (selected) {
                  chooseFile(selected);
                }
              }}
              ref={fileInputRef}
              type="file"
            />
            <button
              aria-label="Pilih atau letakkan file CSV atau XLSX"
              className={`coupon-dropzone ${isDragging ? "is-dragging" : ""}`}
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              onDragLeave={handleFileDragLeave}
              onDragOver={handleFileDragOver}
              onDrop={handleFileDrop}
              type="button"
            >
              <strong>
                {file ? file.name : "Pilih atau letakkan file di sini"}
              </strong>
              <span>
                {file
                  ? `${(file.size / 1024).toFixed(1)} KB · ${headers.length} kolom terdeteksi`
                  : "Seret file CSV/XLSX ke area ini atau klik untuk memilih. Kolom NOMOR KUPON dan NAMA PEMBELI dikenali otomatis."}
              </span>
              <small>
                Maksimal 5 MB dan 25.000 baris. Format .xls lama perlu disimpan
                sebagai .xlsx.
              </small>
            </button>
          </div>
          <div className="coupon-template-links">
            <a
              className="button button-quiet"
              download
              href="/api/coupon-import-template"
            >
              Unduh template CSV
            </a>
            <a
              className="button button-quiet"
              download
              href="/api/coupon-import-template?format=xlsx"
            >
              Unduh template XLSX
            </a>
          </div>
        </div>
      )}

      {headers.length > 0 && !preview && (
        <div className="coupon-import-mapping">
          <h3>Pemetaan kolom</h3>
          <p>Pastikan setiap data kupon dipetakan ke kolom yang tepat.</p>
          <div className="coupon-mapping-grid">
            {mappingFields.map((field) => (
              <label className="form-field" key={field.key}>
                <span>
                  {field.label}
                  {field.required ? " *" : ""}
                </span>
                <select
                  disabled={busy}
                  onChange={(event) => updateMapping(field.key, event)}
                  value={mapping[field.key] ?? ""}
                >
                  <option value="">Tidak digunakan</option>
                  {headers.map((header) => (
                    <option key={header} value={header}>
                      {header}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <label className="form-field">
            <span>Metode pengisian blok</span>
            <select
              disabled={busy}
              onChange={(event) => {
                const value = event.target.value;
                if (
                  value === "none" ||
                  value === "column" ||
                  value === "automatic"
                ) {
                  setBlockMode(value);
                }
              }}
              value={blockMode}
            >
              <option value="none">Tanpa blok</option>
              <option value="column">Gunakan kolom file</option>
              <option value="automatic">
                Buat otomatis dari rentang nomor
              </option>
            </select>
          </label>
          {blockMode === "automatic" && (
            <label className="form-field">
              <span>Jumlah nomor per blok</span>
              <input
                max={1_000_000}
                min={1}
                onChange={(event) => setBlockSize(event.target.value)}
                type="number"
                value={blockSize}
              />
              <small>
                Contoh ukuran 1.000: 0001–1000 menjadi A, 1001–2000 menjadi B.
              </small>
            </label>
          )}
          <label className="poka-inline-checkbox">
            <input
              checked={expandRanges}
              disabled={busy}
              onChange={(event) => setExpandRanges(event.target.checked)}
              type="checkbox"
            />
            <span>
              <strong>Pecah rentang kupon otomatis</strong> (contoh:{" "}
              <code>0001 - 0010</code> → 10 kupon satuan)
            </span>
          </label>
          <button
            className="button button-primary"
            disabled={busy || !mapping.couponNumber}
            onClick={() => void createPreview()}
            type="button"
          >
            {busy ? "Memvalidasi..." : "Validasi dan lihat preview"}
          </button>
        </div>
      )}

      {recentImports.filter((item) => item.id !== preview?.importId).length > 0 &&
        canEdit && (
          <div className="coupon-import-resume">
            <h3>Preview tersimpan</h3>
            {recentImports
              .filter((item) => item.id !== preview?.importId)
              .map((item) => (
            <div className="coupon-import-history-row" key={item.id}>
              <span>
                <strong>{item.filename}</strong>
                <small>
                  {item.validRows} valid · {item.invalidRows} invalid ·{" "}
                  {item.status}
                </small>
              </span>
              <button
                className="button button-quiet"
                disabled={busy}
                onClick={() => void loadPreview(item.id)}
                type="button"
              >
                Lanjutkan
              </button>
            </div>
          ))}
        </div>
      )}

      {preview && (
        <div className="coupon-import-preview">
          <h3>Preview: {preview.filename}</h3>
          <div className="coupon-import-counts">
            <span>
              Total <strong>{preview.totalRows.toLocaleString("id-ID")}</strong>
            </span>
            <span>
              Valid <strong>{preview.validRows.toLocaleString("id-ID")}</strong>
            </span>
            {typeof preview.activeRows === "number" && (
              <span>
                Aktif <strong>{preview.activeRows.toLocaleString("id-ID")}</strong>
              </span>
            )}
            {typeof preview.inactiveRows === "number" && preview.inactiveRows > 0 && (
              <span>
                Nonaktif{" "}
                <strong>{preview.inactiveRows.toLocaleString("id-ID")}</strong>
              </span>
            )}
            <span>
              Invalid <strong>{preview.invalidRows.toLocaleString("id-ID")}</strong>
            </span>
          </div>
          {preview.invalidRows > 0 && (
            <p className="form-error" role="status">
              Hanya baris valid yang akan disimpan. Baris invalid dapat
              diperbaiki pada file lalu diunggah ulang.
            </p>
          )}
          {preview.errorCounts &&
            Object.entries(preview.errorCounts).length > 0 && (
              <ul className="coupon-error-summary">
                {Object.entries(preview.errorCounts).map(([label, total]) => (
                  <li key={label}>
                    {label} <strong>{total}</strong>
                  </li>
                ))}
              </ul>
            )}
          {preview.firstCoupon && preview.lastCoupon && (
            <div className="poka-formula-pill">
              <span>
                Rentang kupon valid:{" "}
                <strong>
                  {preview.firstCoupon} s/d {preview.lastCoupon}
                </strong>{" "}
                ({preview.validRows.toLocaleString("id-ID")} kupon siap disimpan).
                Kolom Blok dapat diisi otomatis lewat tab{" "}
                <strong>Bagi Blok Otomatis</strong> setelah konfirmasi.
              </span>
            </div>
          )}
          {preview.validPreview.length > 0 && (
            <>
              <PreviewTable rows={preview.validPreview} showErrors={false} />
              {preview.validRows > preview.validPreview.length && (
                <small className="manual-save-hint">
                  Menampilkan {preview.validPreview.length} sampel pertama dari{" "}
                  <strong>{preview.validRows.toLocaleString("id-ID")}</strong>{" "}
                  kupon valid (+
                  {(
                    preview.validRows - preview.validPreview.length
                  ).toLocaleString("id-ID")}{" "}
                  kupon lainnya siap diimport).
                </small>
              )}
            </>
          )}
          {preview.inactivePreview && preview.inactivePreview.length > 0 && (
            <>
              <h4>
                Sampel Kupon Nonaktif / Tidak Terjual (
                {(preview.inactiveRows ?? preview.inactivePreview.length).toLocaleString(
                  "id-ID",
                )}{" "}
                kupon)
              </h4>
              <PreviewTable rows={preview.inactivePreview} showErrors={false} />
            </>
          )}
          {preview.invalidPreview.length > 0 && (
            <>
              <h4>Baris invalid</h4>
              <PreviewTable rows={preview.invalidPreview} showErrors />
              {preview.invalidRows > preview.invalidPreview.length && (
                <small>
                  Menampilkan {preview.invalidPreview.length} dari{" "}
                  {preview.invalidRows} baris invalid.
                </small>
              )}
            </>
          )}
          <div className="coupon-import-actions">
            {canEdit && preview.validRows > 0 && (
              <button
                className="button button-primary"
                disabled={busy}
                onClick={() => void confirmImport()}
                type="button"
              >
                {busy ? "Menyimpan..." : "Konfirmasi import"}
              </button>
            )}
            {canEdit && (
              <button
                className="button button-quiet"
                disabled={busy}
                onClick={() => void cancelImport()}
                type="button"
              >
                Batalkan preview
              </button>
            )}
          </div>
        </div>
      )}

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="form-success" role="status">
          {message}
        </p>
      )}
      {busy && <p role="status">Sedang memproses file...</p>}
    </div>
  );
}

function PreviewTable({
  rows,
  showErrors,
}: {
  rows: PreviewRow[];
  showErrors: boolean;
}) {
  return (
    <div className="coupon-table-wrap">
      <table className="events-table coupon-table">
        <thead>
          <tr>
            <th>BARIS</th>
            <th>NOMOR KUPON</th>
            <th>NAMA</th>
            <th>STATUS</th>
            <th>BLOK</th>
            {showErrors && <th>VALIDASI</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.rowNumber}-${row.couponNumber}`}>
              <td>{row.rowNumber}</td>
              <td>
                <strong>{row.couponNumber || "—"}</strong>
              </td>
              <td>{row.holderName || "—"}</td>
              <td>
                <span
                  className={`status-pill ${
                    row.couponStatus === "INACTIVE"
                      ? "status-draft"
                      : "status-active"
                  }`}
                >
                  <span />
                  {row.couponStatus === "INACTIVE" ? "Nonaktif" : "Aktif"}
                </span>
              </td>
              <td>{row.blockKey || "—"}</td>
              {showErrors && <td>{row.errors?.join(" ") || "—"}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
