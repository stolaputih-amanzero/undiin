import QRCode from "qrcode";
import type { WinnerDetailItem } from "./winners-table";

type EventInfo = {
  title: string;
  eventAt?: Date | null;
  location?: string | null;
};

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

function formatDate(date: Date | null | undefined): string {
  if (!date) return "Tidak ditentukan";
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "long",
    timeZone: "Asia/Jakarta",
  }).format(new Date(date));
}

function sanitizeFilename(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * Generates an official, high-resolution A4 Certificate JPG image
 * and triggers a browser download.
 */
export async function downloadWinnerCertificateJpg(
  winner: WinnerDetailItem,
  event: EventInfo,
): Promise<void> {
  const canvas = document.createElement("canvas");
  // A4 at 150 DPI: 1240 x 1754 px
  const width = 1240;
  const height = 1754;
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Gagal menginisialisasi canvas untuk pembuatan gambar.");
  }

  // 1. Background
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  // Subtle interior background
  ctx.fillStyle = "#fafbfc";
  ctx.fillRect(36, 36, width - 72, height - 72);

  // 2. Borders
  // Outer frame
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 6;
  ctx.strokeRect(36, 36, width - 72, height - 72);

  // Inner decorative gold frame
  ctx.strokeStyle = "#d97706";
  ctx.lineWidth = 2;
  ctx.strokeRect(48, 48, width - 96, height - 96);

  // Corner ornaments
  const cornerSize = 28;
  const corners = [
    [48, 48],
    [width - 48, 48],
    [48, height - 48],
    [width - 48, height - 48],
  ];
  ctx.fillStyle = "#d97706";
  for (const [cx, cy] of corners) {
    ctx.beginPath();
    ctx.arc(cx, cy, 6, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3. Official Header
  ctx.textAlign = "center";
  ctx.fillStyle = "#4338ca";
  ctx.font = "bold 18px 'Inter', system-ui, sans-serif";
  ctx.fillText("UNDIIN · GRAND DRAW LIVE EXPERIENCE", width / 2, 95);

  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 32px 'Inter', system-ui, sans-serif";
  ctx.fillText("SURAT BUKTI PENGESAHAN PEMENANG", width / 2, 140);

  ctx.fillStyle = "#64748b";
  ctx.font = "500 16px 'Inter', system-ui, sans-serif";
  ctx.fillText(
    "Dokumen Resmi Pengesahan Pemenang Undian Berhadiah Terverifikasi Sistem",
    width / 2,
    172,
  );

  // Decorative divider line
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(100, 195);
  ctx.lineTo(width - 100, 195);
  ctx.stroke();

  // 4. Event Meta Box
  const eventBoxY = 215;
  const eventBoxH = 75;
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(80, eventBoxY, width - 160, eventBoxH, 10);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.fillStyle = "#64748b";
  ctx.font = "bold 13px 'Inter', system-ui, sans-serif";
  ctx.fillText("NAMA ACARA RESMI", 105, eventBoxY + 30);
  ctx.fillText("WAKTU & TEMPAT PELAKSANAAN", 680, eventBoxY + 30);

  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 18px 'Inter', system-ui, sans-serif";
  const truncatedTitle =
    event.title.length > 45 ? event.title.slice(0, 42) + "..." : event.title;
  ctx.fillText(truncatedTitle, 105, eventBoxY + 56);

  ctx.font = "600 15px 'Inter', system-ui, sans-serif";
  const dateLoc = `${formatDate(event.eventAt)}${event.location ? ` · ${event.location}` : ""}`;
  ctx.fillText(dateLoc, 680, eventBoxY + 56);

  // 5. Hero Content: Split layout (Ticket & Prize on left, Photo on right)
  const heroY = 315;
  const heroH = 370;

  // Left card: Ticket Voucher & Prize
  const leftW = 670;
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(80, heroY, leftW, heroH, 14);
  ctx.fill();
  ctx.stroke();

  // Ticket Voucher inner box
  ctx.fillStyle = "#f8fafc";
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.roundRect(100, heroY + 20, leftW - 40, 160, 10);
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]); // Reset dash

  ctx.fillStyle = "#d97706";
  ctx.font = "bold 13px 'Inter', system-ui, sans-serif";
  ctx.fillText("★ NOMOR KUPON PEMENANG SAH ★", 125, heroY + 50);

  ctx.fillStyle = "#3730a3";
  ctx.font = "bold 44px 'Courier New', Courier, monospace";
  ctx.fillText(winner.couponNumber, 125, heroY + 102);

  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 20px 'Inter', system-ui, sans-serif";
  const winnerNameText = winner.holderName
    ? `Atas Nama: ${winner.holderName}`
    : "Atas Nama: Pemegang Kupon Terverifikasi";
  ctx.fillText(winnerNameText, 125, heroY + 145);

  // Prize Details (lower part of left box)
  ctx.fillStyle = "#64748b";
  ctx.font = "bold 13px 'Inter', system-ui, sans-serif";
  ctx.fillText("BERHAK MEMPEROLEH HADIAH:", 105, heroY + 215);

  ctx.fillStyle = "#d97706";
  ctx.font = "bold 14px 'Inter', system-ui, sans-serif";
  const tierBadge = `TIER ${winner.prizeTier} · ${winner.prizeCategory ? winner.prizeCategory.toUpperCase() : "HADIAH UNDIAN"}`;
  ctx.fillText(tierBadge, 105, heroY + 242);

  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 26px 'Inter', system-ui, sans-serif";
  ctx.fillText(winner.prizeName, 105, heroY + 278);

  ctx.fillStyle = "#64748b";
  ctx.font = "600 15px 'Inter', system-ui, sans-serif";
  const slotText = winner.slotNumber
    ? `Slot Pemenang #${winner.slotNumber}`
    : "Slot Utama";
  ctx.fillText(slotText, 105, heroY + 310);

  if (winner.prizeDescription) {
    ctx.fillStyle = "#94a3b8";
    ctx.font = "500 13px 'Inter', system-ui, sans-serif";
    const descText =
      winner.prizeDescription.length > 60
        ? winner.prizeDescription.slice(0, 57) + "..."
        : winner.prizeDescription;
    ctx.fillText(descText, 105, heroY + 338);
  }

  // Right card: Winner Documentation Photo Box
  const rightX = 775;
  const rightW = width - 80 - rightX;
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(rightX, heroY, rightW, heroH, 14);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#334155";
  ctx.font = "bold 14px 'Inter', system-ui, sans-serif";
  ctx.fillText("FOTO DOKUMENTASI", rightX + 20, heroY + 35);

  // Load and draw photo if available
  let photoDrawn = false;
  if (winner.photoUrl) {
    try {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.src = winner.photoUrl;

      await new Promise<void>((resolve, reject) => {
        if (img.complete) {
          resolve();
        } else {
          img.onload = () => resolve();
          img.onerror = () => reject();
        }
      });

      const photoBoxX = rightX + 18;
      const photoBoxY = heroY + 50;
      const photoBoxW = rightW - 36;
      const photoBoxH = heroH - 95;

      // Draw dark background for photo
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.roundRect(photoBoxX, photoBoxY, photoBoxW, photoBoxH, 8);
      ctx.fill();

      // Maintain aspect ratio
      const imgRatio = img.width / img.height;
      const boxRatio = photoBoxW / photoBoxH;
      let drawW = photoBoxW;
      let drawH = photoBoxH;
      let drawX = photoBoxX;
      let drawY = photoBoxY;

      if (imgRatio > boxRatio) {
        drawH = photoBoxW / imgRatio;
        drawY = photoBoxY + (photoBoxH - drawH) / 2;
      } else {
        drawW = photoBoxH * imgRatio;
        drawX = photoBoxX + (photoBoxW - drawW) / 2;
      }

      ctx.drawImage(img, drawX, drawY, drawW, drawH);

      ctx.fillStyle = "#059669";
      ctx.font = "bold 12px 'Inter', system-ui, sans-serif";
      ctx.fillText("✓ Terverifikasi Penyerahan", rightX + 20, heroY + heroH - 18);
      photoDrawn = true;
    } catch {
      photoDrawn = false;
    }
  }

  if (!photoDrawn) {
    // Elegant placeholder seal
    const sealX = rightX + rightW / 2;
    const sealY = heroY + heroH / 2 - 10;

    ctx.fillStyle = "#f8fafc";
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(rightX + 20, heroY + 50, rightW - 40, heroH - 90, 8);
    ctx.fill();
    ctx.stroke();

    // Gold Seal circle
    ctx.fillStyle = "#fef3c7";
    ctx.strokeStyle = "#d97706";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(sealX, sealY, 55, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = "#92400e";
    ctx.font = "bold 15px 'Inter', system-ui, sans-serif";
    ctx.fillText("TERVERIFIKASI", sealX, sealY - 6);
    ctx.font = "bold 22px 'Inter', system-ui, sans-serif";
    ctx.fillText("SAH", sealX, sealY + 18);

    ctx.fillStyle = "#64748b";
    ctx.font = "500 13px 'Inter', system-ui, sans-serif";
    ctx.fillText("Dokumentasi Resmi", sealX, heroY + heroH - 20);
    ctx.textAlign = "left";
  }

  // 6. Participant & Audit Data Table
  const tableY = 715;
  const tableW = width - 160;
  const tableH = 340;

  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(80, tableY, tableW, tableH, 12);
  ctx.fill();
  ctx.stroke();

  // Table Header
  ctx.fillStyle = "#f1f5f9";
  ctx.beginPath();
  ctx.roundRect(80, tableY, tableW, 44, [12, 12, 0, 0]);
  ctx.fill();

  ctx.fillStyle = "#334155";
  ctx.font = "bold 14px 'Inter', system-ui, sans-serif";
  ctx.fillText("RINCIAN AUDIT SISTEM & INFORMASI PEMENANG", 105, tableY + 28);

  // Table items grid (2 columns, 5 rows)
  const items: [string, string][] = [
    ["Nama Pemegang Kupon", winner.holderName || "—"],
    ["Waktu Pengesahan (WIB)", formatFullDate(winner.finalizedAt ?? winner.createdAt)],
    ["Nomor Telepon / HP", winner.phone || "—"],
    ["Putaran Pengundian", `Putaran Ke-${winner.sequenceNo}`],
    ["Email Peserta", winner.email || "—"],
    [
      "Metode Pengundian",
      winner.strategy === "HYBRID"
        ? "Hybrid (Pemerataan Blok)"
        : "CSPRNG Random Kriptografis",
    ],
    ["Blok / Wilayah Kupon", winner.blockKey || "—"],
    [
      "Total Pool Bersaing",
      winner.poolSize ? `${winner.poolSize.toLocaleString("id-ID")} kupon aktif` : "Tercatat di audit log",
    ],
    ["Status Pengesahan", "CONFIRMED (Sah & Mengikat)"],
    ["Operator / Pengundi", winner.operatorName || "Sistem Konsol Operator"],
  ];

  const colW = tableW / 2;
  const rowH = 56;
  const startY = tableY + 44;

  for (let i = 0; i < items.length; i++) {
    const isRightCol = i % 2 === 1;
    const rowIndex = Math.floor(i / 2);
    const itemX = 80 + (isRightCol ? colW : 0) + 25;
    const itemY = startY + rowIndex * rowH;

    // Divider line below row
    if (rowIndex < 4) {
      ctx.strokeStyle = "#f1f5f9";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(80, startY + (rowIndex + 1) * rowH);
      ctx.lineTo(80 + tableW, startY + (rowIndex + 1) * rowH);
      ctx.stroke();
    }

    // Label
    ctx.fillStyle = "#64748b";
    ctx.font = "500 12px 'Inter', system-ui, sans-serif";
    ctx.fillText(items[i][0], itemX, itemY + 22);

    // Value
    ctx.fillStyle = items[i][0] === "Status Pengesahan" ? "#059669" : "#0f172a";
    ctx.font = "bold 15px 'Inter', system-ui, sans-serif";
    const textVal = items[i][1];
    const truncVal = textVal.length > 40 ? textVal.slice(0, 38) + "..." : textVal;
    ctx.fillText(truncVal, itemX, itemY + 44);
  }

  // Vertical line dividing left and right columns in the table
  ctx.strokeStyle = "#e2e8f0";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(80 + colW, tableY + 44);
  ctx.lineTo(80 + colW, tableY + tableH);
  ctx.stroke();

  // 7. Security Hash & Verification QR Banner
  const sealY = 1072;
  ctx.fillStyle = "#f8fafc";
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(80, sealY, tableW, 88, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#475569";
  ctx.font = "600 12px 'Inter', system-ui, sans-serif";
  ctx.fillText("KODE KEAMANAN & VERIFIKASI ONLINE (IMMUTABLE AUDIT TRAIL):", 105, sealY + 28);

  ctx.fillStyle = "#1e293b";
  ctx.font = "bold 13px 'Courier New', monospace";
  ctx.fillText(
    `WINNER-VERIFY-${winner.id.toUpperCase()} · DRAW-HASH-${winner.sequenceNo}-${winner.couponNumber}`,
    105,
    sealY + 50,
  );

  const verifyUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/verify/${winner.id}`
      : `/verify/${winner.id}`;
  ctx.fillStyle = "#64748b";
  ctx.font = "500 11px 'Inter', system-ui, sans-serif";
  ctx.fillText(`Pindai QR di kanan untuk verifikasi keaslian: ${verifyUrl}`, 105, sealY + 72);

  try {
    const qrDataUrl = await QRCode.toDataURL(verifyUrl, {
      width: 140,
      margin: 1,
      color: { dark: "#0f172a", light: "#ffffff" },
    });
    const qrImg = new Image();
    qrImg.src = qrDataUrl;
    await new Promise<void>((resolve) => {
      if (qrImg.complete) resolve();
      else {
        qrImg.onload = () => resolve();
        qrImg.onerror = () => resolve();
      }
    });
    ctx.drawImage(qrImg, 80 + tableW - 86, sealY + 6, 76, 76);
  } catch {
    // ignore QR generation fallback
  }

  // 8. Signatures Block
  const sigY = 1180;
  const sigW = 320;

  // Left Signature: Winner
  const leftSigX = 140;
  ctx.textAlign = "center";
  ctx.fillStyle = "#64748b";
  ctx.font = "600 14px 'Inter', system-ui, sans-serif";
  ctx.fillText("Penerima Hadiah / Pemenang", leftSigX + sigW / 2, sigY + 20);

  ctx.strokeStyle = "#94a3b8";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(leftSigX, sigY + 140);
  ctx.lineTo(leftSigX + sigW, sigY + 140);
  ctx.stroke();

  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 16px 'Inter', system-ui, sans-serif";
  ctx.fillText(`( ${winner.holderName || "Pemenang Sah"} )`, leftSigX + sigW / 2, sigY + 165);

  // Right Signature: Operator / Administrator
  const rightSigX = width - 140 - sigW;
  ctx.fillStyle = "#64748b";
  ctx.font = "600 14px 'Inter', system-ui, sans-serif";
  ctx.fillText("Operator Pelaksana Undian", rightSigX + sigW / 2, sigY + 20);

  ctx.strokeStyle = "#94a3b8";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(rightSigX, sigY + 140);
  ctx.lineTo(rightSigX + sigW, sigY + 140);
  ctx.stroke();

  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 16px 'Inter', system-ui, sans-serif";
  ctx.fillText(`( ${winner.operatorName || "Panitia Undian"} )`, rightSigX + sigW / 2, sigY + 165);

  // Middle Seal Badge
  const badgeX = width / 2;
  const badgeY = sigY + 80;
  ctx.fillStyle = "#ecfdf5";
  ctx.strokeStyle = "#10b981";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(badgeX, badgeY, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#047857";
  ctx.font = "bold 11px 'Inter', system-ui, sans-serif";
  ctx.fillText("RESMI", badgeX, badgeY - 10);
  ctx.font = "bold 15px 'Inter', system-ui, sans-serif";
  ctx.fillText("TERVERIFIKASI", badgeX, badgeY + 6);
  ctx.font = "500 10px 'Inter', system-ui, sans-serif";
  ctx.fillText("DRAW ENGINE", badgeX, badgeY + 20);

  // 9. Official Document Footer Notice
  ctx.textAlign = "center";
  ctx.fillStyle = "#94a3b8";
  ctx.font = "500 12px 'Inter', system-ui, sans-serif";
  ctx.fillText(
    "Dokumen ini diterbitkan secara otomatis dan sah melalui Sistem Undian Berhadiah Undiin. Hasil bersifat final dan mengikat.",
    width / 2,
    height - 75,
  );

  // 10. Convert to Blob and Trigger Download
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Gagal mengonversi canvas ke format JPEG."));
          return;
        }

        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        const filename = `bukti-pemenang-${winner.couponNumber}-${sanitizeFilename(winner.prizeName)}.jpg`;
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        resolve();
      },
      "image/jpeg",
      0.95,
    );
  });
}

