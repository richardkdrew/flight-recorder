// The filter on what Flight Recorder may publish (ADR 0007, ADR 0008): the proposal's check, which finds a
// covered change's name, a project's last path segment, a filesystem path or an email address in its text,
// and the removal, which replaces paths, addresses and the project names given in an event's text. The retro and the
// export both read events through the removal (ADR 0009, ADR 0015, ADR 0016), so there is one filter, never a copy.
// Both use the same patterns, so what is published passes the very check a proposal does.

/** The private detail found in a proposal's text: only a change's or project's own name is kept. */
export type PrivateDetail =
  | { readonly kind: "change"; readonly name: string }
  | { readonly kind: "project"; readonly name: string }
  | { readonly kind: "path" }
  | { readonly kind: "email" };

/** A character that continues a word: a letter, a digit, `-` or `_`. */
const WORD = "[\\p{L}\\p{N}_-]";

/** The characters a regular expression gives a meaning to, in unicode mode. */
const SYNTAX = /[\\^$.*+?()[\]{}|/]/g;

/** True when `text` holds `word` as a whole word, in any case. */
function holdsWord(text: string, word: string): boolean {
  const escaped = word.replace(SYNTAX, "\\$&");
  return new RegExp(`(?<!${WORD})${escaped}(?!${WORD})`, "iu").test(text);
}

/**
 * A filesystem path: `/`, `~/` or `./` at the start or after whitespace, `(`, `[`, `"`, `'` or a backtick,
 * followed by a letter, digit, `.`, `-` or `_`; or `/Users/`, `/private/` or `/home/` anywhere, as written.
 */
const PATH =
  /(?:^|[\s(["'`])(?:\/|~\/|\.\/)[\p{L}\p{N}._-]|\/(?:Users|private|home)\//u;

/** An email address: a local part, `@`, then labels joined by `.`, ending in `.` and two or more letters. */
const EMAIL = /[\p{L}\p{N}._%+-]+@(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}/u;

/** The distinct names, trimmed, without empty ones. */
const words = (names: readonly string[]): string[] => [
  ...new Set(names.map((n) => n.trim()).filter((n) => n !== "")),
];

/**
 * The first private detail in `fields` (the title, problem and change, in that order): each kind is looked
 * for in every field before the next kind, a covered change's name first, then a project's last path
 * segment, a path and an email address. Null when there is none.
 */
export function findPrivateDetail(
  fields: readonly string[],
  changeNames: readonly string[],
  projectNames: readonly string[],
): PrivateDetail | null {
  const changes = words(changeNames);
  const projects = words(projectNames);
  for (const field of fields) {
    const name = changes.find((n) => holdsWord(field, n));
    if (name !== undefined) return { kind: "change", name };
  }
  for (const field of fields) {
    const name = projects.find((n) => holdsWord(field, n));
    if (name !== undefined) return { kind: "project", name };
  }
  if (fields.some((f) => PATH.test(f))) return { kind: "path" };
  if (fields.some((f) => EMAIL.test(f))) return { kind: "email" };
  return null;
}

// ---------------------------------------------------------------------------------------------------------
// The removal (AC37), from one text and from an event's data.

/**
 * Each whole path `PATH` finds: one that starts with `/`, `~/` or `./` (after the start or an opening
 * character) from that start, or one holding `/Users/`, `/private/` or `/home/` from just after the last
 * whitespace or opening character before it; in both cases up to the next whitespace, closing character or
 * quote. The `.`, `,`, `;` or `:` that ends a match is not part of the path and is put back.
 */
const WHOLE_PATH =
  /(?<![^\s(["'`])(?:\/|~\/|\.\/)(?=[\p{L}\p{N}._-])[^\s)\]"'`]*|[^\s(["'`]*\/(?:Users|private|home)\/[^\s)\]"'`]*/gu;

const EVERY_EMAIL = new RegExp(EMAIL.source, "gu");

/** A run of a note: text from the note, or a marker a step inserted, which no later step looks in. */
interface Piece {
  readonly text: string;
  readonly marker: boolean;
}

const textPiece = (text: string): Piece => ({ text, marker: false });
const markerPiece = (text: string): Piece => ({ text, marker: true });

/** A path as `[path]`, with the punctuation that ends a sentence after it kept as text. */
function pathMarker(match: string): Piece[] {
  const ending = /[.,;:]*$/u.exec(match)?.[0] ?? "";
  return [markerPiece("[path]"), textPiece(ending)];
}

/**
 * `pieces` with each match of `pattern` (a global expression) in a text piece replaced by `replace` of it;
 * marker pieces are kept as they are. A marker starts with `[` and ends with `]`, neither of which continues
 * a word, so the end of a text piece next to a marker is a word boundary, as it would be in the joined text.
 */
function replaceInText(
  pieces: readonly Piece[],
  pattern: RegExp,
  replace: (match: string) => Piece[],
): Piece[] {
  return pieces.flatMap((piece) => {
    if (piece.marker) return [piece];
    const out: Piece[] = [];
    let last = 0;
    for (const m of piece.text.matchAll(pattern)) {
      out.push(textPiece(piece.text.slice(last, m.index)), ...replace(m[0]));
      last = m.index + m[0].length;
    }
    out.push(textPiece(piece.text.slice(last)));
    return out.filter((p) => p.marker || p.text !== "");
  });
}

/**
 * `text` with every path replaced by `[path]`, then every email address by `[email address]`, then each of
 * `projectNames` found as a whole word, in any case, by `[project]`; the rest is unchanged. Each step looks
 * only at the note's own text, never in a marker an earlier step inserted, so a project named `path` leaves
 * `[path]` as it is. After it, `findPrivateDetail([result], [], projectNames)` finds nothing, unless a
 * project's name is a word of a marker (`path`, `email`, `address` or `project`).
 *
 * Every path holds a `/` and every address an `@`, so a text without one skips that step: the path pattern takes time
 * in the square of the longest run without whitespace, and one long word would hold up a retro for seconds.
 */
export function removePrivateDetail(
  text: string,
  projectNames: readonly string[],
): string {
  let pieces: Piece[] = [textPiece(text)];
  if (text.includes("/")) {
    pieces = replaceInText(pieces, WHOLE_PATH, pathMarker);
  }
  if (text.includes("@")) {
    pieces = replaceInText(pieces, EVERY_EMAIL, () => [
      markerPiece("[email address]"),
    ]);
  }
  // The longest name first, so a name inside a longer one never takes part of it.
  const names = words(projectNames).sort((a, b) => b.length - a.length);
  if (names.length > 0) {
    const alternatives = names.map((n) => n.replace(SYNTAX, "\\$&")).join("|");
    const project = new RegExp(
      `(?<!${WORD})(?:${alternatives})(?!${WORD})`,
      "giu",
    );
    pieces = replaceInText(pieces, project, () => [markerPiece("[project]")]);
  }
  return pieces.map((p) => p.text).join("");
}

export const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/** `value` with every string in it, however deep, passed through `removePrivateDetail()`. */
export function withoutPrivateDetail(
  value: unknown,
  projectNames: readonly string[],
): unknown {
  if (typeof value === "string") {
    return removePrivateDetail(value, projectNames);
  }
  if (Array.isArray(value)) {
    return value.map((item) => withoutPrivateDetail(item, projectNames));
  }
  if (isObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([name, item]) => [
        name,
        withoutPrivateDetail(item, projectNames),
      ]),
    );
  }
  return value;
}

/**
 * The data of an event of the factory's with the private detail in its text replaced (ADR 0015): in every text, however
 * deep, but for the fields `safe` names, which the catalogue gives for the event's type, so a field the catalogue does
 * not know is filtered too. When the data is not a JSON object it has no fields, and every string in it is filtered.
 * The retro gives no project names, so names stay; the export gives every other project's (ADR 0016).
 */
export function filterText(
  data: unknown,
  safe: readonly string[],
  projectNames: readonly string[],
): unknown {
  if (!isObject(data)) return withoutPrivateDetail(data, projectNames);
  return Object.fromEntries(
    Object.entries(data).map(([name, value]) => [
      name,
      safe.includes(name) ? value : withoutPrivateDetail(value, projectNames),
    ]),
  );
}
