import { describe, expect, it } from "vitest";
import config from "./electron.vite.config";

describe("electron-vite config", () => {
  it("builds the preload as CommonJS for Electron sandbox compatibility", () => {
    expect(config.preload?.build?.rollupOptions?.output).toMatchObject({
      format: "cjs",
      entryFileNames: "[name].cjs"
    });
  });
});
