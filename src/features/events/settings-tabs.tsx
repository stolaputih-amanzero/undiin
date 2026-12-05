"use client";

import { Dices, FileText, Palette, Sparkles } from "lucide-react";
import { useState, type ReactNode } from "react";

type SettingsTabId = "info" | "strategy" | "animation" | "branding";

type Props = {
  infoSection: ReactNode;
  strategySection: ReactNode;
  animationSection: ReactNode;
  brandingSection: ReactNode;
};

const TABS: Array<{
  id: SettingsTabId;
  label: string;
  hint: string;
  icon: typeof FileText;
}> = [
  {
    id: "info",
    label: "Informasi Acara",
    hint: "Judul, jadwal WIB & kebijakan",
    icon: FileText,
  },
  {
    id: "strategy",
    label: "Strategi Undian",
    hint: "Random murni atau Hybrid blok",
    icon: Dices,
  },
  {
    id: "animation",
    label: "Animasi & Audio",
    hint: "MP3 kustom, suara & confetti",
    icon: Sparkles,
  },
  {
    id: "branding",
    label: "Tema & Logo",
    hint: "Tema panggung & logo acara",
    icon: Palette,
  },
];

export function SettingsTabs({
  infoSection,
  strategySection,
  animationSection,
  brandingSection,
}: Props) {
  const [active, setActive] = useState<SettingsTabId>("info");

  return (
    <div className="settings-workspace-grid">
      <nav
        aria-label="Kategori Pengaturan"
        className="settings-sidebar-nav"
        role="tablist"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = active === tab.id;
          return (
            <button
              aria-selected={isActive}
              className={`settings-sidebar-tab ${isActive ? "active" : ""}`}
              key={tab.id}
              onClick={() => setActive(tab.id)}
              role="tab"
              type="button"
            >
              <span className="settings-sidebar-tab-icon">
                <Icon size={17} />
              </span>
              <span className="settings-sidebar-tab-copy">
                <strong>{tab.label}</strong>
                <small>{tab.hint}</small>
              </span>
            </button>
          );
        })}
      </nav>

      <div className="settings-workspace-pane">
        {active === "info" && infoSection}
        {active === "strategy" && strategySection}
        {active === "animation" && animationSection}
        {active === "branding" && brandingSection}
      </div>
    </div>
  );
}

