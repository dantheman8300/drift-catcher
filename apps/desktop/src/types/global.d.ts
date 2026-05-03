import type { AppStateSnapshot } from "@drift-catcher/shared";

export interface DriftCatcherApi {
  getState: () => Promise<AppStateSnapshot>;
  startSession: (intent: string) => Promise<AppStateSnapshot>;
  stopSession: () => Promise<AppStateSnapshot>;
  onStateChange: (callback: (state: AppStateSnapshot) => void) => () => void;
}

declare global {
  interface Window {
    driftCatcher: DriftCatcherApi;
  }
}

export {};
