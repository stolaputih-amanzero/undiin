"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { z } from "zod";

const couponStatusSchema = z.enum(["ACTIVE", "INACTIVE", "DISQUALIFIED"]);
const responseSchema = z.object({
  error: z.string().optional(),
  success: z.boolean().optional(),
  changed: z.boolean().optional(),
  status: couponStatusSchema.optional(),
});

const statusLabels = {
  ACTIVE: "Aktif",
  INACTIVE: "Nonaktif",
  DISQUALIFIED: "Didiskualifikasi",
} as const;

export function CouponStatusControl({
  eventId,
  couponId,
  initialStatus,
  canEdit,
}: {
  eventId: string;
  couponId: string;
  initialStatus: z.infer<typeof couponStatusSchema>;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [status, setStatus] = useState(initialStatus);
  const [selectedStatus, setSelectedStatus] = useState(initialStatus);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function saveStatus() {
    if (selectedStatus === status) {
      return;
    }

    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        `/api/events/${eventId}/coupons/${couponId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: selectedStatus }),
        },
      );
      const result = responseSchema.parse(await response.json());
      if (!response.ok || !result.status) {
        throw new Error(result.error ?? "Status kupon tidak dapat disimpan.");
      }

      setStatus(result.status);
      setSelectedStatus(result.status);
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Status kupon tidak dapat disimpan.",
      );
    } finally {
      setBusy(false);
    }
  }

  const pillClass =
    status === "ACTIVE"
      ? "status-active"
      : status === "INACTIVE"
        ? "status-draft"
        : "status-rejected";

  return (
    <div className="coupon-status-control">
      {!canEdit ? (
        <span className={`status-pill ${pillClass}`}>
          <span />
          {statusLabels[status]}
        </span>
      ) : (
        <>
          <label
            className="visually-hidden"
            htmlFor={`coupon-status-${couponId}`}
          >
            Status kupon {couponId}
          </label>
          <select
            className={`coupon-status-select status-${selectedStatus.toLowerCase()}`}
            disabled={busy}
            id={`coupon-status-${couponId}`}
            onChange={(event) => {
              const nextStatus = couponStatusSchema.safeParse(
                event.target.value,
              );
              if (nextStatus.success) {
                setSelectedStatus(nextStatus.data);
              }
            }}
            value={selectedStatus}
          >
            {Object.entries(statusLabels).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          {selectedStatus !== status && (
            <button
              className="button button-primary button-xs coupon-status-save"
              disabled={busy}
              onClick={() => void saveStatus()}
              type="button"
            >
              {busy ? "..." : "Simpan"}
            </button>
          )}
        </>
      )}
      {error && (
        <span className="form-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
