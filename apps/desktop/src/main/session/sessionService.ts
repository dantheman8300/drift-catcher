import type { AppStateSnapshot, DriftClassification, TabActivityEvent, WebSocketStatus } from "@drift-catcher/shared";
import { normalizeHost } from "@drift-catcher/shared";
import type { ClassifierInput } from "../classifier/types";

export interface Notifier {
  notifyDrift(input: { intent: string; event: TabActivityEvent; classification: DriftClassification }): void;
}

export interface SessionServiceOptions {
  classifier: (input: ClassifierInput, signal?: AbortSignal) => Promise<DriftClassification>;
  notifier: Notifier;
  now: () => Date;
  cooldownMs?: number;
  classificationDebounceMs?: number;
}

type Listener = (state: AppStateSnapshot) => void;

export interface SessionService {
  getState(): AppStateSnapshot;
  subscribe(listener: Listener): () => void;
  startSession(intent: string): AppStateSnapshot;
  stopSession(): AppStateSnapshot;
  setSocketStatus(status: WebSocketStatus, error?: string | null): AppStateSnapshot;
  handleTabActivity(event: TabActivityEvent): Promise<AppStateSnapshot>;
}

export function createSessionService(options: SessionServiceOptions): SessionService {
  const cooldownMs = options.cooldownMs ?? 120_000;
  const classificationDebounceMs = options.classificationDebounceMs ?? 400;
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
  let classificationRequestId = 0;
  let activeClassificationController: AbortController | null = null;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingDebounceResolve: ((state: AppStateSnapshot) => void) | null = null;
  let activeClassificationResolve: ((state: AppStateSnapshot) => void) | null = null;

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

  function clearPendingDebounce(snapshot = getState()): void {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (pendingDebounceResolve) {
      pendingDebounceResolve(snapshot);
      pendingDebounceResolve = null;
    }
  }

  function takePendingDebounceResolve(): ((state: AppStateSnapshot) => void) | null {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    const resolve = pendingDebounceResolve;
    pendingDebounceResolve = null;
    return resolve;
  }

  function takeActiveClassificationResolve(): ((state: AppStateSnapshot) => void) | null {
    const resolve = activeClassificationResolve;
    activeClassificationResolve = null;
    return resolve;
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

  async function classifyFreshActivity(
    requestId: number,
    intent: string,
    activity: TabActivityEvent,
    controller: AbortController
  ): Promise<AppStateSnapshot> {
    let classification: DriftClassification;
    try {
      classification = await options.classifier({ intent, event: activity }, controller.signal);
    } catch (error) {
      if (controller.signal.aborted) return getState();
      return update({ lastError: error instanceof Error ? error.message : String(error) });
    }

    if (
      !state.sessionActive ||
      requestId !== classificationRequestId ||
      state.intent !== intent ||
      state.currentActivity?.id !== activity.id ||
      state.currentActivity.url !== activity.url
    ) {
      return getState();
    }

    const next: Partial<AppStateSnapshot> = {
      latestClassification: structuredClone(classification),
      lastError: null
    };

    if (classification.label === "drift") {
      const at = options.now();
      if (canNotify(activity, at)) {
        options.notifier.notifyDrift({ intent, event: activity, classification });
        rememberNotification(activity, at);
        next.lastNotificationAt = at.toISOString();
      }
    }

    return update(next);
  }

  return {
    getState,
    subscribe(listener) {
      listeners.add(listener);
      listener(getState());
      return () => listeners.delete(listener);
    },
    startSession(intent) {
      classificationRequestId += 1;
      const resolvePendingDebounce = takePendingDebounceResolve();
      const resolveActiveClassification = takeActiveClassificationResolve();
      activeClassificationController?.abort();
      activeClassificationController = null;
      notificationCooldowns.clear();
      const snapshot = update({
        sessionActive: true,
        intent: intent.trim(),
        currentActivity: null,
        latestClassification: null,
        lastNotificationAt: null,
        lastError: null
      });
      resolvePendingDebounce?.(snapshot);
      resolveActiveClassification?.(snapshot);
      return snapshot;
    },
    stopSession() {
      classificationRequestId += 1;
      const resolvePendingDebounce = takePendingDebounceResolve();
      const resolveActiveClassification = takeActiveClassificationResolve();
      activeClassificationController?.abort();
      activeClassificationController = null;
      notificationCooldowns.clear();
      const snapshot = update({
        sessionActive: false,
        intent: "",
        currentActivity: null,
        latestClassification: null,
        lastNotificationAt: null
      });
      resolvePendingDebounce?.(snapshot);
      resolveActiveClassification?.(snapshot);
      return snapshot;
    },
    setSocketStatus(status, error = null) {
      return update({ socketStatus: status, lastError: error });
    },
    async handleTabActivity(event) {
      if (!state.sessionActive || state.intent.trim().length === 0) {
        return getState();
      }

      const resolveActiveClassification = takeActiveClassificationResolve();
      activeClassificationController?.abort();
      const requestId = classificationRequestId + 1;
      classificationRequestId = requestId;
      const intent = state.intent;
      const activity = structuredClone(event);
      const controller = new AbortController();
      activeClassificationController = controller;

      const snapshot = update({
        currentActivity: structuredClone(activity),
        lastError: null
      });
      resolveActiveClassification?.(snapshot);

      clearPendingDebounce();

      return new Promise<AppStateSnapshot>((resolve) => {
        pendingDebounceResolve = resolve;
        debounceTimer = setTimeout(() => {
          debounceTimer = null;
          pendingDebounceResolve = null;
          activeClassificationResolve = resolve;
          void classifyFreshActivity(requestId, intent, activity, controller).then((snapshot) => {
            if (activeClassificationResolve !== resolve) return;
            activeClassificationResolve = null;
            resolve(snapshot);
          });
        }, classificationDebounceMs);
      });
    }
  };
}
