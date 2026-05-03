import type { AppStateSnapshot } from "@drift-catcher/shared";
import { contextBridge, ipcRenderer } from "electron";
import type { DriftCatcherApi } from "../types/global";

const api: DriftCatcherApi = {
  getState: () => ipcRenderer.invoke("app-state:get") as Promise<AppStateSnapshot>,
  startSession: (intent) => ipcRenderer.invoke("session:start", intent) as Promise<AppStateSnapshot>,
  stopSession: () => ipcRenderer.invoke("session:stop") as Promise<AppStateSnapshot>,
  onStateChange: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, state: AppStateSnapshot) => {
      callback(state);
    };

    ipcRenderer.on("app-state:changed", listener);
    return () => {
      ipcRenderer.removeListener("app-state:changed", listener);
    };
  }
};

contextBridge.exposeInMainWorld("driftCatcher", api);
