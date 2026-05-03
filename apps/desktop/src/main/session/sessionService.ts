import type { AppStateSnapshot, DriftClassification, TabActivityEvent, WebSocketStatus } from "@drift-catcher/shared";
import { normalizeHost } from "@drift-catcher/shared";
import type { ClassifierInput } from "../classifier/types";

export interface Notifier {
  notifyDrift(input: { intent: string; event: TabActivityEvent; classification: DriftClassification }): void;
}

export interface SessionServiceOptions {
  classifier: (input: ClassifierInput) => DriftClassification;
  notifier: Notifier;
  now: () => Date;
  cooldownMs?: number;
}

type Listener = (state: AppStateSnapshot) => void;

export interface SessionService {
  getState(): AppStateSnapshot;
  subscribe(listener: Listener): () => void;
  startSession(intent: string): AppStateSnapshot;
  stopSession(): AppStateSnapshot;
  setSocketStatus(status: WebSocketStatus, error?: string | null): AppStateSnapshot;
  handleTabActivity(event: TabActivityEvent): AppStateSnapshot;
}

export function createSessionService(options: SessionServiceOptions): SessionService {
  const cooldownMs = options.cooldownMs ?? 120_000;
  const listeners = new Set<Listener>();
  const notificationCooldowns = new Map<string, number>();
  let state: AppStateSnapshot = {
    sessionActive: false,
    intent: "",
    socketStatus: "disconnected",
    currentActivity: null,
    latestClassification: null,
    lastNotificationAt: null,
    lastError: null
  };

  function emit(): void {
    for (const listener of listeners) listener(getState());
  }

  function getState(): AppStateSnapshot {
    return structuredClone(state);
  }

  function update(next: Partial<AppStateSnapshot>): AppStateSnapshot {
    state = { ...state, ...next };
    emit();
    return getState();
  }

  function notificationKey(event: TabActivityEvent): string {
    return normalizeHost(event.url) || event.url;
  }

  function canNotify(event: TabActivityEvent, at: Date): boolean {
    const key = notificationKey(event);
    const last = notificationCooldowns.get(key);
    return last === undefined || at.getTime() - last >= cooldownMs;
  }

  function rememberNotification(event: TabActivityEvent, at: Date): void {
    notificationCooldowns.set(notificationKey(event), at.getTime());
  }

  return {
    getState,
    subscribe(listener) {
      listeners.add(listener);
      listener(getState());
      return () => listeners.delete(listener);
    },
    startSession(intent) {
      notificationCooldowns.clear();
      return update({
        sessionActive: true,
        intent: intent.trim(),
        currentActivity: null,
        latestClassification: null,
        lastNotificationAt: null,
        lastError: null
      });
    },
    stopSession() {
      notificationCooldowns.clear();
      return update({
        sessionActive: false,
        intent: "",
        currentActivity: null,
        latestClassification: null,
        lastNotificationAt: null
      });
    },
    setSocketStatus(status, error = null) {
      return update({ socketStatus: status, lastError: error });
    },
    handleTabActivity(event) {
      if (!state.sessionActive || state.intent.trim().length === 0) {
        return getState();
      }

      const classification = options.classifier({ intent: state.intent, event });
      const next: Partial<AppStateSnapshot> = {
        currentActivity: structuredClone(event),
        latestClassification: structuredClone(classification),
        lastError: null
      };

      if (classification.label === "drift") {
        const at = options.now();
        if (canNotify(event, at)) {
          options.notifier.notifyDrift({ intent: state.intent, event, classification });
          rememberNotification(event, at);
          next.lastNotificationAt = at.toISOString();
        }
      }

      return update(next);
    }
  };
}
