/** Images shipped inside an FMU (icon, diagrams, result plots). Pure helpers, no vscode import, so tests can load them. */

export type ImageGroup = "documentation" | "icon" | "other";

export const IMAGE_GROUPS: { id: ImageGroup; label: string }[] = [
  { id: "documentation", label: "Documentation" },
  { id: "icon", label: "Icon" },
  { id: "other", label: "Other" },
];

export interface FmuImage {
  /** Path inside the FMU archive. */
  path: string;
  group: ImageGroup;
  /** `data:` URI with the file content; shown through an <img> tag, so an SVG cannot run scripts. */
  dataUri: string;
}

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const MAX_IMAGES = 100;

const MIME: Record<string, string> = {
  png: "image/png",
  svg: "image/svg+xml",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  ico: "image/x-icon",
};

function extension(entry: string): string {
  const dot = entry.lastIndexOf(".");
  return dot < 0 ? "" : entry.slice(dot + 1).toLowerCase();
}

/**
 * Group of an archive entry: `terminalsAndIcons/` (and the FMI 2.0 icon `model.png` in the archive root) is the icon,
 * `documentation/` is documentation, anything else is "other".
 */
export function imageGroup(entry: string): ImageGroup {
  if (entry.startsWith("terminalsAndIcons/") || entry === "model.png") return "icon";
  if (entry.startsWith("documentation/")) return "documentation";
  return "other";
}

/** All image files of the archive (png, svg, jpg, jpeg, gif, webp, bmp, ico), also if a PNG and an SVG exist for the same name. Sorted. */
export function pickImageEntries(entries: string[]): string[] {
  return entries.filter((e) => !e.endsWith("/") && extension(e) in MIME).sort();
}

export function toImage(entry: string, content: Buffer): FmuImage | null {
  const mime = MIME[extension(entry)];
  if (!mime || content.length === 0 || content.length > MAX_IMAGE_BYTES) return null;
  return {
    path: entry,
    group: imageGroup(entry),
    dataUri: `data:${mime};base64,${content.toString("base64")}`,
  };
}
