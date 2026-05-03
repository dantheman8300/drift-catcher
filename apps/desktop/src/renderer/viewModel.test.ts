import type { AppStateSnapshot } from "@drift-catcher/shared";
import { describe, expect, it } from "vitest";
import { activityHost, classificationText, sessionButtonLabel } from "./viewModel";

const baseState: AppStateSnapshot = {
  sessionActive: false,
  intent: "",
  socketStatus: "disconnected",
  currentActivity: null,
  latestClassification: null,
  lastNotificationAt: null,
  lastError: null
};

describe("renderer view model", () => {
  it("returns the normalized host from the current activity URL", () => {
    const state: AppStateSnapshot = {
      ...baseState,
      currentActivity: {
        id: "evt-1",
        activity: "activated",
        url: "https://www.youtube.com/watch?v=abc",
        title: "Minecraft farm tutorial",
        occurredAt: "2026-05-03T16:00:00.000Z",
        source: {
          browser: "chrome",
          extensionVersion: "0.0.1"
        }
      }
    };

    expect(activityHost(state)).toBe("youtube.com");
  });

  it("formats classification labels for display", () => {
    expect(classificationText({ label: "drift", score: 0.82, reasons: [] })).toBe("Drift");
    expect(classificationText({ label: "maybe_related", score: 0.55, reasons: [] })).toBe("Maybe Related");
  });

  it("returns the session button label for active and inactive sessions", () => {
    expect(sessionButtonLabel({ ...baseState, sessionActive: true })).toBe("Stop Session");
    expect(sessionButtonLabel({ ...baseState, sessionActive: false })).toBe("Start Session");
  });
});
