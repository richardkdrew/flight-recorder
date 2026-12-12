// AC77 (replaces AC9): each change's section has a `Stop | Event | Your answer | Event | Waited` table with one row
// per decision (other than `merged`) or verdict of its delivery, in time order, except that a verdict at the same
// time as the delivery's latest answer before it, when that answer is a decision and no escalation or command falls
// between them, has no row of its own: the decision's row shows `<decision> (<verdict>)`, with the decision's event
// id, stop and wait, and the verdict's id is in no row. Stops and waits are as AC9 had them.
//
// The log is built here: one delivery whose decisions and verdicts share a second, one whose verdicts come a minute
// and a second after their decisions, and one with a command, then an escalation, between a decision and a verdict
// at the same time, and a verdict at the same time as a `merged` decision.

import { test } from "node:test";
import assert from "node:assert/strict";

import { BIG, COUNTED, SENT_BACK_WITH_PROBLEMS } from "./fixtures/counted.ts";
import { notEnoughData } from "./fixtures/replies.ts";
import { ALPHA_PATH, BETA_PATH, byTime, delivery, heading, idOf } from "./fixtures/retro.ts";
import { lastSegment } from "./counted-support.ts";
import { TABLE_HEADER, changeHeadings, retro, retroSetup, sectionOf, tableRows } from "./retro-support.ts";
import { show, type Run } from "./support.ts";

const same = delivery("ac77-same", ALPHA_PATH, "same-second");
const apart = delivery("ac77-apart", BETA_PATH, "minute-apart");
const between = delivery("ac77-between", ALPHA_PATH, "stop-between");

// Events at the same time are in the log in the order given here.
const EVENTS = byTime([
  same.command("c1", "2026-11-10 09:00", "design", "succeeded"),
  same.decided("a1", "2026-11-10 09:30", "approved"),
  same.agent("eng1", "2026-11-10 10:00", "engineering", "succeeded"),
  same.command("c2", "2026-11-10 10:30", "build", "succeeded"),
  same.decided("a2", "2026-11-10 12:00:15", "sent back"),
  same.judged("j2", "2026-11-10 12:00:15", "problems"),
  same.command("c3", "2026-11-10 12:01", "send-back", "succeeded"),
  same.agent("eng2", "2026-11-10 13:00", "engineering", "succeeded"),
  same.command("c4", "2026-11-10 13:30", "build", "succeeded"),
  same.decided("a3", "2026-11-10 14:00:40", "accepted"),
  same.judged("j3", "2026-11-10 14:00:40", "works"),

  apart.command("c1", "2026-11-11 09:00", "build", "succeeded"),
  apart.decided("a1", "2026-11-11 10:00", "sent back"),
  apart.judged("j1", "2026-11-11 10:01", "problems"),
  apart.agent("eng", "2026-11-11 10:30", "engineering", "succeeded"),
  apart.command("c2", "2026-11-11 11:00", "build", "succeeded"),
  apart.decided("a2", "2026-11-11 11:20:00", "accepted"),
  apart.judged("j2", "2026-11-11 11:20:01", "works"),

  between.command("c1", "2026-11-12 09:00", "build", "succeeded"),
  between.decided("a1", "2026-11-12 09:45:00", "sent back"),
  between.command("c2", "2026-11-12 09:45:00", "send-back", "succeeded"),
  between.judged("j1", "2026-11-12 09:45:00", "problems"),
  between.agent("eng", "2026-11-12 10:00", "engineering", "succeeded"),
  between.escalated("s1", "2026-11-12 10:30", "rules", 1),
  between.command("c3", "2026-11-12 10:30", "build", "stopped"),
  between.decided("a2", "2026-11-12 11:00:00", "allowed"),
  between.escalated("s2", "2026-11-12 11:00:00", "review rounds", 2),
  between.judged("j2", "2026-11-12 11:00:00", "works"),
  between.command("c4", "2026-11-12 12:00", "build", "succeeded"),
  between.decided("merge", "2026-11-12 12:10:00", "merged"),
  between.judged("j3", "2026-11-12 12:10:00", "works"),
  between.decided("a3", "2026-11-12 13:00", "accepted"),
]);

const s = (name: string): string => idOf(EVENTS, "ac77-same", name);
const a = (name: string): string => idOf(EVENTS, "ac77-apart", name);
const b = (name: string): string => idOf(EVENTS, "ac77-between", name);

async function ac77Retro(): Promise<Run> {
  const { log, env } = retroSetup(EVENTS);
  const run = await retro(["--log", log], { env, replies: [notEnoughData("anything")] });
  assert.deepEqual(changeHeadings(run.stdout), [heading(same), heading(apart), heading(between)], `the 3 accepted changes should have sections\n${show(run)}`);
  return run;
}

function rowsOf(run: Run, h: string): string[][] {
  const rows = tableRows(sectionOf(run, h));
  assert.ok(rows, `the section "${h}" has no table with the columns ${TABLE_HEADER.join(" | ")}\n${show(run)}`);
  return rows;
}

test("AC77 a decision and a verdict at the same second, with nothing between, are one row '<decision> (<verdict>)' with the decision's id, stop and wait", async () => {
  const run = await ac77Retro();
  assert.deepEqual(rowsOf(run, heading(same)), [
    ["design ended: succeeded", s("c1"), "approved", s("a1"), "30 min"],
    ["build ended: succeeded", s("c2"), "sent back (problems)", s("a2"), "1 h 30 min"],
    ["build ended: succeeded", s("c4"), "accepted (works)", s("a3"), "30 min"],
  ]);
});

test("AC77 the verdict of a decision-and-verdict row is in no row of the table", async () => {
  const run = await ac77Retro();
  const ids = rowsOf(run, heading(same)).flatMap((r) => [r[1], r[3]]);
  for (const verdict of [s("j2"), s("j3")]) assert.ok(!ids.includes(verdict), `the verdict ${verdict} is in a row\n${show(run)}`);
});

test("AC77 only a verdict at the same second as the decision before it shares its row: a minute or a second later, or with a command or an escalation between, or beside a merged decision, it keeps its own", async () => {
  const run = await ac77Retro();
  // The same-second rows, so this test holds only when they are merged.
  assert.equal(rowsOf(run, heading(same)).length, 3, `the same-second delivery should have 3 rows\n${show(run)}`);
  assert.deepEqual(rowsOf(run, heading(apart)), [
    ["build ended: succeeded", a("c1"), "sent back", a("a1"), "1 h 0 min"],
    ["build ended: succeeded", a("c1"), "problems", a("j1"), "1 h 1 min"],
    ["build ended: succeeded", a("c2"), "accepted", a("a2"), "20 min"],
    ["build ended: succeeded", a("c2"), "works", a("j2"), "20 min"],
  ]);
  assert.deepEqual(rowsOf(run, heading(between)), [
    ["build ended: succeeded", b("c1"), "sent back", b("a1"), "45 min"],
    // A command between the decision and the verdict is the verdict's stop.
    ["send-back ended: succeeded", b("c2"), "problems", b("j1"), "0 min"],
    ["escalated: rules (1)", b("s1"), "allowed", b("a2"), "30 min"],
    // An escalation between them is the verdict's stop.
    ["escalated: review rounds (2)", b("s2"), "works", b("j2"), "0 min"],
    // `merged` is no answer and has no row; the verdict beside it keeps its own.
    ["build ended: succeeded", b("c4"), "works", b("j3"), "10 min"],
    ["build ended: succeeded", b("c4"), "accepted", b("a3"), "1 h 0 min"],
  ]);
  assert.ok(!run.stdout.includes(b("merge")), `the merged decision is printed\n${show(run)}`);
});

test("AC77 on the log of AC60, big-change's send-back with the verdict problems beside it is one row 'sent back (problems)'", async () => {
  const { log, env } = retroSetup(COUNTED);
  const run = await retro(["--log", log], { env, replies: [notEnoughData("anything")] });
  const rows = rowsOf(run, `${BIG.change} (${lastSegment(BIG.project)})`);
  const row = rows.find((r) => r[3] === SENT_BACK_WITH_PROBLEMS.sentBack);
  assert.ok(row, `big-change's table has no row for the send-back ${SENT_BACK_WITH_PROBLEMS.sentBack}\n${show(run)}`);
  assert.equal(row[2], "sent back (problems)", `the send-back's row: ${JSON.stringify(row)}`);
  assert.ok(!rows.some((r) => r.includes(SENT_BACK_WITH_PROBLEMS.problems)), `the verdict ${SENT_BACK_WITH_PROBLEMS.problems} is in a row\n${show(run)}`);
});
