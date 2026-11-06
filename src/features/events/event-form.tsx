"use client";

import { useActionState, useState } from "react";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  FileText,
  Loader2,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { EventFormState } from "./form-schema";

type Props = {
  action: (
    state: EventFormState,
    formData: FormData,
  ) => Promise<EventFormState>;
  submitLabel: string;
  initialValues?: {
    eventId: string;
    title: string;
    location?: string | null;
    description: string;
    eventAt: string;
    allowRepeatWinner: boolean;
  };
};

const initialState: EventFormState = {};

export function EventForm({ action, submitLabel, initialValues }: Props) {
  const [state, formAction, pending] = useActionState(action, initialState);
  const [allowRepeatWinner, setAllowRepeatWinner] = useState(
    initialValues?.allowRepeatWinner ?? false,
  );

  return (
    <form action={formAction} className="event-form elevated-settings-form">
      {initialValues && (
        <input name="eventId" type="hidden" value={initialValues.eventId} />
      )}

      {/* Field 1: Nama Acara */}
      <div className="settings-field-group">
        <label className="settings-field-label" htmlFor="event-title-input">
          <Sparkles className="settings-field-icon icon-indigo" size={16} />
          <span>Nama Acara *</span>
        </label>
        <input
          autoComplete="off"
          className="settings-text-input"
          defaultValue={initialValues?.title}
          id="event-title-input"
          maxLength={200}
          name="title"
          placeholder="mis. Grand Draw Pesta Rakyat 2026, HUT GPIB Yahya ke-50"
          required
        />
        {state.fieldErrors?.title?.[0] ? (
          <small className="field-error">{state.fieldErrors.title[0]}</small>
        ) : (
          <small className="settings-field-hint">
            Nama resmi acara yang akan tampil di dashboard, konsol operator, dan Big Screen.
          </small>
        )}
      </div>

      {/* Field 2: Tanggal & Waktu Acara */}
      <div className="settings-field-group">
        <label className="settings-field-label" htmlFor="event-at-input">
          <Calendar className="settings-field-icon icon-emerald" size={16} />
          <span>Jadwal & Waktu Pelaksanaan Acara</span>
          <span className="settings-timezone-pill">Asia/Jakarta (WIB)</span>
        </label>
        <input
          className="settings-text-input settings-datetime-input"
          defaultValue={initialValues?.eventAt}
          id="event-at-input"
          name="eventAt"
          type="datetime-local"
        />
        {state.fieldErrors?.eventAt?.[0] ? (
          <small className="field-error">{state.fieldErrors.eventAt[0]}</small>
        ) : (
          <small className="settings-field-hint">
            Waktu pelaksanaan undian dalam zona WIB untuk sinkronisasi jadwal dan audit log.
          </small>
        )}
      </div>

      {/* Field 3: Tempat / Lokasi Acara */}
      <div className="settings-field-group">
        <label className="settings-field-label" htmlFor="event-location-input">
          <MapPin className="settings-field-icon icon-rose" size={16} />
          <span>Tempat / Lokasi Pelaksanaan</span>
        </label>
        <input
          autoComplete="off"
          className="settings-text-input"
          defaultValue={initialValues?.location ?? ""}
          id="event-location-input"
          maxLength={255}
          name="location"
          placeholder="mis. Gedung Pertemuan Serbaguna GPIB Yahya, Jl. Tanjung Duren Raya No. 1, Jakarta Barat"
        />
        {state.fieldErrors?.location?.[0] ? (
          <small className="field-error">{state.fieldErrors.location[0]}</small>
        ) : (
          <small className="settings-field-hint">
            Lokasi fisik, gedung, atau alamat tempat kegiatan pengundian diselenggarakan.
          </small>
        )}
      </div>

      {/* Field 4: Deskripsi Acara */}
      <div className="settings-field-group">
        <label className="settings-field-label" htmlFor="event-desc-input">
          <FileText className="settings-field-icon icon-blue" size={16} />
          <span>Deskripsi & Catatan Acara (Opsional)</span>
        </label>
        <textarea
          className="settings-textarea"
          defaultValue={initialValues?.description}
          id="event-desc-input"
          maxLength={2000}
          name="description"
          placeholder="Tuliskan keterangan detail mengenai acara, lokasi panggung, panitia pelaksana, atau catatan teknis lainnya..."
          rows={3}
        />
        {state.fieldErrors?.description?.[0] ? (
          <small className="field-error">{state.fieldErrors.description[0]}</small>
        ) : (
          <small className="settings-field-hint">
            Maksimal 2.000 karakter. Informasi ini disimpan sebagai dokumentasi internal acara.
          </small>
        )}
      </div>

      {/* Field 4: Kebijakan Pemenang Berulang */}
      <div className="settings-field-group">
        <span className="settings-field-label">
          <ShieldCheck className="settings-field-icon icon-amber" size={16} />
          <span>Kebijakan Distribusi Pemenang</span>
        </span>

        <div className="settings-feature-card">
          <div className="settings-feature-card-left">
            <div
              className={`settings-feature-icon-badge ${
                allowRepeatWinner ? "icon-badge-amber" : "icon-badge-emerald"
              }`}
            >
              {allowRepeatWinner ? (
                <RefreshCw size={20} />
              ) : (
                <ShieldCheck size={20} />
              )}
            </div>
            <div className="settings-feature-content">
              <div className="settings-feature-title-wrap">
                <strong>Kebijakan Menang Berulang</strong>
                <span
                  className={`status-pill ${
                    allowRepeatWinner ? "status-inactive" : "status-active"
                  }`}
                >
                  <span />
                  {allowRepeatWinner
                    ? "Diizinkan Menang Berulang"
                    : "1 Peserta Maks. 1 Hadiah (Adil)"}
                </span>
              </div>
              <p className="settings-feature-description">
                {allowRepeatWinner
                  ? "Peserta yang sama dapat memenangkan lebih dari satu hadiah jika kupon lain miliknya terpilih."
                  : "Peserta yang sudah memenangkan satu hadiah otomatis didiskualifikasi dari putaran undian berikutnya agar hadiah terbagi merata ke banyak peserta (Direkomendasikan)."}
              </p>
            </div>
          </div>

          <label
            aria-label="Izinkan peserta menang berulang"
            className="settings-switch-label"
          >
            <input
              checked={allowRepeatWinner}
              className="settings-switch-input"
              onChange={(e) => setAllowRepeatWinner(e.target.checked)}
              type="checkbox"
            />
            <span className="settings-switch-slider" />
          </label>
          <input
            name="allowRepeatWinner"
            type="hidden"
            value={allowRepeatWinner ? "true" : "false"}
          />
        </div>
      </div>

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
            submitLabel
          )}
        </button>
      </div>
    </form>
  );
}
