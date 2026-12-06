// AC53: when it writes the file, `flight prepare` prints on stdout
// `prepared <q> answers and the retro from <n> events of <data set> into <file>`, then
// `nothing is published: read it, then copy it to the site's repository yourself`, and exits 0.

import { test } from "node:test";
import assert from "node:assert/strict";
import { join, relative } from "node:path";

import { FIVE_QUESTIONS, PREPARE_LINES } from "./fixtures/prepare.ts";
import { prepareSetup, prepareTo, preparedText, SECOND_LINE, showR } from "./prepare-support.ts";

test("AC53 flight prepare prints the two lines on stdout, naming the data set and the file as given, and exits 0", async () => {
  const { dataSet, out, env } = prepareSetup();
  const run = await prepareTo(dataSet, out, { env });
  assert.equal(run.code, 0, showR(run));
  preparedText(out, run);
  assert.equal(
    run.stdout,
    `prepared ${FIVE_QUESTIONS.length} answers and the retro from ${PREPARE_LINES.length} events of ${dataSet} into ${out}\n${SECOND_LINE}\n`,
    showR(run),
  );
});

test("AC53 the summary names the data set and the file as they were given on the command line, relative paths too", async () => {
  const { dir, dataSet, env } = prepareSetup();
  // Paths relative to the working directory, as the owner would type them.
  const relData = relative(process.cwd(), dataSet);
  const relOut = relative(process.cwd(), join(dir, "prepared", "relative.json"));
  const run = await prepareTo(relData, relOut, { env });
  assert.equal(run.code, 0, showR(run));
  assert.equal(
    run.stdout.split("\n")[0],
    `prepared ${FIVE_QUESTIONS.length} answers and the retro from ${PREPARE_LINES.length} events of ${relData} into ${relOut}`,
    showR(run),
  );
});
