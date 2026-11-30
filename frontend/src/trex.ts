// Decking finishes for the colour page: Trex composite lines/colours, or wood tones for wood decks.
// Swatch colours are close approximations for planning, not official Trex colour values.
export type TrexLine = "enhance" | "select" | "transcend" | "lineage" | "signature";
export type Swatch = { id: string; name: string; hex: string };
export type Finish = { line?: TrexLine; lineLabel?: string; field: Swatch; frame: Swatch };

export const TREX_LINES: { id: TrexLine; label: string; note: string; colors: Swatch[] }[] = [
  {
    id: "enhance",
    label: "Enhance",
    note: "Entry line · scalloped profile",
    colors: [
      { id: "toasted-sand", name: "Toasted Sand", hex: "#B49A78" },
      { id: "rocky-harbor", name: "Rocky Harbor", hex: "#6B6159" },
      { id: "foggy-wharf", name: "Foggy Wharf", hex: "#9A968E" },
      { id: "clam-shell", name: "Clam Shell", hex: "#BEB3A0" },
      { id: "saddle", name: "Saddle", hex: "#8A6A4E" },
      { id: "honey-grove", name: "Honey Grove", hex: "#B98A55" },
      { id: "cinnamon-cove", name: "Cinnamon Cove", hex: "#8E4F33" },
      { id: "golden-hour", name: "Golden Hour", hex: "#C29A62" },
      { id: "tide-pool", name: "Tide Pool", hex: "#7F837E" },
      { id: "pebble-beach", name: "Pebble Beach", hex: "#A39C90" },
    ],
  },
  {
    id: "select",
    label: "Select",
    note: "Mid-range · solid colours",
    colors: [
      { id: "saddle", name: "Saddle", hex: "#8A6A4E" },
      { id: "pebble-grey", name: "Pebble Grey", hex: "#8F8C86" },
      { id: "whiskey-barrel", name: "Whiskey Barrel", hex: "#7A4A2E" },
      { id: "malted-barley", name: "Malted Barley", hex: "#A8875F" },
      { id: "millstone", name: "Millstone", hex: "#8A857C" },
    ],
  },
  {
    id: "transcend",
    label: "Transcend",
    note: "Premium · deep grain, multi-tone",
    colors: [
      { id: "spiced-rum", name: "Spiced Rum", hex: "#8B4A2B" },
      { id: "tiki-torch", name: "Tiki Torch", hex: "#9C6B3E" },
      { id: "island-mist", name: "Island Mist", hex: "#A8A49A" },
      { id: "havana-gold", name: "Havana Gold", hex: "#B0895A" },
      { id: "lava-rock", name: "Lava Rock", hex: "#5B4A3F" },
    ],
  },
  {
    id: "lineage",
    label: "Transcend Lineage",
    note: "Premium · heat-reflecting, natural wood tones",
    colors: [
      { id: "biscayne", name: "Biscayne", hex: "#9C8C78" },
      { id: "carmel", name: "Carmel", hex: "#A8774E" },
      { id: "jasper", name: "Jasper", hex: "#6F625A" },
      { id: "rainier", name: "Rainier", hex: "#8F9391" },
      { id: "island-mist", name: "Island Mist", hex: "#A8A49A" },
      { id: "salt-flat", name: "Salt Flat", hex: "#C9C2B4" },
      { id: "hatteras", name: "Hatteras", hex: "#7E7A72" },
    ],
  },
  {
    id: "signature",
    label: "Signature",
    note: "Top line · rich multi-tone grain",
    colors: [
      { id: "whidbey", name: "Whidbey", hex: "#8C7A68" },
      { id: "ocracoke", name: "Ocracoke", hex: "#B3A38D" },
    ],
  },
];

export const WOOD_TONES: Swatch[] = [
  { id: "pt-natural", name: "Pressure-treated (natural)", hex: "#A89A6A" },
  { id: "cedar", name: "Cedar stain", hex: "#B5774A" },
  { id: "redwood", name: "Redwood stain", hex: "#8E4A35" },
  { id: "weathered", name: "Weathered grey", hex: "#9A958A" },
  { id: "walnut", name: "Dark walnut stain", hex: "#5A3E2B" },
];

export const DEFAULT_LINE: TrexLine = "select";

// Finish from the URL/saved-build params: dl = Trex line, dc = board colour, fc = border colour.
export function finishFromParams(p: { bt?: string; dl?: string; dc?: string; fc?: string }): Finish | undefined {
  if (p.bt === "composite") {
    const line = TREX_LINES.find((l) => l.id === p.dl);
    if (!line) return undefined; // older builds without a chosen line
    const pick = (id?: string) => line.colors.find((c) => c.id === id) ?? line.colors[0];
    return { line: line.id, lineLabel: `Trex ${line.label}`, field: pick(p.dc), frame: pick(p.fc || p.dc) };
  }
  const tone = WOOD_TONES.find((t) => t.id === p.dc);
  return tone ? { field: tone, frame: tone } : undefined;
}

export const finishLabel = (f: Finish) =>
  f.line ? `${f.lineLabel} · ${f.field.name}${f.frame.id !== f.field.id ? ` with ${f.frame.name} border` : ""}` : f.field.name;
