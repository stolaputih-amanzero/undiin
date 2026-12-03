export const STAGE_THEMES = [
  {
    id: "royal-obsidian",
    name: "Royal Obsidian & Gold",
    description: "Hitam obsidian dengan aksen emas hangat untuk Gala & VIP.",
    swatches: ["#070b18", "#d97706", "#fcd34d"],
  },
  {
    id: "emerald-prestige",
    name: "Emerald Prestige",
    description: "Hijau zamrud elegan dengan kilau sampanye untuk acara korporat.",
    swatches: ["#041814", "#10b981", "#fde68a"],
  },
  {
    id: "crimson-celebration",
    name: "Crimson Celebration",
    description: "Merah marun meriah dengan cahaya emas untuk festival & ritel.",
    swatches: ["#1a0710", "#e11d48", "#fbbf24"],
  },
  {
    id: "sapphire-broadcast",
    name: "Sapphire Broadcast",
    description: "Biru safir futuristik bernuansa siaran langsung modern.",
    swatches: ["#061026", "#3b82f6", "#38bdf8"],
  },
] as const;

export type StageThemeId = (typeof STAGE_THEMES)[number]["id"];

export type StageThemeConfig = {
  preset: StageThemeId;
  tagline: string;
};

export type StageSceneMode = "AUTO" | "WELCOME" | "SPOTLIGHT";

export type StageDirectorState = {
  scene: StageSceneMode;
  spotlightPrizeId: string | null;
  showWinnersOverlay: boolean;
  updatedAt: string | null;
};

export const DEFAULT_TAGLINE =
  "Rayakan kebersamaan, bawa pulang hadiah istimewa.";

export function isStageThemeId(value: unknown): value is StageThemeId {
  return STAGE_THEMES.some((theme) => theme.id === value);
}

export function parseStageTheme(
  raw: Record<string, unknown> | null | undefined,
): StageThemeConfig {
  const preset = isStageThemeId(raw?.preset) ? raw.preset : "royal-obsidian";
  const tagline =
    typeof raw?.tagline === "string" && raw.tagline.trim().length > 0
      ? raw.tagline.trim().slice(0, 160)
      : DEFAULT_TAGLINE;

  return { preset, tagline };
}

export function parseStageState(
  raw: Record<string, unknown> | null | undefined,
): StageDirectorState {
  const scene: StageSceneMode =
    raw?.scene === "WELCOME" || raw?.scene === "SPOTLIGHT"
      ? raw.scene
      : "AUTO";
  const spotlightPrizeId =
    typeof raw?.spotlightPrizeId === "string" ? raw.spotlightPrizeId : null;
  const showWinnersOverlay = raw?.showWinnersOverlay === true;
  const updatedAt = typeof raw?.updatedAt === "string" ? raw.updatedAt : null;

  return {
    scene,
    spotlightPrizeId,
    showWinnersOverlay,
    updatedAt,
  };
}

