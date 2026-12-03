import { notFound, redirect } from "next/navigation";
import QRCode from "qrcode";
import { auth } from "@/auth";
import { getEnv } from "@/lib/env";
import { isUserRole } from "@/lib/auth/roles";
import { getWinnerCertificate } from "@/features/events/results-data";
import { CertificateActions } from "@/features/events/certificate-actions";
import {
  Award,
  Calendar,
  CheckCircle2,
  Clock,
  Dices,
  Gift,
  Hash,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Ticket,
  Trophy,
  User,
  Users,
} from "lucide-react";

type Props = {
  params: Promise<{ eventId: string; winnerId: string }>;
  searchParams: Promise<{ print?: string }>;
};

const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function formatDate(date: Date | null | undefined): string {
  if (!date) return "Tidak ditentukan";
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "long",
    timeZone: "Asia/Jakarta",
  }).format(new Date(date));
}

function formatFullDate(date: Date | null | undefined): string {
  if (!date) return "—";
  return (
    new Intl.DateTimeFormat("id-ID", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      timeZone: "Asia/Jakarta",
    }).format(new Date(date)) + " WIB"
  );
}

export const dynamic = "force-dynamic";

export default async function WinnerCertificatePage({
  params,
  searchParams,
}: Props) {
  const session = await auth();
  if (!session?.user?.id || !isUserRole(session.user.role)) {
    redirect("/login");
  }

  const { eventId, winnerId } = await params;
  if (!uuidPattern.test(eventId) || !uuidPattern.test(winnerId)) {
    notFound();
  }

  const { print } = await searchParams;
  const autoPrint = print === "true" || print === "1";

  const data = await getWinnerCertificate(eventId, winnerId);
  if (!data) {
    notFound();
  }

  const { event, winner } = data;
  const appUrl = getEnv().APP_URL.replace(/\/+$/, "");
  const verifyUrl = `${appUrl}/verify/${winner.id}`;
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, {
    width: 112,
    margin: 1,
    color: { dark: "#0f172a", light: "#ffffff" },
  });

  return (
    <div className="certificate-page-wrap">
      {/* Top Action Bar (Hidden when printed) */}
      <CertificateActions
        autoPrint={autoPrint}
        event={event}
        winner={winner}
      />

      {/* Main Single Page A4 Certificate Container */}
      <div className="certificate-page-container">
        <div className="certificate-inner-border">
          {/* Header */}
          <header className="certificate-header">
            <div className="certificate-brand">
              <Gift size={20} className="certificate-brand-icon" />
              <span>UNDIIN · GRAND DRAW LIVE EXPERIENCE</span>
            </div>
            <h1 className="certificate-title">
              SURAT BUKTI PENGESAHAN PEMENANG
            </h1>
            <p className="certificate-subtitle">
              Dokumen Resmi Pengesahan Pemenang Undian Berhadiah Terverifikasi Sistem
            </p>
          </header>

          {/* Event Meta Box */}
          <div className="certificate-event-bar">
            <div>
              <span className="cert-meta-label">Nama Acara Resmi</span>
              <strong className="cert-meta-val">{event.title}</strong>
            </div>
            <div>
              <span className="cert-meta-label">Waktu &amp; Tempat</span>
              <strong className="cert-meta-val">
                {formatDate(event.eventAt)}
                {event.location ? ` · ${event.location}` : ""}
              </strong>
            </div>
          </div>

          {/* Split Section: Left Ticket Voucher, Right Photo */}
          <div className="certificate-hero-split">
            {/* Left: Ticket Voucher & Prize */}
            <div className="certificate-ticket-box">
              <div className="cert-voucher">
                <span className="cert-voucher-label">
                  <Ticket size={13} /> NOMOR KUPON PEMENANG SAH
                </span>
                <span className="cert-voucher-number">{winner.couponNumber}</span>
                <span className="cert-voucher-holder">
                  Atas Nama: <strong>{winner.holderName || "Pemegang Kupon Terverifikasi"}</strong>
                </span>
              </div>

              <div className="cert-prize-details">
                <span className="cert-prize-tier">
                  <Trophy size={13} /> Tier {winner.prizeTier} ·{" "}
                  {winner.prizeCategory || "Hadiah Undian"}
                </span>
                <h2 className="cert-prize-name">{winner.prizeName}</h2>
                <span className="cert-slot-number">
                  {winner.slotNumber ? `Slot Hadiah #${winner.slotNumber}` : "Slot Utama"}
                </span>
              </div>
            </div>

            {/* Right: Winner Photo */}
            <div className="certificate-photo-box">
              <span className="cert-photo-title">
                <Award size={14} /> Foto Penyerahan
              </span>
              {winner.photoUrl ? (
                <div className="cert-photo-inner">
                  <img
                    alt={`Foto ${winner.holderName || "Pemenang"}`}
                    className="cert-img"
                    src={winner.photoUrl}
                  />
                  <span className="cert-photo-caption">✓ Terverifikasi Penyerahan</span>
                </div>
              ) : (
                <div className="cert-no-photo-seal">
                  <div className="cert-gold-seal">
                    <span>TERVERIFIKASI</span>
                    <strong>SAH</strong>
                  </div>
                  <small>Dokumentasi Resmi Sistem</small>
                </div>
              )}
            </div>
          </div>

          {/* Audit Trail & Participant Details Grid */}
          <div className="certificate-audit-card">
            <div className="cert-audit-heading">
              <ShieldCheck size={15} />
              <span>RINCIAN AUDIT SISTEM &amp; INTEGRITAS HASIL UNDIAN</span>
            </div>
            <div className="cert-audit-grid">
              <div className="cert-audit-item">
                <span className="cert-audit-lbl">Nama Pemegang Kupon</span>
                <strong className="cert-audit-val">{winner.holderName || "—"}</strong>
              </div>
              <div className="cert-audit-item">
                <span className="cert-audit-lbl">Waktu Pengesahan (WIB)</span>
                <strong className="cert-audit-val">
                  {formatFullDate(winner.finalizedAt ?? winner.createdAt)}
                </strong>
              </div>
              <div className="cert-audit-item">
                <span className="cert-audit-lbl">Nomor Telepon / HP</span>
                <strong className="cert-audit-val">{winner.phone || "—"}</strong>
              </div>
              <div className="cert-audit-item">
                <span className="cert-audit-lbl">Putaran Pengundian</span>
                <strong className="cert-audit-val">Putaran Ke-{winner.sequenceNo}</strong>
              </div>
              <div className="cert-audit-item">
                <span className="cert-audit-lbl">Email Peserta</span>
                <strong className="cert-audit-val">{winner.email || "—"}</strong>
              </div>
              <div className="cert-audit-item">
                <span className="cert-audit-lbl">Metode Pengundian</span>
                <strong className="cert-audit-val">
                  {winner.strategy === "HYBRID"
                    ? "Hybrid (Pemerataan Blok)"
                    : "CSPRNG Random Kriptografis"}
                </strong>
              </div>
              <div className="cert-audit-item">
                <span className="cert-audit-lbl">Blok / Wilayah Kupon</span>
                <strong className="cert-audit-val">{winner.blockKey || "—"}</strong>
              </div>
              <div className="cert-audit-item">
                <span className="cert-audit-lbl">Pool Kupon Bersaing</span>
                <strong className="cert-audit-val">
                  {winner.poolSize
                    ? `${winner.poolSize.toLocaleString("id-ID")} kupon aktif`
                    : "Tercatat di log audit"}
                </strong>
              </div>
              <div className="cert-audit-item">
                <span className="cert-audit-lbl">Status Pengesahan</span>
                <strong className="cert-audit-val text-emerald">
                  CONFIRMED (Sah &amp; Mengikat)
                </strong>
              </div>
              <div className="cert-audit-item">
                <span className="cert-audit-lbl">Operator Pelaksana</span>
                <strong className="cert-audit-val">
                  {winner.operatorName || "Sistem Konsol Operator"}
                </strong>
              </div>
            </div>
          </div>

          {/* Security Hash Bar + QR Verifikasi */}
          <div className="certificate-hash-bar">
            <div className="certificate-hash-copy">
              <span>KODE KEAMANAN &amp; VERIFIKASI ONLINE:</span>
              <code>
                WINNER-VERIFY-{winner.id.toUpperCase()} · DRAW-HASH-{winner.sequenceNo}-{winner.couponNumber}
              </code>
              <small>Pindai QR untuk cek keaslian di {verifyUrl}</small>
            </div>
            <img
              alt="QR Verifikasi Sertifikat"
              className="certificate-qr-img"
              src={qrDataUrl}
            />
          </div>

          {/* Signatures & Seal */}
          <div className="certificate-signatures">
            <div className="cert-sig-block">
              <span className="cert-sig-title">Penerima Hadiah / Pemenang</span>
              <div className="cert-sig-space" />
              <strong className="cert-sig-name">
                ( {winner.holderName || "Pemenang Sah"} )
              </strong>
            </div>

            <div className="cert-center-stamp">
              <div className="cert-stamp-circle">
                <span>RESMI</span>
                <strong>TERVERIFIKASI</strong>
                <small>DRAW ENGINE</small>
              </div>
            </div>

            <div className="cert-sig-block">
              <span className="cert-sig-title">Operator Pelaksana Undian</span>
              <div className="cert-sig-space" />
              <strong className="cert-sig-name">
                ( {winner.operatorName || "Panitia Undian"} )
              </strong>
            </div>
          </div>

          {/* Footer Notice */}
          <footer className="certificate-footer">
            <p>
              Dokumen ini diterbitkan secara otomatis dan sah melalui Sistem Undian Berhadiah Undiin.
              Hasil bersifat final dan catatan audit digital tersimpan secara permanen.
            </p>
          </footer>
        </div>
      </div>
    </div>
  );
}

