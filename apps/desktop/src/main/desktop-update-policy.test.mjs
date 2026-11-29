import { describe, expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isDesktopAutoUpdateEnabled, readPackagedAutoUpdateSetting } from "./desktop-update-policy.mjs";

describe("desktop update policy", () => {
  test("official builds update; packaged custom builds and the env opt-out do not", () => {
    expect(isDesktopAutoUpdateEnabled({ isPackaged: true, env: {} })).toBe(true);
    expect(isDesktopAutoUpdateEnabled({ isPackaged: true, env: {}, packageAllowsUpdates: false })).toBe(false);
    expect(isDesktopAutoUpdateEnabled({ isPackaged: false, env: {} })).toBe(false);
    expect(isDesktopAutoUpdateEnabled({ isPackaged: true, env: { EDGE_EVER_DISABLE_AUTO_UPDATE: "1" } })).toBe(false);
  });

  test("reads the build-time flag from the packaged package.json, defaulting to enabled", () => {
    const official = mkdtempSync(join(tmpdir(), "ee-official-"));
    writeFileSync(join(official, "package.json"), JSON.stringify({ name: "@edgeever/desktop" }));
    const custom = mkdtempSync(join(tmpdir(), "ee-custom-"));
    writeFileSync(join(custom, "package.json"), JSON.stringify({ name: "@edgeever/desktop", edgeeverAutoUpdate: false }));
    expect(readPackagedAutoUpdateSetting(official)).toBe(true);
    expect(readPackagedAutoUpdateSetting(custom)).toBe(false);
    expect(readPackagedAutoUpdateSetting(join(official, "missing"))).toBe(true);
  });
});
