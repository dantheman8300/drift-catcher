import { describe, expect, it } from "vitest";
import { createMainWindowOptions, preloadScriptPath } from "./windowOptions";

describe("main window options", () => {
  it("uses a CommonJS preload that can run in Electron's sandboxed renderer", () => {
    expect(preloadScriptPath("/app/out/main/")).toBe("/app/out/preload/index.cjs");
  });

  it("keeps the renderer sandboxed while exposing the preload bridge", () => {
    const options = createMainWindowOptions("/app/out/main/");

    expect(options.webPreferences).toMatchObject({
      preload: "/app/out/preload/index.cjs",
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    });
  });
});
