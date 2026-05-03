export type DriftClassificationLabel = "aligned" | "maybe_related" | "drift";

export type TabActivityKind = "activated" | "updated";

export interface TabActivityEvent {
  id: string;
  activity: TabActivityKind;
  url: string;
  title: string;
  occurredAt: string;
  source: {
    browser: "chrome";
    extensionVersion: string | null;
  };
}

export interface TabActivityMessage {
  type: "tab_activity";
  payload: TabActivityEvent;
}

export type InboundMessage = TabActivityMessage;

export interface DriftClassification {
  label: DriftClassificationLabel;
  score: number;
  reasons: string[];
}

export type WebSocketStatus = "listening" | "connected" | "disconnected" | "error";

export interface AppStateSnapshot {
  sessionActive: boolean;
  intent: string;
  socketStatus: WebSocketStatus;
  currentActivity: TabActivityEvent | null;
  latestClassification: DriftClassification | null;
  lastNotificationAt: string | null;
  lastError: string | null;
}

export interface ServerStatusMessage {
  type: "server_status";
  payload: {
    listening: boolean;
  };
}
