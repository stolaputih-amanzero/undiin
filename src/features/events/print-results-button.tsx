"use client";

import { Printer } from "lucide-react";

export function PrintResultsButton() {
  return (
    <button
      className="button button-primary"
      onClick={() => window.print()}
      type="button"
    >
      <Printer size={16} /> Cetak / Simpan PDF
    </button>
  );
}
