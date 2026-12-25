export const PALETTE = {
  cyan: "#22D3EE",
  blue: "#3B82F6",
  green: "#22C55E",
  amber: "#F59E0B",
  red: "#EF4444",
  violet: "#A855F7",
  magenta: "#EC4899",
} as const;

export type PaletteName = keyof typeof PALETTE;

export const SERIES_COLORS = [PALETTE.cyan, PALETTE.blue, PALETTE.green, PALETTE.amber, PALETTE.violet, PALETTE.magenta, PALETTE.red];

export function paletteColor(name: PaletteName | undefined, fallback: PaletteName = "cyan"): string {
  return PALETTE[name ?? fallback];
}

export function isGrayColor(value: string | null | undefined): boolean {
  if (!value) return true;
  const raw = value.trim().toLowerCase();
  if (!raw || raw === "none" || raw === "currentcolor" || raw === "transparent") return true;
  if (raw === "gray" || raw === "grey" || raw === "white" || raw === "black") return true;
  const hex = raw.startsWith("#") ? raw.slice(1) : "";
  if (hex.length === 3 || hex.length === 6) {
    const full = hex.length === 3 ? hex.split("").map((part) => part + part).join("") : hex;
    const r = Number.parseInt(full.slice(0, 2), 16);
    const g = Number.parseInt(full.slice(2, 4), 16);
    const b = Number.parseInt(full.slice(4, 6), 16);
    return Math.max(r, g, b) - Math.min(r, g, b) < 18;
  }
  const rgb = raw.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (rgb) {
    const r = Number(rgb[1]);
    const g = Number(rgb[2]);
    const b = Number(rgb[3]);
    return Math.max(r, g, b) - Math.min(r, g, b) < 18;
  }
  return false;
}

export function toneForStatus(status: string): PaletteName {
  const value = status.toLowerCase();
  if (value === "passed" || value === "success" || value === "ok" || value === "healthy") return "green";
  if (value === "failed" || value === "failure" || value === "bad") return "red";
  if (value === "queued") return "blue";
  if (value === "running" || value === "in_progress" || value === "warn" || value === "at_risk") return "amber";
  return "cyan";
}
