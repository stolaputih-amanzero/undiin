"use client";

import { useActionState, useState } from "react";
import { saveDrawStrategy } from "./actions";
import type { EventFormState } from "./form-schema";

const initialState: EventFormState = {};

export function DrawStrategyForm({
  eventId,
  drawStrategy,
  canEdit,
}: {
  eventId: string;
  drawStrategy: "RANDOM" | "HYBRID";
  canEdit: boolean;
}) {
  const [strategy, setStrategy] = useState(drawStrategy);
  const [state, formAction, pending] = useActionState(
    saveDrawStrategy,
    initialState,
  );

  return (
    <form action={formAction} className="event-form">
      <input name="eventId" type="hidden" value={eventId} />
      <label className="form-field">
        <span>Strategi undian</span>
        <select
          disabled={!canEdit}
          name="drawStrategy"
          onChange={(event) =>
            setStrategy(event.target.value as "RANDOM" | "HYBRID")
          }
          value={strategy}
        >
          <option value="RANDOM">Random</option>
          <option value="HYBRID">Hybrid · Pemerataan blok</option>
        </select>
        <small>
          Random menggunakan satu pool kupon eligible. Untuk hadiah Hiburan,
          Hybrid menyiapkan kebijakan pemerataan blok yang disimpan bersama
          konfigurasi acara.
        </small>
      </label>

      {strategy === "HYBRID" && (
        <div className="block-policy-card">
          <p className="eyebrow">KEBIJAKAN PEMERATAAN BLOK</p>
          <h3>Hybrid hanya untuk hadiah Hiburan</h3>
          <p>
            Saat strategi Hybrid digunakan untuk hadiah kategori Hiburan, blok
            eligible dengan jumlah pemenang paling sedikit dipilih. Jika
            jumlahnya sama, blok dipilih secara acak, lalu kupon dipilih secara
            acak dari blok tersebut.
          </p>
          <dl>
            <div>
              <dt>Sumber blok</dt>
              <dd>Kupon.block_key</dd>
            </div>
            <div>
              <dt>Cakupan hitung pemenang</dt>
              <dd>Seluruh hadiah kategori Hiburan</dd>
            </div>
            <div>
              <dt>Blok tanpa kupon eligible</dt>
              <dd>Dikecualikan</dd>
            </div>
          </dl>
          <small>
            Kategori dicocokkan tanpa membedakan huruf besar/kecil. Hadiah di
            kategori lain mengikuti pemilihan random.
          </small>
        </div>
      )}

      {!canEdit && (
        <p className="event-locked-note">
          Strategi dan kebijakan blok terkunci setelah acara dikunci.
        </p>
      )}
      {state.error && (
        <p className="form-error" role="alert">
          {state.error}
        </p>
      )}
      {state.success && (
        <p className="form-success" role="status">
          {state.success}
        </p>
      )}
      {canEdit && (
        <div className="form-actions">
          <button
            className="button button-primary"
            disabled={pending}
            type="submit"
          >
            {pending ? "Menyimpan..." : "Simpan strategi"}
          </button>
        </div>
      )}
    </form>
  );
}
