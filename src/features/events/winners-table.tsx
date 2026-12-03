"use client";

import { useState, useEffect, useRef } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  Award,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Dices,
  Download,
  Eye,
  Gift,
  Hash,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Printer,
  ShieldCheck,
  Ticket,
  Trophy,
  Upload,
  User,
  Users,
  X,
} from "lucide-react";
import { useToast } from "@/components/ui/feedback";
import { WinnerPhotoUpload } from "./winner-photo-upload";
import { VoidWinnerForm } from "./void-winner-form";
import { downloadWinnerCertificateJpg } from "./certificate-image";
import { WebcamCaptureModal } from "./webcam-capture-modal";

export type WinnerDetailItem = {
  id: string;
  prizeId: string;
  prizeName: string;
  prizeCategory: string | null;
  prizeTier: number;
  prizeDescription?: string | null;
  slotNumber: number | null;
  couponNumber: string;
  holderName: string | null;
  phone?: string | null;
  email?: string | null;
  blockKey?: string | null;
  photoUrl: string | null;
  finalizedAt: Date | null;
  createdAt: Date;
  strategy: "RANDOM" | "HYBRID";
  policySnapshot: Record<string, unknown>;
  sequenceNo: number;
  poolSize?: number | null;
  operatorName?: string | null;
};

type Props = {
  winners: WinnerDetailItem[];
  eventId: string;
  eventStatus: string;
  eventTitle?: string;
  eventDate?: Date | null;
  eventLocation?: string | null;
  canEditPhoto: boolean;
  canCorrectResults: boolean;
};

function formatFullDate(date: Date | null | undefined): string {
  if (!date) return "—";
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(new Date(date)) + " WIB";
}

function formatShortDate(date: Date | null | undefined): string {
  if (!date) return "—";
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  }).format(new Date(date));
}

export function WinnersTable({
  winners,
  eventId,
  eventStatus,
  eventTitle = "Acara Undian",
  eventDate = null,
  eventLocation = null,
  canEditPhoto,
  canCorrectResults,
}: Props) {
  const router = useRouter();
  const toast = useToast();
  const [selectedWinner, setSelectedWinner] = useState<WinnerDetailItem | null>(null);
  const [downloadingJpg, setDownloadingJpg] = useState(false);
  const [showModalWebcam, setShowModalWebcam] = useState(false);
  const [uploadingModalPhoto, setUploadingModalPhoto] = useState(false);
  const modalFileInputRef = useRef<HTMLInputElement | null>(null);

  // Close modal on ESC key
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (!showModalWebcam) {
          setSelectedWinner(null);
        }
      }
    }
    if (selectedWinner) {
      window.addEventListener("keydown", handleKeyDown);
      return () => window.removeEventListener("keydown", handleKeyDown);
    }
  }, [selectedWinner, showModalWebcam]);

  async function handleModalUpload(file: File) {
    if (!selectedWinner) return;

    if (file.size > 4 * 1024 * 1024) {
      toast.error("Ukuran foto maksimal 4 MB.");
      return;
    }

    setUploadingModalPhoto(true);
    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await fetch(
        `/api/events/${eventId}/winners/${selectedWinner.id}/photo`,
        {
          method: "POST",
          body: formData,
        },
      );

      const data = (await res.json()) as {
        success?: boolean;
        photoUrl?: string;
        error?: string;
      };

      if (!res.ok || !data.success) {
        throw new Error(data.error || "Gagal mengunggah foto.");
      }

      // Update in-memory winner item in modal
      setSelectedWinner((prev) =>
        prev ? { ...prev, photoUrl: data.photoUrl ?? null } : null,
      );
      toast.success("Foto dokumentasi pemenang berhasil disimpan.");
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Gagal mengunggah foto.",
      );
      throw err;
    } finally {
      setUploadingModalPhoto(false);
      if (modalFileInputRef.current) modalFileInputRef.current.value = "";
    }
  }

  async function handleDownloadJpg() {
    if (!selectedWinner) return;
    setDownloadingJpg(true);
    try {
      await downloadWinnerCertificateJpg(selectedWinner, {
        title: eventTitle,
        eventAt: eventDate,
        location: eventLocation,
      });
      toast.success("Bukti pemenang berhasil disimpan sebagai JPG.");
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Gagal mengunduh gambar sertifikat.",
      );
    } finally {
      setDownloadingJpg(false);
    }
  }

  function handlePrintPdf() {
    if (!selectedWinner) return;
    window.open(
      `/events/${eventId}/winners/${selectedWinner.id}/certificate?print=true`,
      "_blank",
      "width=980,height=1200",
    );
  }


  return (
    <>
      <div className="events-table-wrap">
        <table className="events-table results-table">
          <thead>
            <tr>
              <th>FOTO DOKUMENTASI</th>
              <th>HADIAH</th>
              <th>SLOT</th>
              <th>NOMOR KUPON</th>
              <th>PEMENANG</th>
              <th>WAKTU FINALISASI</th>
              <th>STRATEGI</th>
              <th>AKSI</th>
              {(eventStatus === "COMPLETED" || eventStatus === "RUNNING") &&
                canCorrectResults && <th>UNDIAN ULANG</th>}
            </tr>
          </thead>
          <tbody>
            {winners.map((winner) => (
              <tr
                className="winner-row-clickable"
                key={winner.id}
                onClick={() => setSelectedWinner(winner)}
                title="Klik baris untuk melihat rincian pemenang"
              >
                <td onClick={(e) => e.stopPropagation()}>
                  <WinnerPhotoUpload
                    canEdit={canEditPhoto}
                    eventId={eventId}
                    holderName={winner.holderName}
                    initialPhotoUrl={winner.photoUrl}
                    prizeName={winner.prizeName}
                    winnerId={winner.id}
                  />
                </td>
                <td>
                  <span className="winner-table-prize">
                    <strong>{winner.prizeName}</strong>
                    {winner.prizeCategory && (
                      <small className="winner-table-category">
                        {winner.prizeCategory} · Tier {winner.prizeTier}
                      </small>
                    )}
                  </span>
                </td>
                <td>{winner.slotNumber ?? "—"}</td>
                <td>
                  <span className="winner-coupon-badge">
                    {winner.couponNumber}
                  </span>
                </td>
                <td>
                  <div className="winner-table-holder">
                    <strong>{winner.holderName || "—"}</strong>
                    {winner.blockKey && (
                      <small className="winner-table-block">
                        Blok: {winner.blockKey}
                      </small>
                    )}
                  </div>
                </td>
                <td>{formatShortDate(winner.finalizedAt ?? winner.createdAt)}</td>
                <td>
                  <span className="winner-strategy-tag">
                    {winner.strategy === "HYBRID" ? "Hybrid" : "Random"}
                  </span>
                </td>
                <td onClick={(e) => e.stopPropagation()}>
                  <button
                    className="button button-quiet button-sm winner-detail-trigger"
                    onClick={() => setSelectedWinner(winner)}
                    title="Lihat rincian lengkap pemenang"
                    type="button"
                  >
                    <Eye size={14} />
                    <span>Detail</span>
                  </button>
                </td>
                {(eventStatus === "COMPLETED" || eventStatus === "RUNNING") &&
                  canCorrectResults && (
                    <td onClick={(e) => e.stopPropagation()}>
                      <VoidWinnerForm
                        eventId={eventId}
                        winnerId={winner.id}
                      />
                    </td>
                  )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Winner Detail Modal */}
      {selectedWinner && (
        <div
          aria-modal="true"
          className="modal-backdrop winner-detail-modal-backdrop"
          onClick={() => setSelectedWinner(null)}
          role="dialog"
        >
          <div
            className="modal-card winner-detail-modal-card"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="winner-detail-modal-header">
              <div className="winner-detail-title-group">
                <span className="winner-confirmed-pill">
                  <CheckCircle2 size={14} /> Pemenang Sah Terkonfirmasi
                </span>
                <h3>Detail Pemenang Undian</h3>
                <p>Informasi lengkap penerima hadiah dan bukti audit sistem.</p>
              </div>
              <button
                aria-label="Tutup detail pemenang"
                className="winner-detail-close-btn"
                onClick={() => setSelectedWinner(null)}
                type="button"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="winner-detail-modal-body">
              {/* Card 1: Ticket & Prize Highlight */}
              <div className="winner-hero-card">
                <div className="winner-ticket-display">
                  <span className="winner-ticket-label">
                    <Ticket size={14} /> NOMOR KUPON PEMENANG
                  </span>
                  <strong className="winner-ticket-number">
                    {selectedWinner.couponNumber}
                  </strong>
                  <span className="winner-ticket-holder">
                    {selectedWinner.holderName || "Nama Pemegang Tidak Dicatat"}
                  </span>
                </div>

                <div className="winner-prize-display">
                  <span className="winner-prize-badge">
                    <Trophy size={14} /> Tier {selectedWinner.prizeTier} ·{" "}
                    {selectedWinner.prizeCategory || "Hadiah Undian"}
                  </span>
                  <h4>{selectedWinner.prizeName}</h4>
                  {selectedWinner.slotNumber && (
                    <p className="winner-slot-badge">
                      Slot Hadiah Ke-<strong>{selectedWinner.slotNumber}</strong>
                    </p>
                  )}
                  {selectedWinner.prizeDescription && (
                    <p className="winner-prize-desc">
                      {selectedWinner.prizeDescription}
                    </p>
                  )}
                </div>
              </div>

              {/* Card 2: Documentation Photo */}
              <div className="winner-detail-section">
                <div className="winner-detail-section-title">
                  <Award size={16} />
                  <span>Foto Dokumentasi Penyerahan</span>
                </div>
                {selectedWinner.photoUrl ? (
                  <div className="winner-detail-photo-wrap">
                    <img
                      alt={`Dokumentasi ${selectedWinner.holderName || "Pemenang"}`}
                      className="winner-detail-photo"
                      src={selectedWinner.photoUrl}
                    />
                    <div className="winner-detail-photo-meta">
                      <div className="winner-detail-photo-meta-text">
                        <ShieldCheck size={14} />
                        <span>Foto dokumentasi penyerahan resmi tersimpan di server.</span>
                      </div>
                      {canEditPhoto && (
                        <div className="winner-detail-photo-btn-row">
                          <button
                            type="button"
                            className="button button-quiet button-sm"
                            disabled={uploadingModalPhoto}
                            onClick={() => setShowModalWebcam(true)}
                            title="Ganti foto pemenang menggunakan webcam"
                          >
                            <Camera size={13} /> Ganti via Webcam
                          </button>
                          <button
                            type="button"
                            className="button button-quiet button-sm"
                            disabled={uploadingModalPhoto}
                            onClick={() => modalFileInputRef.current?.click()}
                            title="Ganti foto dari berkas komputer"
                          >
                            <Upload size={13} /> Ganti via Berkas
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="winner-detail-no-photo">
                    <Award size={28} />
                    <p>Belum ada foto dokumentasi penyerahan yang diunggah.</p>
                    {canEditPhoto ? (
                      <div className="winner-detail-photo-actions-empty">
                        <button
                          type="button"
                          className="button button-primary button-sm"
                          disabled={uploadingModalPhoto}
                          onClick={() => setShowModalWebcam(true)}
                          title="Ambil foto pemenang menggunakan webcam sekarang"
                        >
                          <Camera size={14} /> Ambil Foto via Webcam
                        </button>
                        <button
                          type="button"
                          className="button button-quiet button-sm"
                          disabled={uploadingModalPhoto}
                          onClick={() => modalFileInputRef.current?.click()}
                          title="Unggah berkas foto dari komputer"
                        >
                          <Upload size={14} /> Unggah dari Berkas
                        </button>
                      </div>
                    ) : (
                      <small>
                        Foto belum ditambahkan untuk pemenang ini.
                      </small>
                    )}
                  </div>
                )}
              </div>

              {/* Card 3: Participant Information Grid */}
              <div className="winner-detail-section">
                <div className="winner-detail-section-title">
                  <User size={16} />
                  <span>Informasi Pemegang Kupon</span>
                </div>
                <div className="winner-info-grid">
                  <div className="winner-info-item">
                    <span className="winner-info-label">
                      <User size={13} /> Nama Pemegang
                    </span>
                    <strong className="winner-info-value">
                      {selectedWinner.holderName || "—"}
                    </strong>
                  </div>
                  <div className="winner-info-item">
                    <span className="winner-info-label">
                      <Ticket size={13} /> Nomor Kupon
                    </span>
                    <strong className="winner-info-value">
                      {selectedWinner.couponNumber}
                    </strong>
                  </div>
                  <div className="winner-info-item">
                    <span className="winner-info-label">
                      <Phone size={13} /> Nomor Telepon / HP
                    </span>
                    <strong className="winner-info-value">
                      {selectedWinner.phone || "—"}
                    </strong>
                  </div>
                  <div className="winner-info-item">
                    <span className="winner-info-label">
                      <Mail size={13} /> Email
                    </span>
                    <strong className="winner-info-value">
                      {selectedWinner.email || "—"}
                    </strong>
                  </div>
                  <div className="winner-info-item">
                    <span className="winner-info-label">
                      <MapPin size={13} /> Blok / Wilayah
                    </span>
                    <strong className="winner-info-value">
                      {selectedWinner.blockKey || "—"}
                    </strong>
                  </div>
                  <div className="winner-info-item">
                    <span className="winner-info-label">
                      <CheckCircle2 size={13} /> Status Hasil
                    </span>
                    <strong className="winner-info-value text-emerald">
                      CONFIRMED (Sah)
                    </strong>
                  </div>
                </div>
              </div>

              {/* Card 4: Audit Trail & Integrity */}
              <div className="winner-detail-section">
                <div className="winner-detail-section-title">
                  <ShieldCheck size={16} />
                  <span>Audit Trail &amp; Integritas Pengundian</span>
                </div>
                <div className="winner-audit-grid">
                  <div className="winner-info-item">
                    <span className="winner-info-label">
                      <Clock size={13} /> Waktu Finalisasi
                    </span>
                    <strong className="winner-info-value">
                      {formatFullDate(selectedWinner.finalizedAt ?? selectedWinner.createdAt)}
                    </strong>
                  </div>
                  <div className="winner-info-item">
                    <span className="winner-info-label">
                      <Hash size={13} /> Putaran Undian
                    </span>
                    <strong className="winner-info-value">
                      Putaran ke-{selectedWinner.sequenceNo}
                    </strong>
                  </div>
                  <div className="winner-info-item">
                    <span className="winner-info-label">
                      <Dices size={13} /> Metode Pengundian
                    </span>
                    <strong className="winner-info-value">
                      {selectedWinner.strategy === "HYBRID"
                        ? "Hybrid (Pemerataan Blok)"
                        : "Random Kriptografis (CSPRNG)"}
                    </strong>
                  </div>
                  <div className="winner-info-item">
                    <span className="winner-info-label">
                      <Users size={13} /> Pool Kupon Bersaing
                    </span>
                    <strong className="winner-info-value">
                      {selectedWinner.poolSize !== undefined && selectedWinner.poolSize !== null
                        ? `${selectedWinner.poolSize.toLocaleString("id-ID")} kupon aktif`
                        : "Tercatat di log undian"}
                    </strong>
                  </div>
                  <div className="winner-info-item">
                    <span className="winner-info-label">
                      <User size={13} /> Operator Pemutar
                    </span>
                    <strong className="winner-info-value">
                      {selectedWinner.operatorName || "Operator Konsol"}
                    </strong>
                  </div>
                  <div className="winner-info-item">
                    <span className="winner-info-label">
                      <ShieldCheck size={13} /> Menang Ulang
                    </span>
                    <strong className="winner-info-value">
                      {selectedWinner.policySnapshot?.allowRepeatWinner
                        ? "Diizinkan"
                        : "Tidak diizinkan"}
                    </strong>
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="winner-detail-modal-footer">
              <button
                className="button button-quiet"
                onClick={() => setSelectedWinner(null)}
                type="button"
              >
                Tutup
              </button>

              <button
                className="button button-quiet"
                disabled={downloadingJpg}
                onClick={handleDownloadJpg}
                title="Simpan surat bukti pemenang dalam format gambar JPG (1 Halaman A4)"
                type="button"
              >
                {downloadingJpg ? (
                  <>
                    <Loader2 className="spin" size={15} /> Menyimpan JPG...
                  </>
                ) : (
                  <>
                    <Download size={15} /> Simpan Gambar (JPG)
                  </>
                )}
              </button>

              <button
                className="button button-primary"
                onClick={handlePrintPdf}
                title="Buka dokumen bukti pemenang yang dioptimalkan pas 1 halaman A4 dan cetak / simpan sebagai PDF"
                type="button"
              >
                <Printer size={15} /> Cetak Bukti (PDF A4)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hidden file input for modal uploads */}
      <input
        ref={modalFileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        style={{ display: "none" }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleModalUpload(file);
        }}
      />

      {/* Modal Webcam Capture */}
      {selectedWinner && (
        <WebcamCaptureModal
          isOpen={showModalWebcam}
          onCapture={handleModalUpload}
          onClose={() => setShowModalWebcam(false)}
          prizeName={selectedWinner.prizeName}
          winnerName={selectedWinner.holderName}
        />
      )}
    </>
  );
}
