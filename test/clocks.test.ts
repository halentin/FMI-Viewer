import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import * as path from "node:path";
import { buildClocks, clockAttributes, formatInterval, formatShift, parseClockRefs } from "../src/clocks";
import { parseFmu } from "../src/fmuParser";
import { generateWebviewHtml } from "../src/webview";

const FIXTURES = path.join(__dirname, "..", "test", "fixtures");
const fmu = (version: string, name: string) => path.join(FIXTURES, version, `${name}.fmu`);

describe("clock helpers", () => {
  it("parses the clocks attribute and the clock attributes", () => {
    assert.deepEqual(parseClockRefs("1001  1002 1003"), ["1001", "1002", "1003"]);
    assert.equal(parseClockRefs(""), undefined);
    assert.equal(parseClockRefs(undefined), undefined);
    assert.deepEqual(clockAttributes({ name: "c", intervalVariability: "tunable", priority: "2", other: "x", resolution: "" }), {
      intervalVariability: "tunable",
      priority: "2",
    });
  });

  it("formats interval and shift as decimal or counter/resolution", () => {
    assert.equal(formatInterval({ intervalDecimal: "0.5" }), "0.5");
    assert.equal(formatInterval({ intervalCounter: "3", resolution: "1000" }), "3/1000");
    assert.equal(formatInterval({ intervalCounter: "3" }), "3");
    assert.equal(formatInterval({ intervalVariability: "triggered" }), "");
    assert.equal(formatShift({ shiftDecimal: "0.1" }), "0.1");
    assert.equal(formatShift({ shiftCounter: "1", resolution: "10" }), "1/10");
  });

  it("assigns the variables to their clocks and names unknown clocks vr<N>", () => {
    const clocks = buildClocks([
      { name: "c1", valueReference: "1", type: "Clock", causality: "input" },
      { name: "c2", valueReference: "2", type: "Clock", causality: "output", clocks: ["1", "9"] },
      { name: "a", valueReference: "3", type: "Int32", causality: "output", clocks: ["1"] },
      { name: "b", valueReference: "4", type: "Int32", causality: "input" },
    ]);
    assert.deepEqual(clocks.map((c) => c.name), ["c1", "c2"]);
    assert.deepEqual(clocks[0].members, [{ name: "a", causality: "output" }]);
    assert.deepEqual(clocks[1].relatedClocks, ["c1", "vr9"]);
    assert.deepEqual(clocks[1].members, []);
  });
});

describe("Clocks.fmu (FMI 3.0 Reference FMU)", () => {
  it("has 4 clocks with their attributes and clocked variables", async () => {
    const data = await parseFmu(fmu("3.0", "Clocks"));
    const clocks = buildClocks(data.variables);
    assert.deepEqual(clocks.map((c) => [c.name, c.valueReference, c.causality]), [
      ["inClock1", "1001", "input"],
      ["inClock2", "1002", "input"],
      ["inClock3", "1003", "input"],
      ["outClock", "1005", "output"],
    ]);
    assert.deepEqual(clocks[0].attributes, { intervalVariability: "constant", intervalDecimal: "1.0", priority: "0" });
    assert.equal(formatInterval(clocks[0].attributes), "1.0");
    assert.equal(clocks[2].attributes.intervalVariability, "countdown");
    assert.deepEqual(clocks[0].members.map((m) => m.name), ["inClock1Ticks", "totalInClockTicks"]);
    assert.deepEqual(clocks[1].members.map((m) => m.name), ["inClock2Ticks", "totalInClockTicks", "result2"]);
    assert.deepEqual(clocks[2].relatedClocks, ["inClock1"]);
    assert.deepEqual(clocks[3].relatedClocks, ["inClock1", "inClock2", "inClock3"]);
  });

  it("shows the Clocks section; FMUs without clocks have none", async () => {
    const html = generateWebviewHtml(await parseFmu(fmu("3.0", "Clocks")), "n");
    assert.match(html, /Clocks \(4\)/);
    assert.ok(html.includes("countdown"));
    assert.doesNotMatch(generateWebviewHtml(await parseFmu(fmu("3.0", "Dahlquist")), "n"), /Clocks \(/);
  });
});
