// Helpers for the front door's acceptance tests (docs/specs/front-door.md): reading the repository's own files
// as text, and running a `make` target at the repository's root.

import { execFile } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

export const ROOT = resolve(import.meta.dirname, "..");

/** The text of a file at the repository's root, or a failure naming it when it does not exist. */
export function readRootFile(path: string): string {
  const full = join(ROOT, path);
  if (!existsSync(full)) throw new Error(`${path} does not exist at the repository's root`);
  return readFileSync(full, "utf8");
}

/** The file's lines, without their line endings. */
export function linesOf(text: string): string[] {
  return text.split(/\r?\n/);
}

/** The text with every run of whitespace, line breaks included, made one space. */
export function collapse(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** The one ADR in docs/adr/ whose file name starts with `number`, as `docs/adr/<file>`. */
export function adrPath(number: string): string {
  const matches = readdirSync(join(ROOT, "docs/adr")).filter((name) => name.startsWith(`${number}-`) && name.endsWith(".md"));
  if (matches.length !== 1) throw new Error(`expected one ADR ${number} in docs/adr/, found ${String(matches.length)}`);
  return `docs/adr/${matches[0]!}`;
}

export type MakeRun = { code: number | null; output: string; timedOut: boolean };

/** Runs `make <target>` at the repository's root with the environment as it is, and returns its exit code and output. */
export function make(target: string, timeoutMs: number): Promise<MakeRun> {
  return new Promise((resolvePromise) => {
    execFile(
      "make",
      [target],
      { cwd: ROOT, timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, encoding: "utf8" },
      (error, stdout, stderr) => {
        const output = `${stdout}${stderr}`;
        if (!error) {
          resolvePromise({ code: 0, output, timedOut: false });
          return;
        }
        const timedOut = error.killed === true || error.signal === "SIGTERM";
        const code = typeof error.code === "number" ? error.code : null;
        resolvePromise({ code, output, timedOut });
      },
    );
  });
}

export function showMake(target: string, run: MakeRun): string {
  const how = run.timedOut ? "timed out" : `exited ${String(run.code)}`;
  return `make ${target} ${how}; its output:\n${run.output}`;
}
