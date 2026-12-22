/**
 * Source and resource files inside an FMU (`sources/`, `resources/`) shown read-only. The files are looked up by their
 * exact name in the archive and decoded as text; nothing is extracted to disk or executed. No vscode import, so tests
 * can load it.
 */
import * as yauzl from "yauzl";

export const VIEWABLE_DIRS = ["sources/", "resources/"] as const;
export const MAX_FILE_BYTES = 5 * 1024 * 1024;

export interface ArchiveFile {
  path: string;
  size: number;
}

/** Only files below `sources/` or `resources/`, no directory, no `..`, no backslash. */
export function isViewablePath(entry: string): boolean {
  if (entry.endsWith("/") || entry.includes("\\") || entry.split("/").includes("..")) return false;
  return VIEWABLE_DIRS.some((dir) => entry.startsWith(dir));
}

/** The viewable files of the archive grouped by folder, sorted by path. */
export function listViewableFiles(
  entries: string[],
  sizes: Record<string, number>,
): { sources: ArchiveFile[]; resources: ArchiveFile[] } {
  const files = entries
    .filter(isViewablePath)
    .sort()
    .map((path) => ({ path, size: sizes[path] ?? 0 }));
  return {
    sources: files.filter((f) => f.path.startsWith("sources/")),
    resources: files.filter((f) => f.path.startsWith("resources/")),
  };
}

/** `812 B`, `17.2 kB`, `1.3 MB`. */
export function formatSize(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  if (bytes < 1_000_000) return `${(bytes / 1000).toFixed(1)} kB`;
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

/** Content of one file of the archive; rejects if it is not a viewable path, missing or larger than MAX_FILE_BYTES. */
export function readArchiveFile(fmuPath: string, entry: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    if (!isViewablePath(entry)) return reject(new Error(`${entry} is not in sources/ or resources/`));
    yauzl.open(fmuPath, { lazyEntries: true }, (err, zip) => {
      if (err || !zip) return reject(err || new Error("Failed to open ZIP"));
      zip.on("error", reject);
      zip.on("end", () => reject(new Error(`${entry} not found in the FMU`)));
      zip.on("entry", (e: yauzl.Entry) => {
        if (e.fileName !== entry) return zip.readEntry();
        if (e.uncompressedSize > MAX_FILE_BYTES) {
          zip.close();
          return reject(new Error(`${entry} is larger than ${MAX_FILE_BYTES / 1024 / 1024} MB`));
        }
        zip.openReadStream(e, (err2, stream) => {
          if (err2 || !stream) return reject(err2 || new Error("Failed to read " + entry));
          const chunks: Buffer[] = [];
          stream.on("data", (c: Buffer) => chunks.push(c));
          stream.on("error", reject);
          stream.on("end", () => {
            zip.close();
            resolve(Buffer.concat(chunks));
          });
        });
      });
      zip.readEntry();
    });
  });
}

/** Text of a file, or a one-line note for a binary file (a NUL byte in the first 8000 bytes). */
export function decodeFile(content: Buffer, entry: string): string {
  if (content.subarray(0, 8000).includes(0)) return `(${entry} is a binary file of ${formatSize(content.length)}, not shown)\n`;
  return content.toString("utf-8");
}
