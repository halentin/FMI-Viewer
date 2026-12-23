/**
 * Runs one of the helper scripts in python/ with the configured interpreter: one JSON request on stdin, one stdout line
 * `RESULT:<json>` as the answer (other output of the script, FMPy or the FMU is ignored). No vscode import, so tests
 * can load it (they use node itself as the interpreter).
 */
import * as cp from "node:child_process";

export const RESULT_PREFIX = "RESULT:";

/** The last `RESULT:` line of the output as JSON; throws if there is none or it is not JSON. */
export function parseResult(stdout: string): unknown {
  const line = stdout.split("\n").reverse().find((l) => l.startsWith(RESULT_PREFIX));
  if (!line) throw new Error("no RESULT line");
  return JSON.parse(line.slice(RESULT_PREFIX.length));
}

export function runPython<T = Record<string, unknown>>(
  python: string,
  script: string,
  request: unknown,
  options: { timeoutMs: number; what: string },
): Promise<T> {
  return new Promise((resolve, reject) => {
    const child = cp.spawn(python, [script], { stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`${options.what} did not finish within ${options.timeoutMs / 60_000} minutes`));
    }, options.timeoutMs);
    child.stdout.on("data", (d) => (stdout += String(d)));
    child.stderr.on("data", (d) => (stderr += String(d)));
    child.once("error", (err) => {
      clearTimeout(timer);
      reject(new Error(`could not start ${python}: ${err.message}. Set fmiviewer.pythonPath.`));
    });
    child.once("close", () => {
      clearTimeout(timer);
      let parsed: { error?: string } & T;
      try {
        parsed = parseResult(stdout) as { error?: string } & T;
      } catch (err) {
        const missing = err instanceof Error && err.message === "no RESULT line";
        reject(
          new Error(
            missing
              ? `no result from ${python} (is FMPy installed there?)\n${stderr.trim().slice(-800)}`
              : `unreadable result from ${options.what}: ${err}`,
          ),
        );
        return;
      }
      if (parsed.error) reject(new Error(parsed.error));
      else resolve(parsed);
    });
    child.stdin.end(JSON.stringify(request));
  });
}
