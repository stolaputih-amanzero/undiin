"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Pencil, Trash2, X } from "lucide-react";

type Props = {
  eventId: string;
  couponId: string;
  couponNumber: string;
  holderName: string | null;
  blockKey: string | null;
  canEdit: boolean;
};

export function CouponRowActions({
  eventId,
  couponId,
  couponNumber: initialCouponNumber,
  holderName: initialHolderName,
  blockKey: initialBlockKey,
  canEdit,
}: Props) {
  const router = useRouter();
  const [isEditing, setIsEditing] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [couponNumber, setCouponNumber] = useState(initialCouponNumber);
  const [holderName, setHolderName] = useState(initialHolderName ?? "");
  const [blockKey, setBlockKey] = useState(initialBlockKey ?? "");

  if (!canEdit) {
    return null;
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");

    try {
      const response = await fetch(
        `/api/events/${eventId}/coupons/${couponId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            couponNumber,
            holderName: holderName.trim() || null,
            blockKey: blockKey.trim() || null,
          }),
        },
      );

      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(data.error ?? "Gagal menyimpan perubahan kupon.");
      }

      setIsEditing(false);
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Gagal menyimpan perubahan kupon.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    setBusy(true);
    setError("");

    try {
      const response = await fetch(
        `/api/events/${eventId}/coupons/${couponId}`,
        { method: "DELETE" },
      );

      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(data.error ?? "Gagal menghapus kupon.");
      }

      setIsDeleting(false);
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Gagal menghapus kupon.",
      );
      setBusy(false);
    }
  }

  return (
    <>
      <div className="coupon-row-actions">
        {isDeleting ? (
          <div className="coupon-delete-confirm">
            <span className="coupon-delete-prompt">Hapus?</span>
            <button
              className="button button-danger button-xs"
              disabled={busy}
              onClick={handleDelete}
              type="button"
            >
              {busy ? <Loader2 className="spin" size={12} /> : "Ya"}
            </button>
            <button
              className="button button-quiet button-xs"
              disabled={busy}
              onClick={() => setIsDeleting(false)}
              type="button"
            >
              Batal
            </button>
          </div>
        ) : (
          <>
            <button
              aria-label={`Edit kupon ${couponNumber}`}
              className="button-icon-action"
              onClick={() => {
                setError("");
                setIsEditing(true);
              }}
              title="Edit kupon"
              type="button"
            >
              <Pencil size={15} />
            </button>
            <button
              aria-label={`Hapus kupon ${couponNumber}`}
              className="button-icon-action button-icon-danger"
              onClick={() => {
                setError("");
                setIsDeleting(true);
              }}
              title="Hapus kupon"
              type="button"
            >
              <Trash2 size={15} />
            </button>
          </>
        )}
      </div>

      {isEditing && (
        <div
          aria-modal="true"
          className="modal-backdrop"
          role="dialog"
          onClick={() => !busy && setIsEditing(false)}
        >
          <div
            className="modal-card coupon-edit-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <p className="eyebrow">EDIT KUPON</p>
                <h3>Ubah Data Kupon</h3>
              </div>
              <button
                className="button-icon-action"
                disabled={busy}
                onClick={() => setIsEditing(false)}
                type="button"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSave}>
              <div className="modal-body">
                {error && <div className="callout callout-error">{error}</div>}

                <label className="form-field">
                  Nomor Kupon *
                  <input
                    disabled={busy}
                    maxLength={128}
                    onChange={(e) => setCouponNumber(e.target.value)}
                    required
                    type="text"
                    value={couponNumber}
                  />
                  <small>
                    Prefix, format angka, dan suffix dapat diubah langsung di
                    sini.
                  </small>
                </label>

                <label className="form-field">
                  Nama Pemegang (Opsional)
                  <input
                    disabled={busy}
                    maxLength={255}
                    onChange={(e) => setHolderName(e.target.value)}
                    placeholder="mis. Budi Santoso"
                    type="text"
                    value={holderName}
                  />
                </label>

                <label className="form-field">
                  Blok Kupon (Opsional)
                  <input
                    disabled={busy}
                    maxLength={100}
                    onChange={(e) => setBlockKey(e.target.value)}
                    placeholder="mis. A atau B01"
                    type="text"
                    value={blockKey}
                  />
                  <small>Kosongkan jika kupon tidak menggunakan blok.</small>
                </label>
              </div>

              <div className="modal-footer">
                <button
                  className="button button-quiet"
                  disabled={busy}
                  onClick={() => setIsEditing(false)}
                  type="button"
                >
                  Batal
                </button>
                <button
                  className="button button-primary"
                  disabled={busy || !couponNumber.trim()}
                  type="submit"
                >
                  {busy ? (
                    <>
                      <Loader2 className="spin" size={14} /> Menyimpan...
                    </>
                  ) : (
                    "Simpan Perubahan"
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
