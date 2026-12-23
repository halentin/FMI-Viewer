import { describe, it, before, after } from "node:test";
import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { parseResult, runPython } from "../src/pythonBridge";
import { parseFmu } from "../src/fmuParser";
import { generateWebviewHtml } from "../src/webview";

const FIXTURES = path.join(__dirname, "..", "test", "fixtures");

describe("parseResult", () => {
  it("takes the last RESULT line and ignores other output", () => {
    assert.deepEqual(parseResult('log line\nRESULT:{"a":1}\nRESULT:{"a":2}\nmore log\n'), { a: 2 });
  });
  it("throws without a RESULT line and for broken JSON", () => {
    assert.throws(() => parseResult("nothing here"), /no RESULT line/);
    assert.throws(() => parseResult("RESULT:{broken"));
  });
});

// node itself is the interpreter, so the tests need no Python
describe("runPython", () => {
  let dir: string;
  const script = (name: string, body: string) => {
    const file = path.join(dir, name);
    fs.writeFileSync(file, body);
    return file;
  };
  const options = { timeoutMs: 20_000, what: "the test" };
  before(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "fmiviewer-bridge-"));
  });
  after(() => fs.rmSync(dir, { recursive: true, force: true }));

  it("sends the request on stdin and returns the RESULT of the script", async () => {
    const file = script(
      "echo.js",
      'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{console.log("noise");console.log("RESULT:"+JSON.stringify({got:JSON.parse(s)}));});',
    );
    assert.deepEqual(await runPython(process.execPath, file, { fmu: "a.fmu" }, options), { got: { fmu: "a.fmu" } });
  });

  it("rejects with the error of the script", async () => {
    const file = script("error.js", 'console.log("RESULT:"+JSON.stringify({error:"FMU not found"}));');
    await assert.rejects(runPython(process.execPath, file, {}, options), /FMU not found/);
  });

  it("rejects with a hint if there is no RESULT line", async () => {
    const file = script("silent.js", 'console.error("Traceback: no module named fmpy");');
    await assert.rejects(runPython(process.execPath, file, {}, options), /no result from .*is FMPy installed there\?[\s\S]*no module named fmpy/);
  });

  it("rejects if the interpreter cannot be started", async () => {
    await assert.rejects(runPython("/nonexistent/python", "x.py", {}, options), /could not start .*fmiviewer\.pythonPath/);
  });

  it("kills a script that runs too long", async () => {
    const file = script("slow.js", "setTimeout(()=>{},60000);");
    await assert.rejects(runPython(process.execPath, file, {}, { timeoutMs: 300, what: "the validation" }), /the validation did not finish/);
  });
});

describe("page", () => {
  it("has a Validate button and a hidden Validation section", async () => {
    const html = generateWebviewHtml(await parseFmu(path.join(FIXTURES, "3.0", "Dahlquist.fmu")), "n");
    assert.match(html, /<button id="validate"/);
    assert.match(html, /id="validationSection" hidden/);
    assert.ok(html.includes("type: 'validate'"));
    assert.ok(html.includes("msg.type === 'validation'"));
  });
});
