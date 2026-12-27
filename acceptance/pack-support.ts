// Helpers for the `make pack-core` acceptance tests (docs/specs/live-questions.md, AC94 to AC96): a temporary git
// repository holding a copy of this repository's files (without .git, node_modules or dist), committed and tagged by
// the test, with a link to this repository's node_modules that git is told to ignore; running `make pack-core` in it;
// and listing and extracting the tarball with `tar`.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, statSync, symlinkSync, appendFileSync } from "node:fs";
import { basename, join, relative } from "node:path";

import { ROOT, tempDir } from "./support.ts";

/** Never copied: git's own data, the installed packages, built output, other changes' worktrees, and the factory's own cache,
 * which git ignores and whose npm logs come and go while the tests run. */
const SKIP = new Set([".git", "node_modules", "dist", ".worktrees", ".factory-cache"]);

/** The longest a `make pack-core` may take: a tsc run over the core and an npm pack, with a wide margin. */
export const PACK_LIMIT_MS = 180_000;

export type Ran = { readonly code: number | null; readonly stdout: string; readonly stderr: string };

export function show(what: string, run: Ran): string {
  return `${what}: exit ${String(run.code)}\n--- stdout ---\n${run.stdout}\n--- stderr ---\n${run.stderr}`;
}

/** Runs `file args` in `cwd`, and fails the test if it could not be started or ran out of time. */
export function run(file: string, args: readonly string[], cwd: string, timeout = 60_000): Ran {
  const result = spawnSync(file, args, {
    cwd,
    encoding: "utf8",
    timeout,
    env: {
      ...process.env,
      // The temporary repository's commits and tags, with nothing from the owner's git setup that could ask or sign.
      GIT_AUTHOR_NAME: "Acceptance Test",
      GIT_AUTHOR_EMAIL: "acceptance@example.invalid",
      GIT_COMMITTER_NAME: "Acceptance Test",
      GIT_COMMITTER_EMAIL: "acceptance@example.invalid",
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_TERMINAL_PROMPT: "0",
    },
  });
  assert.ok(!result.error, `${file} ${args.join(" ")} could not run: ${String(result.error)}`);
  return { code: result.status, stdout: result.stdout, stderr: result.stderr };
}

/** Runs git in `repo` and fails the test if it fails. */
export function git(repo: string, ...args: string[]): string {
  const ran = run("git", ["-c", "commit.gpgsign=false", "-c", "tag.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...args], repo);
  assert.equal(ran.code, 0, show(`git ${args.join(" ")}`, ran));
  return ran.stdout;
}

/**
 * A new git repository holding this repository's files, committed once, untagged, with `node_modules` a link to
 * this repository's, listed in `.git/info/exclude`. File times are kept, so make sees the installed packages as
 * up to date with package-lock.json.
 */
export function repoCopy(): string {
  const repo = join(tempDir(), "flight-recorder");
  mkdirSync(repo);
  for (const name of readdirSync(ROOT)) {
    if (SKIP.has(name)) continue;
    cpSync(join(ROOT, name), join(repo, name), {
      recursive: true,
      preserveTimestamps: true,
      verbatimSymlinks: true,
      filter: (src) => !SKIP.has(basename(src)),
    });
  }
  const modules = join(ROOT, "node_modules");
  assert.ok(existsSync(join(modules, ".package-lock.json")), "this repository's packages are not installed; run make setup");
  symlinkSync(modules, join(repo, "node_modules"));
  git(repo, "init", "--quiet", "--initial-branch=main");
  appendFileSync(join(repo, ".git", "info", "exclude"), "\n/node_modules\n");
  git(repo, "add", "--all");
  git(repo, "commit", "--quiet", "--no-verify", "--message", "acceptance: a copy of flight-recorder");
  return repo;
}

/**
 * Runs `make pack-core` in `repo`. `-o node_modules/.package-lock.json` tells make the installed packages are up to
 * date whatever their times, so it never runs `npm ci` through the link into this repository's node_modules.
 */
export function packCore(repo: string): Ran {
  return run("make", ["-o", "node_modules/.package-lock.json", "pack-core"], repo, PACK_LIMIT_MS);
}

/** Every file under `dir`, as paths relative to it, sorted. */
export function filesUnder(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  const walk = (at: string) => {
    for (const name of readdirSync(at)) {
      const path = join(at, name);
      if (statSync(path).isDirectory()) walk(path);
      else out.push(relative(dir, path));
    }
  };
  walk(dir);
  return out.sort();
}

/** The tarball's entries, files only, sorted. */
export function tarList(tarball: string): string[] {
  const ran = run("tar", ["-tzf", tarball], ".");
  assert.equal(ran.code, 0, show("tar -tzf", ran));
  return ran.stdout
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "" && !l.endsWith("/"))
    .sort();
}

/** Extracts `tarball` into a new folder and returns it; the files are under its `package/`. */
export function extract(tarball: string): string {
  const dir = tempDir();
  const ran = run("tar", ["-xzf", tarball, "-C", dir], ".");
  assert.equal(ran.code, 0, show("tar -xzf", ran));
  return dir;
}

/** The core's prompts in `repo`: ask.md, propose.md and retro.md, and any other it holds (outcome 002 adds the factory's). */
export function corePrompts(repo: string): string[] {
  const held = filesUnder(join(repo, "packages", "core", "prompts"));
  return [...new Set(["ask.md", "propose.md", "retro.md", ...held])].sort();
}

/** The files the tarball must hold for `repo`: package.json, LICENSE, every prompt, and a .js and .d.ts per source. */
export function expectedEntries(repo: string): string[] {
  const src = join(repo, "packages", "core", "src");
  const sources = filesUnder(src).filter((f) => f.endsWith(".ts") && !f.endsWith(".d.ts"));
  assert.ok(sources.length > 0, "the core has no sources");
  return [
    "package/package.json",
    "package/LICENSE",
    ...corePrompts(repo).map((f) => `package/prompts/${f}`),
    ...sources.flatMap((f) => {
      const base = f.slice(0, -".ts".length);
      return [`package/dist/${base}.js`, `package/dist/${base}.d.ts`];
    }),
  ].sort();
}
