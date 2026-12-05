"use client";

import { useActionState, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Dices,
  Loader2,
  Scale,
  ShieldAlert,
} from "lucide-react";
import { saveDrawStrategy } from "./actions";
import type { EventFormState } from "./form-schema";

const initialState: EventFormState = {};

export function DrawStrategyForm({
  eventId,
  drawStrategy,
  hybridCategories = ["HIBURAN"],
  canEdit,
}: {
  eventId: string;
  drawStrategy: "RANDOM" | "HYBRID";
  hybridCategories?: string[];
  canEdit: boolean;
}) {
  const [strategy, setStrategy] = useState(drawStrategy);
  const [categoriesInput, setCategoriesInput] = useState(
    hybridCategories.join(", "),
  );
  const [state, formAction, pending] = useActionState(
    saveDrawStrategy,
    initialState,
  );

  return (
    <form action={formAction} className="event-form elevated-settings-form">
      <input name="eventId" type="hidden" value={eventId} />
      <input name="drawStrategy" type="hidden" value={strategy} />

      <div className="settings-field-group">
        <span className="settings-field-label">
          <Dices className="settings-field-icon icon-indigo" size={16} />
          <span>Pilih Algoritma Undian</span>
        </span>

        <div className="settings-strategy-cards-grid" role="radiogroup">
          {/* Card 1: RANDOM */}
          <button
            aria-checked={strategy === "RANDOM"}
            className={`settings-strategy-card ${
              strategy === "RANDOM" ? "active" : ""
            }`}
            disabled={!canEdit}
            onClick={() => setStrategy("RANDOM")}
            role="radio"
            type="button"
          >
            <div className="strategy-card-header">
              <span className="strategy-card-icon">🎲</span>
              <div className="strategy-card-title-wrap">
                <strong>Random (Acak Terbuka)</strong>
                <span className="strategy-card-badge">Standar</span>
              </div>
            </div>
            <p className="strategy-card-desc">
              Seluruh kupon peserta yang eligible dikumpulkan dalam satu pool undian utuh. Setiap kupon memiliki probabilitas menang yang sama persis di setiap giliran.
            </p>
            <div className="strategy-card-footer">
              <span className="strategy-radio-dot" />
              <small>{strategy === "RANDOM" ? "Strategi Terpilih" : "Klik untuk memilih"}</small>
            </div>
          </button>

          {/* Card 2: HYBRID */}
          <button
            aria-checked={strategy === "HYBRID"}
            className={`settings-strategy-card ${
              strategy === "HYBRID" ? "active" : ""
            }`}
            disabled={!canEdit}
            onClick={() => setStrategy("HYBRID")}
            role="radio"
            type="button"
          >
            <div className="strategy-card-header">
              <span className="strategy-card-icon">⚖️</span>
              <div className="strategy-card-title-wrap">
                <strong>Hybrid (Pemerataan Blok Adil)</strong>
                <span className="strategy-card-badge badge-hybrid">Rekomendasi Hiburan</span>
              </div>
            </div>
            <p className="strategy-card-desc">
              Khusus kategori <strong>Hiburan</strong>, algoritma memprioritaskan blok/buku kupon yang paling sedikit menang, mencegah dominasi hadiah di satu kelompok kupon.
            </p>
            <div className="strategy-card-footer">
              <span className="strategy-radio-dot" />
              <small>{strategy === "HYBRID" ? "Strategi Terpilih" : "Klik untuk memilih"}</small>
            </div>
          </button>
        </div>
      </div>

      {strategy === "HYBRID" && (
        <div className="block-policy-card modern-policy-card">
          <div className="policy-card-header">
            <Scale className="policy-card-icon" size={18} />
            <div>
              <p className="eyebrow">KEBIJAKAN PEMERATAAN BLOK</p>
              <h3>Pemerataan Cerdas Khusus Hadiah Kategori Hiburan</h3>
            </div>
          </div>
          <p className="policy-card-intro">
            Saat hadiah pada kategori yang dipilih diundi, sistem mencari blok
            eligible dengan jumlah pemenang paling sedikit. Jika terdapat
            beberapa blok dengan skor terendah yang sama, blok dipilih secara
            acak, kemudian kupon pemenang diambil dari blok tersebut.
          </p>
          <label className="form-field" style={{ marginBottom: "14px" }}>
            <span>
              Kategori hadiah yang memakai pemerataan blok (pisahkan dengan koma)
            </span>
            <input
              disabled={!canEdit}
              maxLength={300}
              name="hybridCategories"
              onChange={(e) => setCategoriesInput(e.target.value)}
              placeholder="Contoh: Hiburan, Doorprize"
              type="text"
              value={categoriesInput}
            />
          </label>
          <div className="policy-metrics-grid">
            <div className="policy-metric-pill">
              <span className="policy-metric-label">Sumber Blok Kupon</span>
              <strong className="policy-metric-val">Kolom blok pada data kupon</strong>
            </div>
            <div className="policy-metric-pill">
              <span className="policy-metric-label">Cakupan Hitung Pemenang</span>
              <strong className="policy-metric-val">Seluruh Hadiah Hiburan</strong>
            </div>
            <div className="policy-metric-pill">
              <span className="policy-metric-label">Blok Habis / Tanpa Kupon</span>
              <strong className="policy-metric-val">Otomatis Dikecualikan</strong>
            </div>
            <div className="policy-metric-pill">
              <span className="policy-metric-label">Hadiah Utama & Grand Prize</span>
              <strong className="policy-metric-val">Murni Acak Bebas</strong>
            </div>
          </div>
        </div>
      )}

      {!canEdit && (
        <div className="settings-locked-warning">
          <ShieldAlert size={16} />
          <span>Strategi dan kebijakan blok terkunci setelah acara dikunci / dimulai.</span>
        </div>
      )}

      {state.error && (
        <div className="settings-alert-error" role="alert">
          <AlertCircle size={18} />
          <span>{state.error}</span>
        </div>
      )}

      {state.success && (
        <div className="settings-alert-success" role="status">
          <CheckCircle2 size={18} />
          <span>{state.success}</span>
        </div>
      )}

      {canEdit && (
        <div className="form-actions settings-form-actions">
          <button
            className="button button-primary settings-submit-btn"
            disabled={pending}
            type="submit"
          >
            {pending ? (
              <>
                <Loader2 className="spin" size={15} /> Menyimpan...
              </>
            ) : (
              "Simpan Strategi Undian"
            )}
          </button>
        </div>
      )}
    </form>
  );
}
