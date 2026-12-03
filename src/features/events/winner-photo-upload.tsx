"use client";

import { Camera, Image as ImageIcon, Loader2, Trash2, Upload, X, ZoomIn } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useConfirm, useToast } from "@/components/ui/feedback";
import { WebcamCaptureModal } from "./webcam-capture-modal";

type Props = {
  eventId: string;
  winnerId: string;
  holderName: string | null;
  prizeName: string;
  initialPhotoUrl: string | null;
  canEdit: boolean;
};

export function WinnerPhotoUpload({
  eventId,
  winnerId,
  holderName,
  prizeName,
  initialPhotoUrl,
  canEdit,
}: Props) {
  const router = useRouter();
  const confirm = useConfirm();
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(initialPhotoUrl);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [showWebcam, setShowWebcam] = useState(false);

  const uploadPhotoFile = async (file: File) => {
    if (file.size > 4 * 1024 * 1024) {
      setError("Ukuran foto maksimal 4 MB.");
      return;
    }

    setLoading(true);
    setError(null);

    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await fetch(`/api/events/${eventId}/winners/${winnerId}/photo`, {
        method: "POST",
        body: formData,
      });

      const data = (await res.json()) as { success?: boolean; photoUrl?: string; error?: string };
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Gagal mengunggah foto.");
      }

      setPhotoUrl(data.photoUrl ?? null);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengunggah foto.");
      throw err;
    } finally {
      setLoading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await uploadPhotoFile(file);
  };

  const handleDelete = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const accepted = await confirm({
      title: "Hapus Foto Dokumentasi?",
      description:
        "Foto penyerahan pemenang ini akan dihapus dari catatan hasil dan dokumen sertifikat.",
      confirmLabel: "Hapus Foto",
      cancelLabel: "Batal",
      tone: "danger",
    });
    if (!accepted) return;

    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`/api/events/${eventId}/winners/${winnerId}/photo`, {
        method: "DELETE",
      });

      const data = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Gagal menghapus foto.");
      }

      setPhotoUrl(null);
      toast.info("Foto dokumentasi pemenang telah dihapus.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menghapus foto.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="winner-photo-cell">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        style={{ display: "none" }}
        onChange={handleFileChange}
      />

      {loading ? (
        <div className="winner-photo-loading">
          <Loader2 size={16} className="spin" />
          <span>Memproses...</span>
        </div>
      ) : photoUrl ? (
        <div className="winner-photo-preview-wrap">
          <button
            type="button"
            className="winner-photo-thumb-btn"
            onClick={() => setShowPreview(true)}
            title="Klik untuk melihat foto dokumentasi"
          >
            <img
              src={photoUrl}
              alt={`Dokumentasi ${holderName || "Pemenang"}`}
              className="winner-photo-thumb"
            />
            <span className="winner-photo-zoom-icon">
              <ZoomIn size={12} />
            </span>
          </button>

          {canEdit && (
            <div className="winner-photo-actions">
              <button
                type="button"
                className="winner-photo-mini-btn"
                onClick={() => setShowWebcam(true)}
                title="Ganti foto via Webcam"
              >
                <Camera size={12} />
              </button>
              <button
                type="button"
                className="winner-photo-mini-btn"
                onClick={() => fileInputRef.current?.click()}
                title="Ganti foto via Berkas"
              >
                <Upload size={12} />
              </button>
              <button
                type="button"
                className="winner-photo-mini-btn danger"
                onClick={handleDelete}
                title="Hapus foto"
              >
                <Trash2 size={12} />
              </button>
            </div>
          )}
        </div>
      ) : canEdit ? (
        <div className="winner-photo-btn-group">
          <button
            type="button"
            className="winner-photo-upload-btn webcam-btn"
            onClick={() => setShowWebcam(true)}
            title="Ambil foto pemenang langsung dari webcam"
          >
            <Camera size={13} />
            <span>Webcam</span>
          </button>
          <button
            type="button"
            className="winner-photo-upload-btn file-btn"
            onClick={() => fileInputRef.current?.click()}
            title="Unggah berkas foto dari komputer"
          >
            <Upload size={13} />
            <span>Berkas</span>
          </button>
        </div>
      ) : (
        <span className="winner-photo-empty">
          <ImageIcon size={14} />
          <span>Belum ada foto</span>
        </span>
      )}

      {error && <span className="winner-photo-error">{error}</span>}

      {/* Webcam Capture Modal */}
      <WebcamCaptureModal
        isOpen={showWebcam}
        onCapture={uploadPhotoFile}
        onClose={() => setShowWebcam(false)}
        prizeName={prizeName}
        winnerName={holderName}
      />

      {/* Lightbox Preview Modal */}
      {showPreview && photoUrl && (
        <div
          className="winner-photo-modal-backdrop"
          onClick={() => setShowPreview(false)}
        >
          <div
            className="winner-photo-modal-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="winner-photo-modal-header">
              <div>
                <strong>Dokumentasi Penyerahan Hadiah</strong>
                <p>
                  {prizeName} — {holderName || "Pemenang Undian"}
                </p>
              </div>
              <button
                type="button"
                className="winner-photo-modal-close"
                onClick={() => setShowPreview(false)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="winner-photo-modal-body">
              <img
                src={photoUrl}
                alt={`Dokumentasi ${holderName || "Pemenang"}`}
                className="winner-photo-modal-img"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

