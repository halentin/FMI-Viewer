import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import * as path from "node:path";
import { decodeFile, formatSize, isViewablePath, listViewableFiles, readArchiveFile } from "../src/archiveFiles";
import { parseFmu } from "../src/fmuParser";
import { generateWebviewHtml } from "../src/webview";

const FIXTURES = path.join(__dirname, "..", "test", "fixtures");
const fmu = (version: string, name: string) => path.join(FIXTURES, version, `${name}.fmu`);

describe("isViewablePath", () => {
  it("accepts files below sources/ and resources/ only", () => {
    assert.equal(isViewablePath("sources/model.c"), true);
    assert.equal(isViewablePath("resources/sub/y.txt"), true);
    assert.equal(isViewablePath("sources/"), false);
    assert.equal(isViewablePath("modelDescription.xml"), false);
    assert.equal(isViewablePath("binaries/x86_64-linux/a.so"), false);
    assert.equal(isViewablePath("documentation/index.html"), false);
    assert.equal(isViewablePath("sourcesX/a.c"), false);
  });
  it("rejects .. and backslashes", () => {
    assert.equal(isViewablePath("sources/../modelDescription.xml"), false);
    assert.equal(isViewablePath("resources/..\\x"), false);
  });
});

describe("listViewableFiles and formatSize", () => {
  it("groups, sorts and adds the sizes", () => {
    const files = listViewableFiles(
      ["modelDescription.xml", "sources/", "sources/b.c", "sources/a.h", "resources/y.txt", "binaries/x/a.so"],
      { "sources/b.c": 1500, "sources/a.h": 10, "resources/y.txt": 72 },
    );
    assert.deepEqual(files.sources, [{ path: "sources/a.h", size: 10 }, { path: "sources/b.c", size: 1500 }]);
    assert.deepEqual(files.resources, [{ path: "resources/y.txt", size: 72 }]);
  });
  it("writes sizes as B, kB and MB", () => {
    assert.deepEqual([formatSize(0), formatSize(999), formatSize(17400), formatSize(2_500_000)], ["0 B", "999 B", "17.4 kB", "2.5 MB"]);
  });
});

describe("readArchiveFile", () => {
  it("reads a resource and a source file of a Reference FMU", async () => {
    const y = await readArchiveFile(fmu("3.0", "Resource"), "resources/y.txt");
    assert.ok(y.length > 0);
    const model = decodeFile(await readArchiveFile(fmu("3.0", "BouncingBall"), "sources/model.c"), "sources/model.c");
    assert.match(model, /#include/);
  });
  it("rejects files outside of sources/ and resources/, missing files and non-zip files", async () => {
    await assert.rejects(readArchiveFile(fmu("3.0", "Resource"), "modelDescription.xml"), /not in sources/);
    await assert.rejects(readArchiveFile(fmu("3.0", "Resource"), "documentation/index.html"), /not in sources/);
    await assert.rejects(readArchiveFile(fmu("3.0", "Resource"), "sources/../modelDescription.xml"), /not in sources/);
    await assert.rejects(readArchiveFile(fmu("3.0", "Resource"), "sources/missing.c"), /not found/);
    await assert.rejects(readArchiveFile(__filename, "sources/a.c"));
  });
});

describe("decodeFile", () => {
  it("decodes text and replaces binary content by a note", () => {
    assert.equal(decodeFile(Buffer.from("int x;\n"), "sources/a.c"), "int x;\n");
    const note = decodeFile(Buffer.from([0x7f, 0x45, 0x00, 0x01]), "resources/a.bin");
    assert.match(note, /binary file of 4 B/);
  });
});

describe("page", () => {
  it("lists the source files and resources of Resource.fmu with links", async () => {
    const data = await parseFmu(fmu("3.0", "Resource"));
    assert.equal(data.zipEntrySizes["resources/y.txt"], (await readArchiveFile(fmu("3.0", "Resource"), "resources/y.txt")).length);
    const html = generateWebviewHtml(data, "n");
    assert.match(html, /Source Files \(7\)/);
    assert.match(html, /Resources \(1\)/);
    assert.ok(html.includes('data-path="sources/model.c"'));
    assert.ok(html.includes('data-path="resources/y.txt"'));
  });
  it("has neither section for an FMU without those folders", async () => {
    const html = generateWebviewHtml(await parseFmu(fmu("3.0", "Clocks")), "n");
    assert.doesNotMatch(html, /Resources \(/);
  });
});
