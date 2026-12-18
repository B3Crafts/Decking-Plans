// AUTO-COPIED from frontend/src/theme.ts by scripts/sync-shared.mjs. Edit the phone app's file, then run `yarn sync`.
const light = {
  // ---------------------------------------------------------------------------
  // Surfaces: backgrounds, from the screen down to small fills.
  // Each `on` key is the text and icon color for that background.
  // ---------------------------------------------------------------------------
  surface: "#F2F7F4", // primary canvas, most of every screen (faint mint)
  onSurface: "#1C1C1E", // text and icons on the canvas
  surfaceSecondary: "#FFFFFF", // cards, sheets, list rows
  onSurfaceSecondary: "#1C1C1E", // text and icons on cards, sheets, rows
  surfaceTertiary: "#EFEFF0", // input backgrounds, chips, deepest nesting
  onSurfaceTertiary: "#1C1C1E", // text on inputs and chips; also muted text
  surfaceInverse: "#1C1C1E", // tooltips, snackbars, anything popping against the theme
  onSurfaceInverse: "#FFFFFF", // text and icons on the inverse surface
  muted: "#6C6C70", // subdued text on surface: captions, timestamps, placeholders

  // ---------------------------------------------------------------------------
  // Brand: the identity color and the fills built from it.
  // Neutral by default; replace with the design guidelines values.
  // ---------------------------------------------------------------------------
  brand: "#167D4B", // base hue, anchor only; Primary, Secondary, Tertiary are weights of it
  onBrand: "#FFFFFF", // text and icons placed directly on brand
  brandPrimary: "#167D4B", // primary CTA, active tab indicator, selected states
  onBrandPrimary: "#FFFFFF", // text and icons on brandPrimary
  brandSecondary: "#2E9B62", // secondary CTA, less prominent accents
  onBrandSecondary: "#FFFFFF", // text and icons on brandSecondary
  brandTertiary: "#E2F4EA", // chips, tags, badges, subtle brand moments
  onBrandTertiary: "#0B4F2E", // text and icons on brandTertiary

  // ---------------------------------------------------------------------------
  // Status: semantic only, never decorative. Fill for badges, banners and
  // toasts; the `on` key is text on that fill. The plain key is also safe as
  // text on `surface`.
  // ---------------------------------------------------------------------------
  success: "#34C759",
  onSuccess: "#FFFFFF",
  warning: "#FF9500",
  onWarning: "#FFFFFF",
  error: "#D70015",
  onError: "#FFFFFF",
  info: "#007AFF",
  onInfo: "#FFFFFF",

  // ---------------------------------------------------------------------------
  // Lines
  // ---------------------------------------------------------------------------
  border: "#E5E5EA", // hairline outline, 0.5pt or 1pt max: inputs, cards
  borderStrong: "#D1D1D6", // focus rings, selected outlines, 1.5pt max
  divider: "#E5E5EA", // subtle list separators

  // Diagram: blueprint stays on a white sheet regardless of app background
  diagram: "#FFFFFF",
  onDiagram: "#0A0A0A",
  diagramMuted: "#8A8A8A",
  diagramFill: "#F4F4F4",
  diagramStairs: "#E2E2E2",
  diagramFrame: "#D5E6DC",

  // Decorative waves (Home header/footer, mint header on other screens)
  waveDeep: "#0B4F2E",
  waveMid: "#167D4B",
  waveBright: "#34C27A",
  waveMist: "#CDEBDA",
  waveMistSoft: "#E6F5EC",
  onWave: "#FFFFFF", // text on the deep green header
  tileBorder: "#9AD4B4",

  // Soft tints for inline banners
  errorSoft: "#FFEDEC",
  warningSoft: "#FFF4E5",
  shadow: "#000000",
};

export type ThemeColors = typeof light;
export const colors: ThemeColors = light;
