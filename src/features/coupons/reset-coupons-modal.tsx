"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2, Trash2, X } from "lucide-react";

type Props = {
  eventId: string;
  totalCoupons: number;
};

export function ResetCouponsModal({ eventId, totalCoupons }: Props) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [confirmInput, setConfirmInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const isConfirmed = confirmInput.trim().toUpperCase() === "HAPUS";

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    if (!isConfirmed) return;

    setBusy(true);
    setError("");

    try {
      const response = await fetch(`/api/events/${eventId}/coupons`, {
        method: "DELETE",
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(data.error ?? "Gagal mengosongkan kupon.");
      }

      setIsOpen(false);
      setConfirmInput("");
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Gagal mengosongkan kupon.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        className="button button-danger-outline button-sm"
        onClick={() => {
          setError("");
          setConfirmInput("");
          setIsOpen(true);
        }}
        type="button"
      >
        <Trash2 size={14} />
        Kosongkan semua kupon
      </button>

      {isOpen && (
        <div
          aria-modal="true"
          className="modal-backdrop"
          role="dialog"
          onClick={() => !busy && setIsOpen(false)}
        >
          <div
            className="modal-card reset-coupons-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div className="reset-modal-title-group">
                <div className="danger-icon-circle">
                  <AlertTriangle size={20} />
                </div>
                <div>
                  <p className="eyebrow danger-eyebrow">TINDAKAN BERBAHAYA</p>
                  <h3>Kosongkan Semua Kupon</h3>
                </div>
              </div>
              <button
                className="button-icon-action"
                disabled={busy}
                onClick={() => setIsOpen(false)}
                type="button"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleReset}>
              <div className="modal-body">
                {error && <div className="callout callout-error">{error}</div>}

                <p className="reset-modal-desc">
                  Tindakan ini akan <strong>menghapus permanen seluruh</strong>{" "}
                  <span className="badge badge-danger">
                    {totalCoupons.toLocaleString("id-ID")} kupon
                  </span>{" "}
                  pada acara ini. Sangat cocok jika Anda salah menentukan
                  rentang nomor, prefix, atau blok dan ingin membuat ulang dari
                  awal.
                </p>

                <div className="callout callout-warning">
                  Data kupon yang dihapus tidak dapat dipulihkan. Pastikan Anda
                  benar-benar ingin menghapusnya.
                </div>

                <label className="form-field">
                  Untuk konfirmasi, ketik kata <strong>HAPUS</strong> di bawah
                  ini:
                  <input
                    autoFocus
                    disabled={busy}
                    onChange={(e) => setConfirmInput(e.target.value)}
                    placeholder="HAPUS"
                    type="text"
                    value={confirmInput}
                  />
                </label>
              </div>

              <div className="modal-footer">
                <button
                  className="button button-quiet"
                  disabled={busy}
                  onClick={() => setIsOpen(false)}
                  type="button"
                >
                  Batal
                </button>
                <button
                  className="button button-danger"
                  disabled={busy || !isConfirmed}
                  type="submit"
                >
                  {busy ? (
                    <>
                      <Loader2 className="spin" size={14} /> Menghapus...
                    </>
                  ) : (
                    "Hapus Semua Kupon"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
