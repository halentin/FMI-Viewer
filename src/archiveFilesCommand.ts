import * as path from "node:path";
import * as vscode from "vscode";
import { decodeFile, isViewablePath, readArchiveFile } from "./archiveFiles";

export const ARCHIVE_SCHEME = "fmiview-archive";

/** `fmiview-archive:/<fmu name>/<entry>?fmu=<path of the fmu>`: the tab shows the file name, the language comes from it. */
export function archiveUri(fmuPath: string, entry: string): vscode.Uri {
  return vscode.Uri.from({
    scheme: ARCHIVE_SCHEME,
    path: `/${path.basename(fmuPath)}/${entry}`,
    query: new URLSearchParams({ fmu: fmuPath }).toString(),
  });
}

/** Read-only virtual documents: a text document of a content provider cannot be edited or saved. */
export class ArchiveContentProvider implements vscode.TextDocumentContentProvider {
  async provideTextDocumentContent(uri: vscode.Uri): Promise<string> {
    const fmuPath = new URLSearchParams(uri.query).get("fmu") ?? "";
    const entry = uri.path.split("/").slice(2).join("/");
    if (!fmuPath.toLowerCase().endsWith(".fmu") || !isViewablePath(entry)) return `(cannot show ${entry})\n`;
    try {
      return decodeFile(await readArchiveFile(fmuPath, entry), entry);
    } catch (err: unknown) {
      return `(${err instanceof Error ? err.message : String(err)})\n`;
    }
  }
}

/** Opens `sources/...` or `resources/...` of an FMU in an editor tab (read-only). */
export async function openArchiveFile(fmu: unknown, entry: unknown): Promise<void> {
  if (!(fmu instanceof vscode.Uri) || fmu.scheme !== "file" || typeof entry !== "string" || !isViewablePath(entry)) {
    vscode.window.showErrorMessage("Open a file of sources/ or resources/ of a local .fmu.");
    return;
  }
  const doc = await vscode.workspace.openTextDocument(archiveUri(fmu.fsPath, entry));
  await vscode.window.showTextDocument(doc, { preview: true, viewColumn: vscode.ViewColumn.Beside });
}
