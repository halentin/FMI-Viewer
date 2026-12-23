import * as vscode from "vscode";
import * as path from "node:path";
import { isViewablePath } from "./archiveFiles";
import { parseFmu, Variable } from "./fmuParser";
import { runPython } from "./pythonBridge";
import { formatRange, resolveShape } from "./variableColumns";
import { generateWebviewHtml } from "./webview";

const CHUNK_SIZE = 10_000;

export class FmuEditorProvider implements vscode.CustomReadonlyEditorProvider {
  static readonly viewType = "fmiview.fmuViewer";

  constructor(private readonly context: vscode.ExtensionContext) {}

  async openCustomDocument(
    uri: vscode.Uri,
    _openContext: vscode.CustomDocumentOpenContext,
    _token: vscode.CancellationToken,
  ): Promise<vscode.CustomDocument> {
    return { uri, dispose: () => {} };
  }

  async resolveCustomEditor(
    document: vscode.CustomDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken,
  ): Promise<void> {
    webviewPanel.webview.options = { enableScripts: true };
    let archiveEntries = new Set<string>(); // the files of this FMU that the page may ask for
    webviewPanel.webview.onDidReceiveMessage((msg) => {
      if (msg?.type === "openSimulation") {
        vscode.commands.executeCommand("fmiview.simulate", document.uri);
      } else if (msg?.type === "openFile" && typeof msg.path === "string") {
        if (archiveEntries.has(msg.path) && isViewablePath(msg.path)) {
          vscode.commands.executeCommand("fmiview.openArchiveFile", document.uri, msg.path);
        }
      } else if (msg?.type === "validate") {
        validateFmu(this.context, document.uri.fsPath, webviewPanel.webview);
      } else if (msg?.type === "openDocumentation") {
        vscode.commands.executeCommand("fmiview.openDocumentation", document.uri);
      }
    });

    try {
      const data = await parseFmu(document.uri.fsPath);
      archiveEntries = new Set(data.zipEntries);
      const variables = data.variables;
      const nonce = getNonce();
      webviewPanel.webview.html = generateWebviewHtml(data, nonce);

      // Send variables in chunks via postMessage to avoid huge inline HTML
      await sendVariablesInChunks(webviewPanel.webview, variables);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      webviewPanel.webview.html = `<!DOCTYPE html><html><body>
        <h2>Failed to open FMU</h2>
        <p>${msg.replace(/</g, "&lt;")}</p>
      </body></html>`;
    }
  }
}

async function sendVariablesInChunks(
  webview: vscode.Webview,
  variables: Variable[],
): Promise<void> {
  const total = variables.length;
  for (let offset = 0; offset < total; offset += CHUNK_SIZE) {
    const chunk = variables.slice(offset, offset + CHUNK_SIZE).map((v) => {
      const shape = resolveShape(v.dimensions, variables);
      return {
      n: v.name,
      vr: v.valueReference,
      t: v.type,
      c: v.causality || "",
      va: v.variability || "",
      s: v.start || "",
      u: v.unit || "",
      ui: v.unitFromType ? 1 : 0,
      dt: v.declaredType || "",
      ini: v.initial || "",
      rg: formatRange(v.min, v.max),
      rgi: v.limitsFromType ? 1 : 0,
      sh: shape.text,
      sht: shape.title,
      d: v.description || "",
      };
    });
    const done = offset + chunk.length >= total;
    webview.postMessage({ type: "variables", chunk, done, total });
    // Yield to event loop between chunks
    if (!done) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }
}

function getNonce(): string {
  const chars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let nonce = "";
  for (let i = 0; i < 32; i++) {
    nonce += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return nonce;
}

const VALIDATION_TIMEOUT_MS = 2 * 60_000;

/** Validates the modelDescription.xml with FMPy (python/validate.py) and posts the problems to the page. */
async function validateFmu(context: vscode.ExtensionContext, fmuPath: string, webview: vscode.Webview): Promise<void> {
  const python = vscode.workspace.getConfiguration("fmiviewer").get<string>("pythonPath") || "python3";
  try {
    const result = await runPython<{ problems: string[]; fmpyVersion: string }>(
      python,
      path.join(context.extensionUri.fsPath, "python", "validate.py"),
      { fmu: fmuPath },
      { timeoutMs: VALIDATION_TIMEOUT_MS, what: "the validation" },
    );
    webview.postMessage({ type: "validation", problems: result.problems, fmpyVersion: result.fmpyVersion });
  } catch (err: unknown) {
    webview.postMessage({ type: "validation", error: err instanceof Error ? err.message : String(err) });
  }
}
