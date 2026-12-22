import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import * as path from "node:path";
import { parseFmu } from "../src/fmuParser";
import { MAX_IMAGE_BYTES, imageGroup, pickImageEntries, toImage } from "../src/images";

const FIXTURES = path.join(__dirname, "..", "test", "fixtures");

describe("pickImageEntries", () => {
  it("takes every image file (png, svg, jpg, jpeg, gif, webp, bmp, ico) of the archive, wherever it is", () => {
    const entries = [
      "modelDescription.xml",
      "model.png",
      "documentation/",
      "documentation/index.html",
      "documentation/result.svg",
      "terminalsAndIcons/icon.png",
      "sources/logo.png",
      "binaries/x86_64-linux/a.png",
      "resources/b.jpeg",
      "resources/c.gif",
      "resources/d.webp",
      "resources/e.bmp",
      "resources/f.ico",
    ];
    assert.deepEqual(pickImageEntries(entries), [
      "binaries/x86_64-linux/a.png",
      "documentation/result.svg",
      "model.png",
      "resources/b.jpeg",
      "resources/c.gif",
      "resources/d.webp",
      "resources/e.bmp",
      "resources/f.ico",
      "sources/logo.png",
      "terminalsAndIcons/icon.png",
    ]);
  });

  it("keeps a PNG and an SVG of the same name", () => {
    const entries = [
      "terminalsAndIcons/icon.png",
      "terminalsAndIcons/icon.svg",
      "documentation/diagram.png",
      "documentation/diagram.svg",
    ];
    assert.deepEqual(pickImageEntries(entries), [
      "documentation/diagram.png",
      "documentation/diagram.svg",
      "terminalsAndIcons/icon.png",
      "terminalsAndIcons/icon.svg",
    ]);
  });

  it("matches the extension case-insensitively and ignores other types", () => {
    assert.deepEqual(pickImageEntries(["documentation/A.PNG", "documentation/b.pdf", "documentation/c.txt"]), [
      "documentation/A.PNG",
    ]);
  });
});

describe("imageGroup", () => {
  it("terminalsAndIcons/ and model.png are the icon, documentation/ is documentation, the rest is other", () => {
    assert.equal(imageGroup("terminalsAndIcons/icon.svg"), "icon");
    assert.equal(imageGroup("model.png"), "icon");
    assert.equal(imageGroup("documentation/diagram.png"), "documentation");
    assert.equal(imageGroup("documentation/sub/x.svg"), "documentation");
    assert.equal(imageGroup("resources/logo.png"), "other");
    assert.equal(imageGroup("sub/model.png"), "other");
    assert.equal(imageGroup("documentationX/a.png"), "other");
  });
});

describe("toImage", () => {
  it("builds a data URI with the MIME type from the extension", () => {
    const im = toImage("documentation/x.svg", Buffer.from("<svg/>"));
    assert.equal(im?.dataUri, "data:image/svg+xml;base64," + Buffer.from("<svg/>").toString("base64"));
    assert.equal(im?.group, "documentation");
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
    assert.equal(data.images[0].group, "documentation");
    assert.ok(data.images[0].dataUri.startsWith("data:image/svg+xml;base64,"));
  });

  it("has no images if the FMU ships none", async () => {
    const data = await parseFmu(path.join(FIXTURES, "3.0", "Clocks.fmu"));
    assert.deepEqual(data.images, []);
  });

  it("shows the example images of test/fmus/ExampleImages.fmu in all three groups, every format", async () => {
    const data = await parseFmu(path.join(__dirname, "..", "test", "fmus", "ExampleImages.fmu"));
    assert.deepEqual(
      data.images.map((i) => `${i.group}:${i.path}`),
      [
        "documentation:documentation/example.gif",
        "documentation:documentation/example.jpeg",
        "documentation:documentation/example.jpg",
        "documentation:documentation/example.png",
        "documentation:documentation/example.svg",
        "other:resources/example.gif",
        "other:resources/example.png",
        "icon:terminalsAndIcons/icon.png",
        "icon:terminalsAndIcons/icon.svg",
      ],
    );
    const mimes = new Set(data.images.map((i) => i.dataUri.slice(5, i.dataUri.indexOf(";"))));
    assert.deepEqual([...mimes].sort(), ["image/gif", "image/jpeg", "image/png", "image/svg+xml"]);
  });
});
