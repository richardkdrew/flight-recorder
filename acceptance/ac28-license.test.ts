// AC28: `LICENSE` at the repository's root is the MIT License text as SPDX publishes it, with the copyright line
// `Copyright (c) 2026 Richard Drew`.
//
// The text below is SPDX's (https://spdx.org/licenses/MIT.html, license-list-data text/MIT.txt). Line wrapping
// within a paragraph is not part of the text, so paragraphs are compared with their whitespace made single spaces.

import { test } from "node:test";
import assert from "node:assert/strict";

import { collapse, linesOf, readRootFile } from "./front-door-support.ts";

const COPYRIGHT = "Copyright (c) 2026 Richard Drew";

const SPDX_MIT = [
  "MIT License",
  COPYRIGHT,
  'Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:',
  "The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.",
  'THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.',
];

function paragraphs(text: string): string[] {
  return text
    .split(/\r?\n\s*\r?\n/)
    .map(collapse)
    .filter((p) => p.length > 0);
}

test("AC28 LICENSE is the MIT License text as SPDX publishes it", () => {
  assert.deepEqual(paragraphs(readRootFile("LICENSE")), SPDX_MIT, "LICENSE is not SPDX's MIT License text, paragraph for paragraph");
});

test("AC28 LICENSE has the copyright line Copyright (c) 2026 Richard Drew", () => {
  const lines = linesOf(readRootFile("LICENSE")).map((line) => line.trim());
  assert.ok(lines.includes(COPYRIGHT), `LICENSE has no line "${COPYRIGHT}"`);
});
