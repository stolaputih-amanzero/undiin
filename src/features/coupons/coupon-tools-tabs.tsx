"use client";

import {
  FileSpreadsheet,
  Layers,
  Lock,
  PlusCircle,
  Slash,
} from "lucide-react";
import { useState } from "react";
import { AutoBlockPanel } from "./auto-block-panel";
import { BulkCouponStatusPanel } from "./bulk-status-panel";
import { CouponImportPanel } from "./coupon-import-panel";
import { ManualCouponPanel } from "./manual-coupon-panel";

type TabId = "import" | "manual" | "unsold" | "blocks";

type PendingImport = {
  id: string;
  filename: string;
  status: string;
  totalRows: number;
  validRows: number;
  invalidRows: number;
};

type Props = {
  eventId: string;
  canEdit: boolean;
  allCouponsTotal: number;
  activeCount: number;
  inactiveCount: number;
  currentBlockCount: number;
  missingBlockCount: number;
  hybridPrizeSlots: number;
  hybridCategories: string[];
  autoSyncBlocks?: boolean;
  drawStrategy: "RANDOM" | "HYBRID";
  firstCoupon: string | null;
  lastCoupon: string | null;
  recentImports: PendingImport[];
  initialTab?: TabId;
};

export function CouponToolsTabs({
  eventId,
  canEdit,
  allCouponsTotal,
  activeCount,
  inactiveCount,
  currentBlockCount,
  missingBlockCount,
  hybridPrizeSlots,
  hybridCategories,
  autoSyncBlocks = false,
  drawStrategy,
  firstCoupon,
  lastCoupon,
  recentImports,
  initialTab = "import",
}: Props) {
  const [activeTab, setActiveTab] = useState<TabId>(initialTab);

  if (!canEdit) {
    return (
      <section className="panel poka-locked-banner" aria-label="Status kupon terkunci">
        <span className="poka-locked-icon">
          <Lock size={17} />
        </span>
        <div>
          <strong>Data kupon dan pembagian blok telah dikunci</strong>
          <small>
            Import, pembuatan kupon manual, penandaan kupon tidak terjual, dan pembagian blok otomatis hanya dapat diubah saat status acara masih Draft atau Siap Dimulai.
          </small>
        </div>
      </section>
    );
  }

  const tabs: Array<{
    id: TabId;
    label: string;
    icon: typeof FileSpreadsheet;
    badge?: string;
    disabled?: boolean;
  }> = [
    {
      id: "import",
      label: "Import File",
      icon: FileSpreadsheet,
    },
    {
      id: "manual",
      label: "Buat Manual",
      icon: PlusCircle,
    },
    {
      id: "unsold",
      label: "Kupon Tidak Terjual",
      icon: Slash,
      badge: inactiveCount > 0 ? `${inactiveCount.toLocaleString("id-ID")}` : undefined,
      disabled: allCouponsTotal === 0,
    },
    {
      id: "blocks",
      label: "Bagi Blok Otomatis",
      icon: Layers,
      badge:
        drawStrategy === "HYBRID" && missingBlockCount > 0
          ? "Perlu diatur"
          : currentBlockCount > 0
            ? `${currentBlockCount} blok`
            : undefined,
      disabled: allCouponsTotal === 0,
    },
  ];

  const effectiveTab =
    allCouponsTotal === 0 && (activeTab === "unsold" || activeTab === "blocks")
      ? "import"
      : activeTab;

  return (
    <section className="panel coupon-tools-panel">
      <div className="coupon-tools-tabs" role="tablist" aria-label="Alat kelola kupon">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = effectiveTab === tab.id;
          return (
            <button
              aria-selected={isActive}
              className={`coupon-tools-tab ${isActive ? "active" : ""}`}
              disabled={tab.disabled}
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              role="tab"
              title={
                tab.disabled
                  ? "Import atau buat kupon terlebih dahulu"
                  : undefined
              }
              type="button"
            >
              <Icon size={15} />
              <span>{tab.label}</span>
              {tab.badge && (
                <span className="coupon-tools-tab-badge">{tab.badge}</span>
              )}
            </button>
          );
        })}
      </div>

      <div className="coupon-tools-body">
        {effectiveTab === "import" && (
          <CouponImportPanel
            canEdit={canEdit}
            eventId={eventId}
            recentImports={recentImports}
          />
        )}
        {effectiveTab === "manual" && (
          <ManualCouponPanel canEdit={canEdit} eventId={eventId} />
        )}
        {effectiveTab === "unsold" && (
          <BulkCouponStatusPanel
            activeCount={activeCount}
            canEdit={canEdit}
            eventId={eventId}
            firstCoupon={firstCoupon}
            inactiveCount={inactiveCount}
            lastCoupon={lastCoupon}
            totalCoupons={allCouponsTotal}
          />
        )}
        {effectiveTab === "blocks" && (
          <AutoBlockPanel
            activeCount={activeCount}
            canEdit={canEdit}
            currentBlockCount={currentBlockCount}
            drawStrategy={drawStrategy}
            eventId={eventId}
            hybridCategories={hybridCategories}
            hybridPrizeSlots={hybridPrizeSlots}
            inactiveCount={inactiveCount}
            initialAutoSyncBlocks={autoSyncBlocks}
            missingBlockCount={missingBlockCount}
          />
        )}
      </div>
    </section>
  );
}

