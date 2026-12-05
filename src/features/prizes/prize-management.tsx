"use client";

import { useActionState, useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  ArrowUpDown,
  Award,
  Crown,
  Edit2,
  Eye,
  Gift,
  Loader2,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  X,
} from "lucide-react";
import { useConfirm, useToast } from "@/components/ui/feedback";
import {
  deletePrize,
  reorderPrizesByTier,
  saveBatchPrizes,
  savePrize,
} from "./actions";
import type { PrizeFormState } from "./actions";

export type PrizeValues = {
  id: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  category: string | null;
  tier: number;
  quantity: number;
  drawOrder: number;
  status: "ACTIVE" | "INACTIVE" | "COMPLETED";
  slotCount: number;
};

const initialState: PrizeFormState = {};

function TierIcon({ tier, size = 18 }: { tier: number; size?: number }) {
  if (tier === 1) return <Crown size={size} />;
  if (tier === 2) return <Trophy size={size} />;
  if (tier === 3) return <Award size={size} />;
  return <Gift size={size} />;
}

export const TIER_PRESETS = [
  {
    tier: 1,
    title: "Tier 1 — Grand Prize",
    desc: "Puncak Acara (Mobil, Motor, Tiket)",
    badgeClass: "tier-card-gold",
    icon: "👑",
  },
  {
    tier: 2,
    title: "Tier 2 — Hadiah Utama",
    desc: "Kulkas, Smart TV, Laptop, Mesin Cuci",
    badgeClass: "tier-card-purple",
    icon: "🥈",
  },
  {
    tier: 3,
    title: "Tier 3 — Hadiah Madya",
    desc: "Sepeda, Smartphone, Microwave",
    badgeClass: "tier-card-blue",
    icon: "🥉",
  },
  {
    tier: 4,
    title: "Tier 4 — Hadiah Hiburan",
    desc: "Payung, Kipas, Sembako, Voucher",
    badgeClass: "tier-card-green",
    icon: "🎁",
  },
] as const;

export function PrizeEditor({
  eventId,
  prize,
  defaultDrawOrder = 1,
  onClose,
  onSuccess,
  onDeleted,
}: {
  eventId: string;
  prize?: PrizeValues;
  defaultDrawOrder?: number;
  onClose?: () => void;
  onSuccess?: () => void;
  onDeleted?: () => void;
}) {
  const [state, formAction, pending] = useActionState(savePrize, initialState);

  // Auto trigger onSuccess callback if provided
  useEffect(() => {
    if (state.success && onSuccess) {
      const timer = setTimeout(() => {
        onSuccess();
      }, 900);
      return () => clearTimeout(timer);
    }
  }, [state.success, onSuccess]);

  // Tier Selection
  const initialTier = prize?.tier ?? 1;
  const [tier, setTier] = useState<number>(initialTier);
  const [isCustomTier, setIsCustomTier] = useState<boolean>(initialTier > 4);

  // Category selection mode
  const initialCat = prize?.category?.trim().toUpperCase() ?? "";
  const [categoryMode, setCategoryMode] = useState<
    "UTAMA" | "HIBURAN" | "CUSTOM"
  >(
    initialCat === "UTAMA"
      ? "UTAMA"
      : initialCat === "HIBURAN"
        ? "HIBURAN"
        : initialCat
          ? "CUSTOM"
          : initialTier === 4
            ? "HIBURAN"
            : "UTAMA",
  );
  const [customCategory, setCustomCategory] = useState(
    initialCat && initialCat !== "UTAMA" && initialCat !== "HIBURAN"
      ? (prize?.category ?? "")
      : "",
  );

  const finalCategory =
    categoryMode === "CUSTOM" ? customCategory.trim() : categoryMode;

  function handleSelectTier(t: number) {
    setTier(t);
    setIsCustomTier(false);
    // Auto-sync category based on tier:
    if (t === 4 && categoryMode !== "CUSTOM") {
      setCategoryMode("HIBURAN");
    } else if ((t === 1 || t === 2 || t === 3) && categoryMode !== "CUSTOM") {
      setCategoryMode("UTAMA");
    }
  }

  // Image upload state
  const [imageUrl, setImageUrl] = useState(prize?.imageUrl ?? "");
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingImage(true);
    setUploadError("");

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch(`/api/events/${eventId}/prizes/upload`, {
        method: "POST",
        body: formData,
      });

      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error ?? "Gagal mengunggah gambar.");
      }

      setImageUrl(data.url);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Gagal mengunggah gambar.",
      );
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  return (
    <form action={formAction} className="prize-editor">
      <input name="eventId" type="hidden" value={eventId} />
      {prize && <input name="prizeId" type="hidden" value={prize.id} />}
      <input name="tier" type="hidden" value={tier} />
      <input name="category" type="hidden" value={finalCategory} />
      <input name="imageUrl" type="hidden" value={imageUrl} />

      {/* Row 1: Nama Hadiah */}
      <label className="form-field prize-name-field">
        <span>Nama hadiah *</span>
        <input
          defaultValue={prize?.name}
          maxLength={200}
          name="name"
          placeholder="mis. Sepeda Listrik Exotic, Mobil Avanza, Smart TV 43"
          required
        />
      </label>

      {/* Row 2: Tier Selector Buttons */}
      <div className="form-field prize-tier-field">
        <span>Tingkatan / Tier Hadiah *</span>
        <div
          className="prize-tier-radios"
          role="radiogroup"
          aria-label="Tingkatan tier hadiah"
        >
          {TIER_PRESETS.map((preset) => {
            const isSelected = !isCustomTier && tier === preset.tier;
            return (
              <button
                aria-checked={isSelected}
                className={`prize-tier-card ${preset.badgeClass} ${isSelected ? "active" : ""}`}
                key={preset.tier}
                onClick={() => handleSelectTier(preset.tier)}
                role="radio"
                type="button"
              >
                <div className="tier-card-header">
                  <span className="tier-card-icon">{preset.icon}</span>
                  <strong>{preset.title}</strong>
                </div>
                <small>{preset.desc}</small>
              </button>
            );
          })}
          <button
            aria-checked={isCustomTier}
            className={`prize-tier-card tier-card-custom ${isCustomTier ? "active" : ""}`}
            onClick={() => setIsCustomTier(true)}
            role="radio"
            type="button"
          >
            <div className="tier-card-header">
              <span className="tier-card-icon">⚙️</span>
              <strong>Tier Lainnya</strong>
            </div>
            <small>Kustom angka (Tier 5, 6, dst)</small>
          </button>
        </div>
        {isCustomTier && (
          <div className="prize-custom-tier-row">
            <label className="form-field">
              <span>Masukkan Angka Tier Kustom *</span>
              <input
                min={1}
                onChange={(e) => setTier(Number(e.target.value) || 1)}
                required
                type="number"
                value={tier}
              />
            </label>
          </div>
        )}
      </div>

      {/* Row 3: Category Selector (Radio/Segmented) */}
      <div className="form-field prize-category-field">
        <span>Kategori Hadiah *</span>
        <div
          className="prize-category-radios"
          role="radiogroup"
          aria-label="Kategori hadiah"
        >
          <label
            className={`prize-category-chip ${categoryMode === "UTAMA" ? "active" : ""}`}
          >
            <input
              checked={categoryMode === "UTAMA"}
              name="catChoice"
              onChange={() => setCategoryMode("UTAMA")}
              type="radio"
              value="UTAMA"
            />
            <span className="chip-dot" />
            <strong>UTAMA</strong>
            <small>Diundi acak dari seluruh kupon</small>
          </label>
          <label
            className={`prize-category-chip ${categoryMode === "HIBURAN" ? "active" : ""}`}
          >
            <input
              checked={categoryMode === "HIBURAN"}
              name="catChoice"
              onChange={() => setCategoryMode("HIBURAN")}
              type="radio"
              value="HIBURAN"
            />
            <span className="chip-dot" />
            <strong>HIBURAN</strong>
            <small>Pemerataan blok adil (strategi Hybrid)</small>
          </label>
          <label
            className={`prize-category-chip ${categoryMode === "CUSTOM" ? "active" : ""}`}
          >
            <input
              checked={categoryMode === "CUSTOM"}
              name="catChoice"
              onChange={() => setCategoryMode("CUSTOM")}
              type="radio"
              value="CUSTOM"
            />
            <span className="chip-dot" />
            <strong>Kustom...</strong>
            <small>Kategori khusus (Sponsor, dll)</small>
          </label>
        </div>
        {categoryMode === "CUSTOM" && (
          <input
            className="prize-custom-cat-input"
            maxLength={120}
            onChange={(e) => setCustomCategory(e.target.value)}
            placeholder="Ketik nama kategori khusus..."
            required
            value={customCategory}
          />
        )}
      </div>

      {/* Row 4: Image Upload & Preview */}
      <div className="form-field prize-image-field">
        <span>Foto / Gambar Hadiah (Big Screen & Presentasi)</span>
        {imageUrl ? (
          <div className="prize-image-preview-card">
            <img
              alt="Preview Hadiah"
              className="prize-thumb-img"
              src={imageUrl}
            />
            <div className="prize-image-preview-info">
              <span className="prize-image-url-text">{imageUrl}</span>
              <button
                className="button button-quiet button-xs prize-remove-img-btn"
                onClick={() => setImageUrl("")}
                type="button"
              >
                <Trash2 size={13} /> Hapus gambar
              </button>
            </div>
          </div>
        ) : (
          <div className="prize-image-upload-box">
            <input
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="visually-hidden"
              disabled={uploadingImage}
              onChange={handleFileUpload}
              ref={fileInputRef}
              type="file"
            />
            <button
              className="button button-quiet button-sm"
              disabled={uploadingImage}
              onClick={() => fileInputRef.current?.click()}
              type="button"
            >
              {uploadingImage ? (
                <>
                  <Loader2 className="spin" size={14} /> Mengunggah...
                </>
              ) : (
                <>
                  <Upload size={14} /> Upload foto hadiah (JPG/PNG/WebP, maks
                  5MB)
                </>
              )}
            </button>
            <span className="prize-image-or">atau tempel URL gambar:</span>
            <input
              className="prize-image-url-input"
              onChange={(e) => setImageUrl(e.target.value.trim())}
              placeholder="https://... atau /uploads/..."
              type="url"
              value={imageUrl}
            />
          </div>
        )}
        {uploadError && <small className="field-error">{uploadError}</small>}
        <small>
          Gambar akan tampil megah di layar Big Screen saat hadiah diundi.
        </small>
      </div>

      {/* Row 5: Description / Notes */}
      <label className="form-field">
        <span>Keterangan / Catatan Hadiah (Opsional)</span>
        <textarea
          defaultValue={prize?.description ?? ""}
          maxLength={1000}
          name="description"
          placeholder="mis. Warna Hitam Matte, Garansi Resmi 1 Tahun, Khusus Karyawan Divisi X, dsb."
          rows={2}
        />
        <small>
          Catatan detail untuk dibacakan pembawa acara (MC) atau keterangan di
          Big Screen.
        </small>
      </label>

      {/* Row 6: Slot, Urutan, Status */}
      <div className="prize-editor-grid">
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
          <small>Berapa banyak kupon yang berhak menang</small>
        </label>
        <label className="form-field">
          <span>Urutan undian *</span>
          <input
            defaultValue={prize?.drawOrder ?? defaultDrawOrder}
            min={1}
            name="drawOrder"
            required
            type="number"
          />
          <small>Giliran hadiah diundi di konsol operator</small>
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
      </div>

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
          <PrizeDeleteButton
            eventId={eventId}
            onDeleted={onDeleted}
            prizeId={prize.id}
          />
        )}
        {onClose && (
          <button
            className="button button-quiet"
            onClick={onClose}
            type="button"
          >
            Tutup
          </button>
        )}
      </div>
    </form>
  );
}

export function BatchPrizeEditor({
  eventId,
  defaultDrawOrder = 1,
}: {
  eventId: string;
  defaultDrawOrder?: number;
}) {
  const [state, formAction, pending] = useActionState(
    saveBatchPrizes,
    initialState,
  );
  const [category, setCategory] = useState<"HIBURAN" | "UTAMA">("HIBURAN");
  const [tier, setTier] = useState<number>(4);

  return (
    <form action={formAction} className="prize-editor batch-prize-editor">
      <input name="eventId" type="hidden" value={eventId} />
      <input name="category" type="hidden" value={category} />
      <input name="tier" type="hidden" value={tier} />

      <div className="batch-prize-banner">
        <Sparkles size={20} />
        <div>
          <strong>Input Banyak Hadiah Sekaligus (Batch)</strong>
          <p>
            Sangat cocok untuk puluhan hadiah hiburan generic atau door prize.
            Tulis nama hadiah satu per baris dengan format:{" "}
            <code>Nama Hadiah, Jumlah Slot</code>.
          </p>
        </div>
      </div>

      {/* Tier for Batch */}
      <div className="form-field prize-tier-field">
        <span>Tingkatan / Tier Hadiah Batch *</span>
        <div className="prize-tier-radios" role="radiogroup">
          <button
            aria-checked={tier === 4}
            className={`prize-tier-card tier-card-green ${tier === 4 ? "active" : ""}`}
            onClick={() => {
              setTier(4);
              setCategory("HIBURAN");
            }}
            role="radio"
            type="button"
          >
            <div className="tier-card-header">
              <span className="tier-card-icon"><TierIcon tier={4} size={16} /></span>
              <strong>Tier 4 — Hadiah Hiburan (Standar)</strong>
            </div>
            <small>Sembako, Payung, Kipas, Voucher, Tumbler</small>
          </button>
          <button
            aria-checked={tier === 3}
            className={`prize-tier-card tier-card-blue ${tier === 3 ? "active" : ""}`}
            onClick={() => {
              setTier(3);
              setCategory("UTAMA");
            }}
            role="radio"
            type="button"
          >
            <div className="tier-card-header">
              <span className="tier-card-icon"><TierIcon tier={3} size={16} /></span>
              <strong>Tier 3 — Hadiah Madya</strong>
            </div>
            <small>Peralatan Elektronik, Sepeda, HP</small>
          </button>
        </div>
      </div>

      <div
        className="prize-category-radios"
        role="radiogroup"
        aria-label="Kategori hadiah batch"
      >
        <label
          className={`prize-category-chip ${category === "HIBURAN" ? "active" : ""}`}
        >
          <input
            checked={category === "HIBURAN"}
            name="batchCat"
            onChange={() => setCategory("HIBURAN")}
            type="radio"
            value="HIBURAN"
          />
          <span className="chip-dot" />
          <strong>Kategori HIBURAN (Direkomendasikan)</strong>
          <small>Otomatis pemerataan blok jika strategi Hybrid aktif</small>
        </label>
        <label
          className={`prize-category-chip ${category === "UTAMA" ? "active" : ""}`}
        >
          <input
            checked={category === "UTAMA"}
            name="batchCat"
            onChange={() => setCategory("UTAMA")}
            type="radio"
            value="UTAMA"
          />
          <span className="chip-dot" />
          <strong>Kategori UTAMA</strong>
          <small>Diundi acak dari seluruh peserta</small>
        </label>
      </div>

      <label className="form-field">
        <span>Daftar Hadiah * (Satu per baris)</span>
        <textarea
          name="prizesText"
          placeholder={`Kipas Angin Cosmos, 2\nBlender Philips, 3\nSetrika Maspion, 5\nPayung Lipat Eksklusif, 10\nVoucher Belanja Rp 100.000, 20\nTumbler Stainless\nKaos Eksklusif Event, 15`}
          required
          rows={8}
        />
        <small>
          Jika jumlah tidak ditulis, sistem otomatis menetapkan 1 slot pemenang.
        </small>
      </label>

      <div className="prize-editor-grid" style={{ gridTemplateColumns: "1fr" }}>
        <label className="form-field">
          <span>Urutan Undian Awal *</span>
          <input
            defaultValue={defaultDrawOrder}
            min={1}
            name="startDrawOrder"
            required
            type="number"
          />
          <small>
            Urutan undian akan bertambah secara otomatis (+1) per hadiah.
          </small>
        </label>
      </div>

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
          {pending ? (
            <>
              <Loader2 className="spin" size={14} /> Menyimpan semua hadiah...
            </>
          ) : (
            "Simpan Semua Hadiah Sekaligus"
          )}
        </button>
      </div>
    </form>
  );
}

export function PrizeReorderBar({
  eventId,
  canEdit,
  totalPrizes,
}: {
  eventId: string;
  canEdit: boolean;
  totalPrizes: number;
}) {
  const [state, formAction, pending] = useActionState(
    reorderPrizesByTier,
    initialState,
  );

  if (!canEdit || totalPrizes < 2) return null;

  return (
    <div className="prize-reorder-bar">
      <form action={formAction} className="prize-reorder-form">
        <input name="eventId" type="hidden" value={eventId} />
        <span className="prize-reorder-label">
          <ArrowUpDown size={14} /> Urutan Otomatis:
        </span>
        <button
          className="button button-quiet button-sm"
          disabled={pending}
          name="direction"
          title="Atur agar hadiah hiburan diundi lebih awal, dan diakhiri dengan Grand Prize di akhir acara (Klimaks)"
          type="submit"
          value="descending_tier"
        >
          {pending ? <Loader2 className="spin" size={13} /> : "🏆"}
          Hiburan → Grand Prize (Tier Terbesar → Terkecil)
        </button>
        <button
          className="button button-quiet button-sm"
          disabled={pending}
          name="direction"
          title="Atur agar Grand Prize diundi paling awal"
          type="submit"
          value="ascending_tier"
        >
          {pending ? <Loader2 className="spin" size={13} /> : "⚡"}
          Grand Prize → Hiburan (Tier 1 → Terbesar)
        </button>
      </form>
      {state.success && (
        <p className="form-success prize-reorder-alert" role="status">
          {state.success}
        </p>
      )}
      {state.error && (
        <p className="form-error prize-reorder-alert" role="alert">
          {state.error}
        </p>
      )}
    </div>
  );
}

export function PrizeCreateSection({
  eventId,
  defaultDrawOrder = 1,
}: {
  eventId: string;
  defaultDrawOrder?: number;
}) {
  const [mode, setMode] = useState<"single" | "batch">("single");

  return (
    <section className="panel prize-create-panel">
      <div className="panel-heading">
        <div>
          <p className="eyebrow">PENGATURAN HADIAH</p>
          <h2>Tambahkan Hadiah Acara</h2>
        </div>
      </div>

      <div
        className="segmented prize-mode-segmented"
        role="tablist"
        aria-label="Metode input hadiah"
      >
        <button
          aria-selected={mode === "single"}
          className={mode === "single" ? "active" : ""}
          onClick={() => setMode("single")}
          role="tab"
          type="button"
        >
          Tambah Satu Hadiah
        </button>
        <button
          aria-selected={mode === "batch"}
          className={mode === "batch" ? "active" : ""}
          onClick={() => setMode("batch")}
          role="tab"
          type="button"
        >
          Input Sekaligus (Batch / Hiburan)
        </button>
      </div>

      {mode === "single" ? (
        <PrizeEditor defaultDrawOrder={defaultDrawOrder} eventId={eventId} />
      ) : (
        <BatchPrizeEditor
          defaultDrawOrder={defaultDrawOrder}
          eventId={eventId}
        />
      )}
    </section>
  );
}

function PrizeDeleteButton({
  eventId,
  prizeId,
  onDeleted,
}: {
  eventId: string;
  prizeId: string;
  onDeleted?: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const confirm = useConfirm();
  const toast = useToast();

  const handleDelete = async () => {
    const accepted = await confirm({
      title: "Hapus Hadiah?",
      description:
        "Hadiah ini beserta seluruh slot undiannya akan dihapus dari konfigurasi acara.",
      confirmLabel: "Hapus Hadiah",
      cancelLabel: "Batal",
      tone: "danger",
    });
    if (!accepted) {
      return;
    }
    setError(null);
    startTransition(async () => {
      const formData = new FormData();
      formData.set("eventId", eventId);
      formData.set("prizeId", prizeId);
      const res = await deletePrize(initialState, formData);
      if (res?.error) {
        setError(res.error);
      } else {
        toast.info("Hadiah berhasil dihapus.");
        onDeleted?.();
      }
    });
  };

  return (
    <div className="prize-delete-wrap">
      <button
        className="button button-danger"
        disabled={pending}
        onClick={handleDelete}
        type="button"
      >
        {pending ? "Menghapus..." : "Hapus"}
      </button>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export const prizeStatusLabels = {
  ACTIVE: "Aktif",
  INACTIVE: "Nonaktif",
  COMPLETED: "Selesai",
} as const;

export function ConfiguredPrizesByTier({
  prizes,
  eventId,
  canEdit,
}: {
  prizes: PrizeValues[];
  eventId: string;
  canEdit: boolean;
  defaultDrawOrder?: number;
}) {
  const [selectedPrizeId, setSelectedPrizeId] = useState<string | null>(null);

  const selectedPrize = useMemo(() => {
    return selectedPrizeId
      ? prizes.find((p) => p.id === selectedPrizeId) ?? null
      : null;
  }, [selectedPrizeId, prizes]);

  // Group prizes by tier
  const tierGroups = useMemo(() => {
    const map = new Map<number, PrizeValues[]>();
    for (const p of prizes) {
      const list = map.get(p.tier) ?? [];
      list.push(p);
      map.set(p.tier, list);
    }
    const sortedKeys = Array.from(map.keys()).sort((a, b) => a - b);
    return sortedKeys.map((tierNum) => {
      const preset = TIER_PRESETS.find((p) => p.tier === tierNum);
      const items = (map.get(tierNum) ?? []).sort((a, b) => a.drawOrder - b.drawOrder);
      const totalSlots = items.reduce(
        (sum, item) => sum + (item.slotCount || item.quantity),
        0,
      );
      return {
        tier: tierNum,
        title: preset?.title ?? `Tier ${tierNum} — Kustom`,
        desc: preset?.desc ?? "Kategori Hadiah Khusus",
        icon: preset?.icon ?? "⚙️",
        badgeClass: preset?.badgeClass ?? "tier-card-custom",
        items,
        totalSlots,
      };
    });
  }, [prizes]);

  // Handle ESC key to close modal
  useEffect(() => {
    if (!selectedPrizeId) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedPrizeId(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedPrizeId]);

  if (prizes.length === 0) {
    return (
      <div className="prize-empty-state">
        <Gift className="prize-empty-icon" size={32} />
        <div>
          <p className="prize-empty-title">Belum ada hadiah tersimpan</p>
          <p className="prize-empty-desc">
            Tambahkan hadiah pada form di atas agar acara memiliki target undian dan dapat lolos preflight.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="tier-groups-container">
      {tierGroups.map((group) => (
        <section
          className={`tier-group-box tier-box-${group.badgeClass}`}
          key={group.tier}
        >
          <header className="tier-group-header">
            <div className="tier-group-header-left">
              <span className="tier-group-icon">
                <TierIcon size={18} tier={group.tier} />
              </span>
              <div>
                <h3 className="tier-group-title">{group.title}</h3>
                <p className="tier-group-desc">{group.desc}</p>
              </div>
            </div>
            <div className="tier-group-badge-count">
              <span className="tier-count-pill">
                <strong>{group.items.length}</strong> Hadiah
              </span>
              <span className="tier-count-pill-dot">·</span>
              <span className="tier-count-pill">
                <strong>{group.totalSlots}</strong> Slot
              </span>
            </div>
          </header>

          <div className="tier-prize-cards-grid">
            {group.items.map((prize) => (
              <div
                aria-label={`Hadiah ${prize.name}, Tier ${prize.tier}, ${prize.slotCount} slot`}
                className="tier-prize-card"
                key={prize.id}
                onClick={() => setSelectedPrizeId(prize.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelectedPrizeId(prize.id);
                  }
                }}
                role="button"
                tabIndex={0}
              >
                <div className="tier-prize-card-header">
                  <span className="tier-prize-order-badge">
                    Urutan #{prize.drawOrder}
                  </span>
                  <span className="tier-prize-category-badge">
                    {prize.category || "UTAMA"}
                  </span>
                  <span
                    className={`status-pill status-${prize.status.toLowerCase()}`}
                  >
                    <span />
                    {prizeStatusLabels[prize.status]}
                  </span>
                </div>

                <div className="tier-prize-card-main">
                  {prize.imageUrl ? (
                    <img
                      alt={prize.name}
                      className="tier-prize-thumb"
                      src={prize.imageUrl}
                    />
                  ) : (
                    <div className="tier-prize-thumb-placeholder">
                      <Gift size={24} />
                    </div>
                  )}
                  <div className="tier-prize-content">
                    <h4 className="tier-prize-title">{prize.name}</h4>
                    <p className="tier-prize-slot-info">
                      <span className="tier-prize-slot-bold">
                        {prize.slotCount} slot
                      </span>
                      <span className="tier-prize-slot-sub">
                        {prize.slotCount > 0
                          ? `(Slot #1–#${prize.slotCount})`
                          : "(Slot belum dibuat)"}
                      </span>
                    </p>
                    {prize.description && (
                      <p
                        className="tier-prize-desc-text"
                        title={prize.description}
                      >
                        {prize.description}
                      </p>
                    )}
                  </div>
                </div>

                <div className="tier-prize-card-footer">
                  <span className="tier-prize-action-btn">
                    {canEdit && prize.status !== "COMPLETED" ? (
                      <>
                        <Edit2 size={12} /> Klik untuk Edit / Detail
                      </>
                    ) : (
                      <>
                        <Eye size={12} /> Klik untuk Lihat Detail
                      </>
                    )}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}

      {/* Modal Dialog for View / Edit */}
      {selectedPrize && (
        <div
          className="prize-modal-backdrop"
          onClick={() => setSelectedPrizeId(null)}
        >
          <div
            aria-labelledby="prize-modal-title"
            aria-modal="true"
            className="prize-modal-container"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
          >
            <div className="prize-modal-header">
              <div className="prize-modal-heading">
                <span className="prize-modal-tier-badge">
                  Tier {selectedPrize.tier} · Giliran #{selectedPrize.drawOrder}
                </span>
                <h3 id="prize-modal-title">
                  {canEdit && selectedPrize.status !== "COMPLETED"
                    ? "Edit Konfigurasi Hadiah"
                    : "Detail Hadiah"}{" "}
                  — {selectedPrize.name}
                </h3>
              </div>
              <button
                aria-label="Tutup"
                className="prize-modal-close-btn"
                onClick={() => setSelectedPrizeId(null)}
                type="button"
              >
                <X size={18} />
              </button>
            </div>

            <div className="prize-modal-body">
              {canEdit && selectedPrize.status !== "COMPLETED" ? (
                <PrizeEditor
                  defaultDrawOrder={selectedPrize.drawOrder}
                  eventId={eventId}
                  onClose={() => setSelectedPrizeId(null)}
                  onDeleted={() => setSelectedPrizeId(null)}
                  onSuccess={() => {
                    setSelectedPrizeId(null);
                  }}
                  prize={selectedPrize}
                />
              ) : (
                <div className="prize-modal-readonly">
                  {selectedPrize.imageUrl && (
                    <div className="prize-readonly-image-wrap">
                      <img
                        alt={selectedPrize.name}
                        className="prize-readonly-image"
                        src={selectedPrize.imageUrl}
                      />
                    </div>
                  )}
                  <div className="prize-readonly-grid">
                    <div className="prize-readonly-field">
                      <span>Nama Hadiah</span>
                      <strong>{selectedPrize.name}</strong>
                    </div>
                    <div className="prize-readonly-field">
                      <span>Kategori</span>
                      <strong>{selectedPrize.category || "UTAMA"}</strong>
                    </div>
                    <div className="prize-readonly-field">
                      <span>Tingkatan Tier</span>
                      <strong>Tier {selectedPrize.tier}</strong>
                    </div>
                    <div className="prize-readonly-field">
                      <span>Urutan Undian</span>
                      <strong>Giliran #{selectedPrize.drawOrder}</strong>
                    </div>
                    <div className="prize-readonly-field">
                      <span>Jumlah Slot</span>
                      <strong>{selectedPrize.slotCount} slot tersimpan</strong>
                    </div>
                    <div className="prize-readonly-field">
                      <span>Status</span>
                      <span
                        className={`status-pill status-${selectedPrize.status.toLowerCase()}`}
                      >
                        <span />
                        {prizeStatusLabels[selectedPrize.status]}
                      </span>
                    </div>
                  </div>
                  {selectedPrize.description && (
                    <div className="prize-readonly-desc">
                      <span>Keterangan / Catatan</span>
                      <p>{selectedPrize.description}</p>
                    </div>
                  )}
                  <p className="event-locked-note">
                    {selectedPrize.status === "COMPLETED"
                      ? "Hadiah yang sudah selesai tidak dapat diubah."
                      : "Hadiah tidak dapat diubah setelah acara dikunci."}
                  </p>
                  <div className="prize-form-actions">
                    <button
                      className="button button-quiet"
                      onClick={() => setSelectedPrizeId(null)}
                      type="button"
                    >
                      Tutup
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
