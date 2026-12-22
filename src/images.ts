/** Images shipped inside an FMU (icon, diagrams, result plots). Pure helpers, no vscode import, so tests can load them. */

export interface FmuImage {
  /** Path inside the FMU archive. */
  path: string;
  /** `data:` URI with the file content; shown through an <img> tag, so an SVG cannot run scripts. */
  dataUri: string;
}

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const MAX_IMAGES = 20;

const MIME: Record<string, string> = {
  png: "image/png",
  svg: "image/svg+xml",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
};

function extension(entry: string): string {
  const dot = entry.lastIndexOf(".");
  return dot < 0 ? "" : entry.slice(dot + 1).toLowerCase();
}

/**
 * The archive entries to show: PNG/SVG/JPEG files in `documentation/` and `terminalsAndIcons/`, and `model.png`
 * (FMI 2.0 icon). FMI 3.0 requires the PNG whenever an SVG exists; if both exist for the same name the SVG is shown
 * (better quality) and the PNG is skipped. Sorted by path, at most MAX_IMAGES.
 */
export function pickImageEntries(entries: string[]): string[] {
  const candidates = entries.filter((e) => {
    if (e.endsWith("/") || !(extension(e) in MIME)) return false;
    return e.startsWith("documentation/") || e.startsWith("terminalsAndIcons/") || e === "model.png";
  });
  const bySvg = new Set(candidates.filter((e) => extension(e) === "svg").map((e) => e.slice(0, -4)));
  return candidates
    .filter((e) => extension(e) === "svg" || !bySvg.has(e.slice(0, e.lastIndexOf("."))))
    .sort()
    .slice(0, MAX_IMAGES);
}

export function toImage(entry: string, content: Buffer): FmuImage | null {
  const mime = MIME[extension(entry)];
  if (!mime || content.length === 0 || content.length > MAX_IMAGE_BYTES) return null;
  return { path: entry, dataUri: `data:${mime};base64,${content.toString("base64")}` };
}
