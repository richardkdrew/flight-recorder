// Where the factory's log and orc's are by default, and the key.

import { homedir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

import { loadConfig } from "../src/config.ts";

describe.each([
  ["factoryLogPath", "factory"],
  ["orcLogPath", "orc"],
] as const)("%s", (path, folder) => {
  test("is under XDG_STATE_HOME when it is set", () => {
    expect(
      loadConfig({ XDG_STATE_HOME: "/state", HOME: "/home/x" })[path],
    ).toBe(`/state/${folder}/events.db`);
  });

  test("is under ~/.local/state when XDG_STATE_HOME is unset or empty", () => {
    const expected = `/home/x/.local/state/${folder}/events.db`;
    expect(loadConfig({ HOME: "/home/x" })[path]).toBe(expected);
    expect(loadConfig({ XDG_STATE_HOME: "", HOME: "/home/x" })[path]).toBe(
      expected,
    );
  });

  test("takes the home folder from the system when HOME is unset", () => {
    expect(loadConfig({})[path]).toBe(
      join(homedir(), ".local", "state", folder, "events.db"),
    );
  });
});

test("an empty ANTHROPIC_API_KEY counts as unset", () => {
  expect(loadConfig({ ANTHROPIC_API_KEY: "" }).apiKey).toBeUndefined();
  expect(loadConfig({ ANTHROPIC_API_KEY: "sk-ant-x" }).apiKey).toBe("sk-ant-x");
});
