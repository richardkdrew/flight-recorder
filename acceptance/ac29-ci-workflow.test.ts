// AC29: `.github/workflows/ci.yml` runs on `pull_request` and on `push` to `main` only, sets
// `permissions: contents: read` at its top level, and has exactly four jobs, named exactly `make check`,
// `acceptance/run`, `make build` and `acceptance/smoke`, none depending on another; each runs `make setup` and then
// the command its name gives on the Node in `.node-version`, and every action it uses is pinned to a 40-character
// commit SHA.
//
// The workflow is read as text, in the block shape the spec gives, by the small YAML reader below: block mappings and
// sequences, flow sequences and maps on one line, quoted and plain scalars, and comments.

import { test } from "node:test";
import assert from "node:assert/strict";

import { readRootFile } from "./front-door-support.ts";

const WORKFLOW = ".github/workflows/ci.yml";
const JOB_NAMES = ["make check", "acceptance/run", "make build", "acceptance/smoke"];

type Yaml = string | null | Yaml[] | { [key: string]: Yaml };
type Line = { indent: number; text: string; number: number };

function withoutComment(text: string): string {
  let quote: string | null = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (c === "#" && (i === 0 || /\s/.test(text[i - 1]!))) {
      return text.slice(0, i).trimEnd();
    }
  }
  return text.trimEnd();
}

function splitFlow(inner: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let current = "";
  for (const c of inner) {
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (c === "[" || c === "{") {
      depth++;
    } else if (c === "]" || c === "}") {
      depth--;
    } else if (c === "," && depth === 0) {
      parts.push(current.trim());
      current = "";
      continue;
    }
    current += c;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function scalar(raw: string): Yaml {
  const s = raw.trim();
  if (s === "" || s === "~" || s === "null") return null;
  if (s.startsWith("[") && s.endsWith("]")) return splitFlow(s.slice(1, -1)).map(scalar);
  if (s.startsWith("{") && s.endsWith("}")) {
    const map: { [key: string]: Yaml } = {};
    for (const part of splitFlow(s.slice(1, -1))) {
      const m = /^("[^"]*"|'[^']*'|[^:]+):\s*(.*)$/.exec(part);
      if (!m) throw new Error(`cannot read the flow map entry ${JSON.stringify(part)}`);
      map[unquote(m[1]!)] = scalar(m[2]!);
    }
    return map;
  }
  return unquote(s);
}

function unquote(s: string): string {
  const t = s.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) return t.slice(1, -1);
  return t;
}

const KEY = /^("[^"]*"|'[^']*'|[^\s"'#[{][^:]*?):(?:\s+(.*))?$/;

function parseBlock(lines: Line[], start: number, indent: number): [Yaml, number] {
  let i = start;
  const first = lines[i]!;
  if (first.text === "-" || first.text.startsWith("- ")) {
    const items: Yaml[] = [];
    while (i < lines.length && lines[i]!.indent === indent && (lines[i]!.text === "-" || lines[i]!.text.startsWith("- "))) {
      const line = lines[i]!;
      const content = line.text === "-" ? "" : line.text.slice(2);
      if (content.trim() === "") {
        const next = lines[i + 1];
        if (next && next.indent > indent) {
          const [value, after] = parseBlock(lines, i + 1, next.indent);
          items.push(value);
          i = after;
        } else {
          items.push(null);
          i++;
        }
        continue;
      }
      const leading = content.length - content.trimStart().length;
      const itemIndent = indent + 2 + leading;
      lines[i] = { indent: itemIndent, text: content.trimStart(), number: line.number };
      const [value, after] = parseBlock(lines, i, itemIndent);
      items.push(value);
      i = after;
    }
    return [items, i];
  }
  if (!KEY.test(first.text)) return [scalar(first.text), i + 1];
  const map: { [key: string]: Yaml } = {};
  while (i < lines.length && lines[i]!.indent === indent) {
    const line = lines[i]!;
    const m = KEY.exec(line.text);
    if (!m) throw new Error(`${WORKFLOW} line ${String(line.number)}: expected "key: value", found ${JSON.stringify(line.text)}`);
    const key = unquote(m[1]!);
    if (key in map) throw new Error(`${WORKFLOW} line ${String(line.number)}: the key ${JSON.stringify(key)} appears twice`);
    const rest = (m[2] ?? "").trim();
    const next = lines[i + 1];
    if (rest === "|" || rest === ">" || /^[|>][+-]?$/.test(rest)) {
      const body: string[] = [];
      i++;
      while (i < lines.length && lines[i]!.indent > indent) body.push(lines[i++]!.text);
      map[key] = body.join("\n");
    } else if (rest !== "") {
      map[key] = scalar(rest);
      i++;
    } else if (next && (next.indent > indent || (next.indent === indent && next.text.startsWith("- ")))) {
      const [value, after] = parseBlock(lines, i + 1, next.indent);
      map[key] = value;
      i = after;
    } else {
      map[key] = null;
      i++;
    }
  }
  if (i < lines.length && lines[i]!.indent > indent) {
    throw new Error(`${WORKFLOW} line ${String(lines[i]!.number)}: unexpected indentation`);
  }
  return [map, i];
}

function parseYaml(text: string): Yaml {
  const lines: Line[] = [];
  text.split(/\r?\n/).forEach((raw, index) => {
    const body = withoutComment(raw);
    if (body.trim() === "" || body.trim() === "---") return;
    lines.push({ indent: body.length - body.trimStart().length, text: body.trim(), number: index + 1 });
  });
  if (lines.length === 0) return null;
  const [value, end] = parseBlock(lines, 0, lines[0]!.indent);
  if (end !== lines.length) throw new Error(`${WORKFLOW} line ${String(lines[end]!.number)}: could not read the rest of the file`);
  return value;
}

type Map = { [key: string]: Yaml };

function isMap(value: Yaml | undefined): value is Map {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function workflow(): Map {
  const parsed = parseYaml(readRootFile(WORKFLOW));
  if (!isMap(parsed)) throw new Error(`${WORKFLOW} is not a mapping at its top level`);
  return parsed;
}

function jobsOf(wf: Map): [string, Map][] {
  const jobs = wf["jobs"];
  if (!isMap(jobs)) throw new Error(`${WORKFLOW} has no "jobs:" mapping`);
  return Object.entries(jobs).map(([id, job]) => {
    if (!isMap(job)) throw new Error(`${WORKFLOW}: the job ${id} is not a mapping`);
    return [id, job];
  });
}

function stepsOf(id: string, job: Map): Map[] {
  const steps = job["steps"];
  if (!Array.isArray(steps)) throw new Error(`${WORKFLOW}: the job ${id} has no "steps:" list`);
  return steps.map((step, n) => {
    if (!isMap(step)) throw new Error(`${WORKFLOW}: step ${String(n + 1)} of the job ${id} is not a mapping`);
    return step;
  });
}

const PINNED = /^[^@\s]+@[0-9a-f]{40}$/;

test("AC29 ci.yml runs on pull_request and on push to main only", () => {
  const wf = workflow();
  const on = wf["on"];
  assert.ok(isMap(on), `${WORKFLOW} has no "on:" mapping: ${JSON.stringify(on)}`);
  assert.deepEqual(Object.keys(on).sort(), ["pull_request", "push"], `${WORKFLOW} should run on pull_request and push only`);
  const pr = on["pull_request"];
  assert.ok(pr === null || (isMap(pr) && Object.keys(pr).length === 0), `pull_request should have no filters: ${JSON.stringify(pr)}`);
  const push = on["push"];
  assert.ok(isMap(push), `push should be limited to main: ${JSON.stringify(push)}`);
  assert.deepEqual(Object.keys(push), ["branches"], `push should have only "branches": ${JSON.stringify(push)}`);
  const branches = push["branches"];
  assert.deepEqual(Array.isArray(branches) ? branches : [branches], ["main"], `push should be to main only: ${JSON.stringify(branches)}`);
});

test("AC29 ci.yml sets permissions: contents: read at its top level", () => {
  const wf = workflow();
  assert.deepEqual(wf["permissions"], { contents: "read" }, `${WORKFLOW}'s top-level permissions should be contents: read`);
});

test("AC29 ci.yml has exactly four jobs, named make check, acceptance/run, make build and acceptance/smoke, none depending on another", () => {
  const jobs = jobsOf(workflow());
  assert.equal(jobs.length, 4, `${WORKFLOW} should have exactly four jobs, has: ${jobs.map(([id]) => id).join(", ")}`);
  const names = jobs.map(([, job]) => job["name"]);
  assert.deepEqual([...names].sort(), [...JOB_NAMES].sort(), `the jobs' names should be exactly ${JSON.stringify(JOB_NAMES)}`);
  for (const [id, job] of jobs) assert.ok(!("needs" in job), `the job ${id} depends on another (needs: ${JSON.stringify(job["needs"])})`);
});

test("AC29 each job runs make setup and then the command its name gives, on the Node in .node-version", () => {
  const jobs = jobsOf(workflow());
  assert.ok(jobs.length > 0, `${WORKFLOW} has no jobs`);
  for (const [id, job] of jobs) {
    const name = job["name"];
    assert.ok(typeof name === "string" && JOB_NAMES.includes(name), `the job ${id} has no name of the four: ${JSON.stringify(name)}`);
    const steps = stepsOf(id, job);
    const runs = steps.filter((s) => "run" in s).map((s) => s["run"]);
    assert.deepEqual(runs, ["make setup", name], `the job "${name}" should run make setup and then ${name}`);
    const node = steps.findIndex((s) => typeof s["uses"] === "string" && s["uses"].startsWith("actions/setup-node@"));
    assert.ok(node >= 0, `the job "${name}" does not set up Node with actions/setup-node`);
    const options = steps[node]!["with"];
    assert.ok(isMap(options), `the job "${name}"'s setup-node step has no "with:"`);
    assert.equal(options["node-version-file"], ".node-version", `the job "${name}" should take Node from .node-version`);
    assert.ok(!("node-version" in options), `the job "${name}" names a Node version instead of .node-version`);
    const firstRun = steps.findIndex((s) => "run" in s);
    assert.ok(node < firstRun, `the job "${name}" sets up Node after it runs a command`);
  }
});

test("AC29 every action ci.yml uses is pinned to a 40-character commit SHA", () => {
  const jobs = jobsOf(workflow());
  const used: string[] = [];
  for (const [id, job] of jobs) {
    if (typeof job["uses"] === "string") used.push(job["uses"]);
    if ("steps" in job) for (const step of stepsOf(id, job)) if ("uses" in step) used.push(String(step["uses"]));
  }
  assert.ok(used.length > 0, `${WORKFLOW} uses no action`);
  const unpinned = used.filter((u) => !PINNED.test(u));
  assert.deepEqual(unpinned, [], `these actions are not pinned to a 40-character commit SHA: ${unpinned.join(", ")}`);
});
