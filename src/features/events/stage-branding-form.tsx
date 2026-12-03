"use client";

import { Check, ImagePlus, Loader2, Palette, Trash2 } from "lucide-react";
import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/feedback";
import { updateStageBranding } from "@/features/events/actions";
import type { EventFormState } from "@/features/events/form-schema";
import {
  DEFAULT_TAGLINE,
  STAGE_THEMES,
  type StageThemeId,
} from "@/features/events/stage-theme";

type Props = {
  eventId: string;
  initialLogoUrl: string | null;
  initialPreset: StageThemeId;
  initialTagline: string;
};

const initialState: EventFormState = {};

export function StageBrandingForm({
  eventId,
  initialLogoUrl,
  initialPreset,
  initialTagline,
}: Props) {
  const router = useRouter();
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(initialLogoUrl);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [selectedPreset, setSelectedPreset] =
    useState<StageThemeId>(initialPreset);
  const [state, formAction, pending] = useActionState(
    updateStageBranding,
    initialState,
  );

  useEffect(() => {
    if (state.success) {
      toast.success(state.success);
    } else if (state.error) {
      toast.error(state.error);
    }
  }, [state, toast]);

  async function handleLogoUpload(file: File) {
    if (file.size > 4 * 1024 * 1024) {
      toast.error("Ukuran logo maksimal 4 MB.");
      return;
    }

    setUploadingLogo(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(`/api/events/${eventId}/logo`, {
        method: "POST",
        body: formData,
      });
      const data = (await res.json()) as {
        success?: boolean;
        logoUrl?: string;
        error?: string;
      };
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Gagal mengunggah logo.");
      }
      setLogoUrl(data.logoUrl ?? null);
      toast.success("Logo acara berhasil diperbarui.");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal mengunggah logo.");
    } finally {
      setUploadingLogo(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleLogoRemove() {
    setUploadingLogo(true);
    try {
      const res = await fetch(`/api/events/${eventId}/logo`, {
        method: "DELETE",
      });
      const data = (await res.json()) as { success?: boolean; error?: string };
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Gagal menghapus logo.");
      }
      setLogoUrl(null);
      toast.info("Logo acara telah dihapus.");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Gagal menghapus logo.");
    } finally {
      setUploadingLogo(false);
    }
  }

  return (
    <div className="stage-branding-grid">
      {/* Upload Logo Acara */}
      <div className="stage-logo-box">
        <div className="stage-logo-preview">
          {logoUrl ? (
            <img alt="Logo acara" src={logoUrl} />
          ) : (
            <span className="stage-logo-placeholder">
              <ImagePlus size={22} />
              <small>Belum ada logo</small>
            </span>
          )}
        </div>
        <div className="stage-logo-copy">
          <strong>Logo Resmi Acara / Perusahaan</strong>
          <p>
            Ditampilkan di bagian atas layar proyektor Big Screen (JPG, PNG,
            WebP · maks. 4 MB).
          </p>
          <input
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleLogoUpload(file);
            }}
            ref={fileInputRef}
            style={{ display: "none" }}
            type="file"
          />
          <div className="stage-logo-actions">
            <button
              className="button button-quiet button-sm"
              disabled={uploadingLogo}
              onClick={() => fileInputRef.current?.click()}
              type="button"
            >
              {uploadingLogo ? (
                <>
                  <Loader2 className="spin" size={14} /> Mengunggah...
                </>
              ) : (
                <>
                  <ImagePlus size={14} /> {logoUrl ? "Ganti Logo" : "Unggah Logo"}
                </>
              )}
            </button>
            {logoUrl && (
              <button
                className="button button-danger-outline button-sm"
                disabled={uploadingLogo}
                onClick={() => void handleLogoRemove()}
                type="button"
              >
                <Trash2 size={14} /> Hapus
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Form Tema & Tagline */}
      <form action={formAction} className="stage-theme-form">
        <input name="eventId" type="hidden" value={eventId} />
        <input name="preset" type="hidden" value={selectedPreset} />

        <div className="stage-theme-picker">
          <span className="stage-theme-picker-label">
            <Palette size={15} /> Pilih Preset Tema Panggung Big Screen
          </span>
          <div className="stage-theme-cards">
            {STAGE_THEMES.map((theme) => {
              const active = selectedPreset === theme.id;
              return (
                <button
                  className={`stage-theme-card ${active ? "active" : ""}`}
                  key={theme.id}
                  onClick={() => setSelectedPreset(theme.id)}
                  type="button"
                >
                  <div className="stage-theme-swatches">
                    {theme.swatches.map((hex) => (
                      <span
                        key={hex}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                    {active && (
                      <span className="stage-theme-check">
                        <Check size={12} />
                      </span>
                    )}
                  </div>
                  <strong>{theme.name}</strong>
                  <small>{theme.description}</small>
                </button>
              );
            })}
          </div>
        </div>

        <label className="form-field">
          <span>Tagline Panggung</span>
          <input
            defaultValue={initialTagline || DEFAULT_TAGLINE}
            maxLength={160}
            name="tagline"
            placeholder={DEFAULT_TAGLINE}
            type="text"
          />
        </label>

        <div className="settings-form-actions">
          <button
            className="button button-primary settings-submit-btn"
            disabled={pending}
            type="submit"
          >
            {pending ? "Menyimpan..." : "Simpan Tema Panggung"}
          </button>
        </div>
      </form>
    </div>
  );
}

