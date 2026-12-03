"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, Download, Loader2, Printer, X } from "lucide-react";
import Link from "next/link";
import { useToast } from "@/components/ui/feedback";
import { downloadWinnerCertificateJpg } from "./certificate-image";
import type { WinnerDetailItem } from "./winners-table";

type Props = {
  winner: WinnerDetailItem;
  event: {
    id: string;
    title: string;
    eventAt?: Date | null;
    location?: string | null;
  };
  autoPrint?: boolean;
};

export function CertificateActions({ winner, event, autoPrint }: Props) {
  const [downloading, setDownloading] = useState(false);
  const toast = useToast();

  useEffect(() => {
    if (autoPrint) {
      const timer = setTimeout(() => {
        window.print();
      }, 500);
      return () => clearTimeout(timer);
    }
  }, [autoPrint]);

  async function handleDownloadJpg() {
    setDownloading(true);
    try {
      await downloadWinnerCertificateJpg(winner, event);
      toast.success("Sertifikat berhasil diunduh dalam format JPG.");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menyimpan gambar.",
      );
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="certificate-top-bar no-print">
      <Link
        className="button button-quiet button-sm"
        href={`/events/${event.id}/results`}
      >
        <ArrowLeft size={15} /> Kembali ke Hasil Acara
      </Link>

      <div className="certificate-action-buttons">
        <button
          className="button button-quiet button-sm"
          disabled={downloading}
          onClick={handleDownloadJpg}
          title="Unduh sertifikat sebagai file gambar JPG berkualitas tinggi"
          type="button"
        >
          {downloading ? (
            <>
              <Loader2 className="spin" size={14} /> Menyimpan JPG...
            </>
          ) : (
            <>
              <Download size={14} /> Simpan Gambar (JPG)
            </>
          )}
        </button>

        <button
          className="button button-primary button-sm"
          onClick={() => window.print()}
          title="Cetak atau Simpan sebagai PDF ukuran 1 Halaman A4"
          type="button"
        >
          <Printer size={15} /> Cetak / Simpan PDF (A4)
        </button>
      </div>
    </div>
  );
}

