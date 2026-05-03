import { app, BrowserWindow, ipcMain } from "electron";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { heuristicClassifier } from "./classifier/heuristicClassifier";
import { createElectronNotifier } from "./notifications/electronNotifier";
import { startValidatedSession } from "./session/sessionIntent";
import { createSessionService } from "./session/sessionService";
import { createTabActivityServer } from "./ws/tabActivityServer";

const distDir = fileURLToPath(new URL(".", import.meta.url));

const sessionService = createSessionService({
  classifier: heuristicClassifier.classify,
  notifier: createElectronNotifier(),
  now: () => new Date()
});

const tabServer = createTabActivityServer({
  port: 3784,
  host: "127.0.0.1",
  onEvent: (event) => {
    sessionService.handleTabActivity(event);
  },
  onStatus: (status, error = null) => {
    sessionService.setSocketStatus(status, error);
  }
});

let mainWindow: BrowserWindow | null = null;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function broadcastState(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send("app-state:changed", sessionService.getState());
}

sessionService.subscribe(() => {
  broadcastState();
});

function createMainWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 720,
    height: 560,
    minWidth: 620,
    minHeight: 480,
    title: "Drift Catcher",
    webPreferences: {
      preload: join(distDir, "../preload/index.mjs"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow = window;

  window.on("closed", () => {
    if (mainWindow === window) mainWindow = null;
  });

  const rendererUrl = process.env.ELECTRON_RENDERER_URL;
  if (rendererUrl) {
    void window.loadURL(rendererUrl);
  } else {
    void window.loadFile(join(distDir, "../renderer/index.html"));
  }

  window.webContents.once("did-finish-load", () => {
    broadcastState();
  });

  return window;
}

async function startTabServer(): Promise<void> {
  try {
    await tabServer.start();
  } catch (error) {
    sessionService.setSocketStatus("error", errorMessage(error));
  }
}

async function stopTabServer(): Promise<void> {
  try {
    await tabServer.stop();
  } catch (error) {
    sessionService.setSocketStatus("error", errorMessage(error));
  }
}

ipcMain.handle("app-state:get", () => sessionService.getState());

ipcMain.handle("session:start", (_event, intent: unknown) => startValidatedSession(sessionService, intent));

ipcMain.handle("session:stop", () => sessionService.stopSession());

app.whenReady().then(() => {
  createMainWindow();
  void startTabServer();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
      void startTabServer();
    }
  });
});

app.on("window-all-closed", () => {
  void stopTabServer().finally(() => {
    if (process.platform !== "darwin") app.quit();
  });
});
