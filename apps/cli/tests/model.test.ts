import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test, vi } from "vitest";

import { hasSignIn } from "../src/model.ts";
import { signInConfigDir, tempDir, useConfigDir } from "./harness.ts";

describe("hasSignIn", () => {
  test("is true when the active profile has a credentials file", async () => {
    useConfigDir(signInConfigDir());
    expect(await hasSignIn()).toEqual({ ok: true, value: true });
  });

  test("is false for an empty config folder", async () => {
    useConfigDir(tempDir());
    expect(await hasSignIn()).toEqual({ ok: true, value: false });
  });

  test("is false for a profile's config without credentials, as ant auth logout leaves it", async () => {
    const dir = tempDir();
    mkdirSync(join(dir, "configs"));
    writeFileSync(
      join(dir, "configs", "default.json"),
      JSON.stringify({
        version: "1.0",
        authentication: { type: "user_oauth" },
      }),
    );
    useConfigDir(dir);
    expect(await hasSignIn()).toEqual({ ok: true, value: false });
  });

  test("is false when ANTHROPIC_PROFILE names a profile with no credentials", async () => {
    useConfigDir(signInConfigDir());
    vi.stubEnv("ANTHROPIC_PROFILE", "no-such-profile");
    expect(await hasSignIn()).toEqual({ ok: true, value: false });
  });

  test("gives the reason when the credentials file is not JSON", async () => {
    const dir = signInConfigDir();
    const credentials = join(dir, "credentials", "default.json");
    writeFileSync(credentials, "{ not json\n");
    chmodSync(credentials, 0o600);
    useConfigDir(dir);
    const result = await hasSignIn();
    expect(result.ok).toBe(false);
    if (!result.ok)
      expect(result.error).toContain("failed to parse credentials file");
  });

  test("gives the lookup's own message when it throws", async () => {
    expect(
      await hasSignIn(() => Promise.reject(new Error("bad file"))),
    ).toEqual({ ok: false, error: "bad file" });
  });
});
