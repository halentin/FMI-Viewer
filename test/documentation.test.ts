import { describe, it, after } from "node:test";
import * as assert from "node:assert/strict";
import * as http from "node:http";
import * as path from "node:path";
import { DocumentationServer, contentType, readDocumentation } from "../src/documentation";

const FIXTURES = path.join(__dirname, "..", "test", "fixtures");

function get(
  url: string,
  options: http.RequestOptions = {},
): Promise<{ status: number; type?: string; body: string }> {
  return new Promise((resolve, reject) => {
    http
      .get(url, options, (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () =>
          resolve({ status: res.statusCode!, type: res.headers["content-type"], body: Buffer.concat(chunks).toString() }),
        );
      })
      .on("error", reject);
  });
}

describe("readDocumentation", () => {
  it("reads index.html and result.svg of a Reference FMU relative to documentation/", async () => {
    const files = await readDocumentation(path.join(FIXTURES, "3.0", "Resource.fmu"));
    assert.deepEqual([...files.keys()].sort(), ["index.html", "result.svg"]);
    assert.match(files.get("index.html")!.toString(), /<html/i);
    assert.match(files.get("result.svg")!.toString(), /^<svg/);
  });

  it("is empty for an FMU without documentation/", async () => {
    const files = await readDocumentation(path.join(FIXTURES, "3.0", "Clocks.fmu"));
    assert.equal(files.size, 0);
  });
});

describe("contentType", () => {
  it("maps the usual website files", () => {
    assert.equal(contentType("index.html"), "text/html; charset=utf-8");
    assert.equal(contentType("a/b.CSS"), "text/css; charset=utf-8");
    assert.equal(contentType("x.svg"), "image/svg+xml");
    assert.equal(contentType("x.png"), "image/png");
    assert.equal(contentType("x.bin"), "application/octet-stream");
    assert.equal(contentType("noext"), "application/octet-stream");
  });
});

describe("DocumentationServer", () => {
  const server = new DocumentationServer();
  after(() => server.dispose());

  it("serves index.html, other files and sub folders from memory under a token path", async () => {
    const url = await server.serve(
      new Map([
        ["index.html", Buffer.from("<html>home</html>")],
        ["result.svg", Buffer.from("<svg/>")],
        ["sub/page.html", Buffer.from("<p>sub</p>")],
      ]),
    );
    assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/[0-9a-f]{24}\/index\.html$/);
    const base = url.slice(0, -"index.html".length);

    const index = await get(url);
    assert.equal(index.status, 200);
    assert.equal(index.type, "text/html; charset=utf-8");
    assert.equal(index.body, "<html>home</html>");
    assert.equal((await get(base)).body, "<html>home</html>"); // folder URL = index.html

    const svg = await get(base + "result.svg");
    assert.equal(svg.status, 200);
    assert.equal(svg.type, "image/svg+xml");
    assert.equal((await get(base + "sub/page.html")).body, "<p>sub</p>");
  });

  it("answers 404 for missing files, unknown tokens and path traversal", async () => {
    const url = await server.serve(new Map([["index.html", Buffer.from("x")]]));
    const base = url.slice(0, -"index.html".length);
    assert.equal((await get(base + "missing.html")).status, 404);
    assert.equal((await get(base + "../index.html")).status, 404);
    assert.equal((await get(base + "%2e%2e/index.html")).status, 404);
    assert.equal((await get(base.replace(/[0-9a-f]{24}/, "0".repeat(24)) + "index.html")).status, 404);
    assert.equal((await get(base + "%zz")).status, 400);
  });

  it("rejects other Host names (DNS rebinding) but accepts localhost on any port", async () => {
    const url = await server.serve(new Map([["index.html", Buffer.from("x")]]));
    assert.equal((await get(url, { headers: { Host: "evil.example" } })).status, 403);
    assert.equal((await get(url, { headers: { Host: "localhost:1" } })).status, 200);
  });

  it("answers only GET and HEAD", async () => {
    const url = await server.serve(new Map([["index.html", Buffer.from("x")]]));
    const status = await new Promise<number>((resolve, reject) => {
      const req = http.request(url, { method: "POST" }, (res) => {
        res.resume();
        resolve(res.statusCode!);
      });
      req.on("error", reject);
      req.end();
    });
    assert.equal(status, 405);
  });
});
