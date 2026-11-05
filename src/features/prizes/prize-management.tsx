"use client";

import { useActionState } from "react";
import { deletePrize, savePrize } from "./actions";
import type { PrizeFormState } from "./actions";

type PrizeValues = {
  id: string;
  name: string;
  category: string | null;
  tier: number;
  quantity: number;
  drawOrder: number;
  status: "ACTIVE" | "INACTIVE" | "COMPLETED";
  slotCount: number;
};

const initialState: PrizeFormState = {};

export function PrizeEditor({
  eventId,
  prize,
}: {
  eventId: string;
  prize?: PrizeValues;
}) {
  const [state, formAction, pending] = useActionState(savePrize, initialState);

  return (
    <form action={formAction} className="prize-editor">
      <input name="eventId" type="hidden" value={eventId} />
      {prize && <input name="prizeId" type="hidden" value={prize.id} />}
      <label className="form-field prize-name-field">
        <span>Nama hadiah *</span>
        <input
          defaultValue={prize?.name}
          maxLength={200}
          name="name"
          required
        />
      </label>
      <label className="form-field">
        <span>Kategori</span>
        <input
          defaultValue={prize?.category ?? ""}
          maxLength={120}
          name="category"
          placeholder="Contoh: UTAMA atau HIBURAN"
        />
        <small>Kategori bebas; HIBURAN digunakan oleh strategi Hybrid.</small>
      </label>
      <label className="form-field">
        <span>Tier *</span>
        <input
          defaultValue={prize?.tier ?? 1}
          min={1}
          name="tier"
          required
          type="number"
        />
      </label>
      <label className="form-field">
        <span>Jumlah slot *</span>
        <input
          defaultValue={prize?.quantity ?? 1}
          max={25_000}
          min={1}
          name="quantity"
          required
          type="number"
        />
      </label>
      <label className="form-field">
        <span>Urutan undian *</span>
        <input
          defaultValue={prize?.drawOrder ?? 1}
          min={1}
          name="drawOrder"
          required
          type="number"
        />
      </label>
      <label className="form-field">
        <span>Status</span>
        <select
          defaultValue={prize?.status === "INACTIVE" ? "INACTIVE" : "ACTIVE"}
          name="status"
        >
          <option value="ACTIVE">Aktif</option>
          <option value="INACTIVE">Nonaktif</option>
        </select>
      </label>
      {prize && (
        <p className="prize-slot-summary">
          {prize.slotCount} slot tersimpan · nomor slot 1–
          {prize.slotCount || prize.quantity}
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
      <div className="prize-form-actions">
        <button
          className="button button-primary"
          disabled={pending}
          type="submit"
        >
          {pending ? "Menyimpan..." : prize ? "Simpan hadiah" : "Tambah hadiah"}
        </button>
        {prize && prize.status !== "COMPLETED" && (
          <PrizeDeleteButton eventId={eventId} prizeId={prize.id} />
        )}
      </div>
    </form>
  );
}

function PrizeDeleteButton({
  eventId,
  prizeId,
}: {
  eventId: string;
  prizeId: string;
}) {
  const [state, formAction, pending] = useActionState(
    deletePrize,
    initialState,
  );

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (!window.confirm("Hapus hadiah ini beserta seluruh slotnya?")) {
          event.preventDefault();
        }
      }}
    >
      <input name="eventId" type="hidden" value={eventId} />
      <input name="prizeId" type="hidden" value={prizeId} />
      <button className="button button-danger" disabled={pending} type="submit">
        {pending ? "Menghapus..." : "Hapus"}
      </button>
      {state.error && (
        <p className="form-error" role="alert">
          {state.error}
        </p>
      )}
    </form>
  );
}
