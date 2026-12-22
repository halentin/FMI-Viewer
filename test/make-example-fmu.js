// Builds test/fmus/ExampleImages.fmu: a minimal FMI 3.0 FMU without binaries that carries the example images from
// test/images in all three viewer groups. Run: node test/make-example-fmu.js
// The zip is written by hand (stored, no compression) so no zip tool or dependency is needed.
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const images = path.join(__dirname, "images");
const out = path.join(__dirname, "fmus", "ExampleImages.fmu");
const img = (name) => fs.readFileSync(path.join(images, name));

const modelDescription = `<?xml version="1.0" encoding="UTF-8"?>
<fmiModelDescription fmiVersion="3.0" modelName="ExampleImages"
    instantiationToken="{5d0e7a38-2c41-4f5b-8a6e-0b1d9c3f7e24}"
    description="No model, only example images for the FMI Viewer image section">
  <CoSimulation modelIdentifier="ExampleImages"/>
  <ModelVariables>
    <Float64 name="time" valueReference="0" causality="independent" variability="continuous"/>
  </ModelVariables>
  <ModelStructure/>
</fmiModelDescription>
`;

const files = [["modelDescription.xml", Buffer.from(modelDescription)]];
for (const ext of ["png", "jpg", "jpeg", "gif", "svg"]) files.push([`documentation/example.${ext}`, img(`example.${ext}`)]);
files.push(["terminalsAndIcons/icon.png", img("example.png")], ["terminalsAndIcons/icon.svg", img("example.svg")]);
files.push(["resources/example.png", img("example.png")], ["resources/example.gif", img("example.gif")]);

const local = [];
const central = [];
let offset = 0;
for (const [name, data] of files) {
  const nameBuf = Buffer.from(name);
  const crc = zlib.crc32(data);
  const header = Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50, 0);
  header.writeUInt16LE(20, 4); // version needed
  header.writeUInt16LE(0x0800, 6); // UTF-8 names
  header.writeUInt16LE(0, 8); // stored
  header.writeUInt16LE(0, 10); // fixed time/date (1980-01-01 00:00) keeps the archive reproducible
  header.writeUInt16LE(0x0021, 12);
  header.writeUInt32LE(crc, 14);
  header.writeUInt32LE(data.length, 18);
  header.writeUInt32LE(data.length, 22);
  header.writeUInt16LE(nameBuf.length, 26);
  local.push(header, nameBuf, data);

  const entry = Buffer.alloc(46);
  entry.writeUInt32LE(0x02014b50, 0);
  entry.writeUInt16LE(20, 4);
  entry.writeUInt16LE(20, 6);
  entry.writeUInt16LE(0x0800, 8);
  entry.writeUInt16LE(0, 10);
  entry.writeUInt16LE(0, 12);
  entry.writeUInt16LE(0x0021, 14);
  entry.writeUInt32LE(crc, 16);
  entry.writeUInt32LE(data.length, 20);
  entry.writeUInt32LE(data.length, 24);
  entry.writeUInt16LE(nameBuf.length, 28);
  entry.writeUInt32LE(offset, 42);
  central.push(entry, nameBuf);
  offset += header.length + nameBuf.length + data.length;
}
const centralSize = central.reduce((n, b) => n + b.length, 0);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(files.length, 8);
end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(centralSize, 12);
end.writeUInt32LE(offset, 16);

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, Buffer.concat([...local, ...central, end]));
console.log(`${out}: ${files.length} files`);
