import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import * as path from "node:path";
import { parseFmu } from "../src/fmuParser";
import { MAX_IMAGE_BYTES, pickImageEntries, toImage } from "../src/images";

const FIXTURES = path.join(__dirname, "..", "test", "fixtures");

describe("pickImageEntries", () => {
  it("takes images from documentation/, terminalsAndIcons/ and model.png only", () => {
    const entries = [
      "modelDescription.xml",
      "model.png",
      "documentation/",
      "documentation/index.html",
      "documentation/result.svg",
      "terminalsAndIcons/icon.png",
      "sources/logo.png",
      "binaries/x86_64-linux/a.png",
    ];
    assert.deepEqual(pickImageEntries(entries), [
      "documentation/result.svg",
      "model.png",
      "terminalsAndIcons/icon.png",
    ]);
  });

  it("shows only the SVG if the PNG of the same name exists too", () => {
    const entries = [
      "terminalsAndIcons/icon.png",
      "terminalsAndIcons/icon.svg",
      "documentation/diagram.png",
      "documentation/diagram.svg",
      "documentation/other.png",
    ];
    assert.deepEqual(pickImageEntries(entries), [
      "documentation/diagram.svg",
      "documentation/other.png",
      "terminalsAndIcons/icon.svg",
    ]);
  });

  it("matches the extension case-insensitively and ignores other types", () => {
    assert.deepEqual(pickImageEntries(["documentation/A.PNG", "documentation/b.pdf", "documentation/c.txt"]), [
      "documentation/A.PNG",
    ]);
  });
});

describe("toImage", () => {
  it("builds a data URI with the MIME type from the extension", () => {
    const im = toImage("documentation/x.svg", Buffer.from("<svg/>"));
    assert.equal(im?.dataUri, "data:image/svg+xml;base64," + Buffer.from("<svg/>").toString("base64"));
  });

  it("rejects empty and oversized files", () => {
    assert.equal(toImage("a/x.png", Buffer.alloc(0)), null);
    assert.equal(toImage("documentation/x.png", Buffer.alloc(MAX_IMAGE_BYTES + 1)), null);
  });
});

describe("parseFmu images", () => {
  it("reads documentation/result.svg of a Reference FMU", async () => {
    const data = await parseFmu(path.join(FIXTURES, "3.0", "BouncingBall.fmu"));
    assert.deepEqual(data.images.map((i) => i.path), ["documentation/result.svg"]);
    assert.ok(data.images[0].dataUri.startsWith("data:image/svg+xml;base64,"));
  });

  it("has no images if the FMU ships none", async () => {
    const data = await parseFmu(path.join(FIXTURES, "3.0", "Clocks.fmu"));
    assert.deepEqual(data.images, []);
  });
});
