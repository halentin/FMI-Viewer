/**
 * The documentation of an FMU (`documentation/` in the archive, usually `index.html` plus images) shown as a static
 * website. The files are read into memory and served from a local HTTP server, so nothing is written to disk and a
 * request cannot reach anything outside of the archive. No vscode import, so tests can load it.
 */
import * as crypto from "node:crypto";
import * as http from "node:http";
import * as yauzl from "yauzl";

export const DOC_DIR = "documentation/";
export const DOC_INDEX = "index.html";
export const MAX_DOC_BYTES = 100 * 1024 * 1024;

export type DocFiles = Map<string, Buffer>;

/** Reads every file below `documentation/` of the FMU. Keys are relative to that folder, e.g. `index.html`. */
export function readDocumentation(fmuPath: string): Promise<DocFiles> {
  return new Promise((resolve, reject) => {
    yauzl.open(fmuPath, { lazyEntries: true }, (err, zip) => {
      if (err || !zip) return reject(err || new Error("Failed to open ZIP"));
      const files: DocFiles = new Map();
      let total = 0;
      const fail = (e: Error) => {
        zip.close();
        reject(e);
      };
      zip.on("error", reject);
      zip.on("end", () => resolve(files));
      zip.on("entry", (entry: yauzl.Entry) => {
        const name = entry.fileName;
        if (!name.startsWith(DOC_DIR) || name.endsWith("/") || name.includes("\\") || name.split("/").includes("..")) {
          return zip.readEntry();
        }
        total += entry.uncompressedSize;
        if (total > MAX_DOC_BYTES) return fail(new Error(`documentation/ is larger than ${MAX_DOC_BYTES / 1024 / 1024} MB`));
        zip.openReadStream(entry, (err2, stream) => {
          if (err2 || !stream) return fail(err2 || new Error("Failed to read " + name));
          const chunks: Buffer[] = [];
          stream.on("data", (c: Buffer) => chunks.push(c));
          stream.on("error", fail);
          stream.on("end", () => {
            files.set(name.slice(DOC_DIR.length), Buffer.concat(chunks));
            zip.readEntry();
          });
        });
      });
      zip.readEntry();
    });
  });
}

const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8",
  htm: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  json: "application/json; charset=utf-8",
  txt: "text/plain; charset=utf-8",
  md: "text/plain; charset=utf-8",
  xml: "application/xml; charset=utf-8",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  ico: "image/x-icon",
  woff: "font/woff",
  woff2: "font/woff2",
  ttf: "font/ttf",
  pdf: "application/pdf",
};

export function contentType(file: string): string {
  const dot = file.lastIndexOf(".");
  return (dot >= 0 && TYPES[file.slice(dot + 1).toLowerCase()]) || "application/octet-stream";
}

/** Serves documentation sites on 127.0.0.1 under `/<random token>/`. One server for all FMUs. */
export class DocumentationServer {
  private server?: http.Server;
  private starting?: Promise<number>;
  private readonly sites = new Map<string, DocFiles>();

  /** Registers the files as a new site and returns the URL of its index.html. */
  async serve(files: DocFiles): Promise<string> {
    const port = await this.listen();
    const token = crypto.randomBytes(12).toString("hex");
    this.sites.set(token, files);
    return `http://127.0.0.1:${port}/${token}/${DOC_INDEX}`;
  }

  dispose(): void {
    this.server?.close();
    this.server = undefined;
    this.starting = undefined;
    this.sites.clear();
  }

  private listen(): Promise<number> {
    if (!this.starting) {
      this.starting = new Promise<number>((resolve, reject) => {
        const server = http.createServer((req, res) => this.handle(req, res));
        server.on("error", reject);
        server.listen(0, "127.0.0.1", () => {
          this.server = server;
          resolve((server.address() as { port: number }).port);
        });
      });
      this.starting.catch(() => (this.starting = undefined));
    }
    return this.starting;
  }

  private handle(req: http.IncomingMessage, res: http.ServerResponse): void {
    const reply = (status: number, body: string | Buffer = "", headers: http.OutgoingHttpHeaders = {}) => {
      res.writeHead(status, { "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store", ...headers });
      res.end(req.method === "HEAD" ? undefined : body);
    };
    if (req.method !== "GET" && req.method !== "HEAD") return reply(405, "Method not allowed", { Allow: "GET, HEAD" });

    // Only the loopback names are accepted as Host (the port may differ behind a port forward). This stops DNS
    // rebinding, where a web page in a browser reaches the server under its own host name.
    const host = (req.headers.host || "").replace(/:\d+$/, "").toLowerCase();
    if (host !== "127.0.0.1" && host !== "localhost") return reply(403, "Forbidden");

    let segments: string[];
    try {
      segments = new URL(req.url || "/", "http://127.0.0.1").pathname.split("/").slice(1).map(decodeURIComponent);
    } catch {
      return reply(400, "Bad request");
    }
    const [token, ...rest] = segments;
    const files = this.sites.get(token);
    if (!files) return reply(404, "Not found");
    const name = rest.join("/") || DOC_INDEX;
    const data = files.get(name) ?? files.get(name.replace(/\/$/, "/" + DOC_INDEX));
    if (!data) return reply(404, "Not found");
    reply(200, data, { "Content-Type": contentType(name), "Content-Length": data.length });
  }
}
