// AC95: The packed `package/package.json` has `name` `@flight/core`, `version` `<version>` from the tag, `type`
// `module`, `private` true, `dependencies` exactly `{"zod": "4.6.7"}`, no `engines` and no `scripts`; every `.js` file
// under `package/dist/` imports only relative `.js` paths and `zod`; and with the tarball extracted as
// `node_modules/@flight/core` beside zod 4.6.7, plain Node's `import("@flight/core")` gives the functions `ask`, `retro`,
// `propose`, `prepareAnswers` and `costUsd`, and `import.meta.resolve("@flight/core/prompts/ask.md")` gives the packed
// `prompts/ask.md`.

import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { PACK_LIMIT_MS, extract, filesUnder, git, packCore, repoCopy, run, show } from "./pack-support.ts";
import { ROOT, tempDir } from "./support.ts";

const LIMIT = { timeout: 2 * PACK_LIMIT_MS };

/** Packs the copy tagged v3.14.15 and returns the extracted folder (its files under `package/`). */
function packed(): string {
  const repo = repoCopy();
  git(repo, "tag", "v3.14.15");
  const ran = packCore(repo);
  assert.equal(ran.code, 0, show("make pack-core", ran));
  return extract(join(repo, "dist", "core", "flight-core-3.14.15.tgz"));
}

test("AC95 the packed package.json names @flight/core at the tag's version, a private module needing only zod 4.6.7, with no engines or scripts", LIMIT, async () => {
  const manifest = JSON.parse(readFileSync(join(packed(), "package", "package.json"), "utf8")) as Record<string, unknown>;
  assert.equal(manifest.name, "@flight/core");
  assert.equal(manifest.version, "3.14.15");
  assert.equal(manifest.type, "module");
  assert.equal(manifest.private, true);
  assert.deepEqual(manifest.dependencies, { zod: "4.6.7" });
  assert.ok(!("engines" in manifest), `the packed package.json has engines: ${JSON.stringify(manifest.engines)}`);
  assert.ok(!("scripts" in manifest), `the packed package.json has scripts: ${JSON.stringify(manifest.scripts)}`);
});

/** Every module a JavaScript file names: in `import ... from`, `export ... from`, a bare `import "x"`, and `import("x")`. */
function specifiers(source: string): string[] {
  const found: string[] = [];
  const patterns = [/\bfrom\s*(["'])([^"']+)\1/g, /\bimport\s*(["'])([^"']+)\1/g, /\bimport\s*\(\s*(["'])([^"']+)\1\s*\)/g];
  for (const pattern of patterns) for (const m of source.matchAll(pattern)) found.push(m[2]!);
  return found;
}

test("AC95 every .js file under package/dist/ imports only relative .js paths and zod", LIMIT, async () => {
  const dist = join(packed(), "package", "dist");
  const js = filesUnder(dist).filter((f) => f.endsWith(".js"));
  assert.ok(js.length > 0, "package/dist/ holds no .js file");
  for (const file of js) {
    const source = readFileSync(join(dist, file), "utf8");
    assert.ok(!/\brequire\s*\(/.test(source), `${file} calls require()`);
    for (const spec of specifiers(source)) {
      const relativeJs = (spec.startsWith("./") || spec.startsWith("../")) && spec.endsWith(".js");
      assert.ok(relativeJs || spec === "zod", `${file} imports "${spec}", which is neither a relative .js path nor zod`);
    }
  }
});

test("AC95 extracted as node_modules/@flight/core beside zod 4.6.7, plain Node imports its functions and resolves its prompts", LIMIT, async () => {
  const dir = packed();
  const site = tempDir();
  const modules = join(site, "node_modules");
  mkdirSync(join(modules, "@flight"), { recursive: true });
  cpSync(join(dir, "package"), join(modules, "@flight", "core"), { recursive: true });
  const zod = join(ROOT, "node_modules", "zod");
  const zodVersion = (JSON.parse(readFileSync(join(zod, "package.json"), "utf8")) as { version?: unknown }).version;
  assert.equal(zodVersion, "4.6.7", "this repository's node_modules/zod is not 4.6.7");
  symlinkSync(zod, join(modules, "zod"));
  writeFileSync(join(site, "package.json"), JSON.stringify({ name: "site", private: true, type: "module" }));
  writeFileSync(
    join(site, "check.mjs"),
    [
      'const core = await import("@flight/core");',
      'const names = ["ask", "retro", "propose", "prepareAnswers", "costUsd"];',
      "const types = Object.fromEntries(names.map((n) => [n, typeof core[n]]));",
      'const prompt = import.meta.resolve("@flight/core/prompts/ask.md");',
      "console.log(JSON.stringify({ types, prompt }));",
      "",
    ].join("\n"),
  );
  const ran = run(process.execPath, ["check.mjs"], site);
  assert.equal(ran.code, 0, show("node check.mjs", ran));
  const out = JSON.parse(ran.stdout.trim().split("\n").at(-1) ?? "") as { types: Record<string, string>; prompt: string };
  for (const name of ["ask", "retro", "propose", "prepareAnswers", "costUsd"]) {
    assert.equal(out.types[name], "function", `import("@flight/core").${name} is ${String(out.types[name])}, not a function`);
  }
  const packedPrompt = join(modules, "@flight", "core", "prompts", "ask.md");
  assert.equal(realpathSync(fileURLToPath(out.prompt)), realpathSync(packedPrompt), `import.meta.resolve gave ${out.prompt}`);
  assert.ok(readFileSync(fileURLToPath(out.prompt)).equals(readFileSync(join(dir, "package", "prompts", "ask.md"))), "the resolved prompt is not the packed prompts/ask.md");
});
