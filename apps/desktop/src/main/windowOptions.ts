import type { BrowserWindowConstructorOptions } from "electron";
import { join } from "node:path";

export function preloadScriptPath(distDir: string): string {
  return join(distDir, "../preload/index.cjs");
}

export function createMainWindowOptions(distDir: string): BrowserWindowConstructorOptions {
  return {
    width: 720,
    height: 560,
    minWidth: 620,
    minHeight: 480,
    title: "Drift Catcher",
    webPreferences: {
      preload: preloadScriptPath(distDir),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  };
}
