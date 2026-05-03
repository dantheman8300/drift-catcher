import type { AppStateSnapshot } from "@drift-catcher/shared";
import { describe, expect, it, vi } from "vitest";
import { MAX_SESSION_INTENT_LENGTH, startValidatedSession } from "./sessionIntent";

const baseState: AppStateSnapshot = {
  sessionActive: true,
  intent: "",
  socketStatus: "disconnected",
  currentActivity: null,
  latestClassification: null,
  lastNotificationAt: null,
  lastError: null
};

describe("startValidatedSession", () => {
  it("starts a session with a trimmed intent", () => {
    const startSession = vi.fn((intent: string) => ({ ...baseState, intent }));

    const result = startValidatedSession({ startSession }, "  Prepare frontend interview  ");

    expect(startSession).toHaveBeenCalledWith("Prepare frontend interview");
    expect(result.intent).toBe("Prepare frontend interview");
  });

  it("rejects invalid intents without starting a session", () => {
    const startSession = vi.fn();
    const invalidIntents = [undefined, null, 42, "", "   ", "x".repeat(MAX_SESSION_INTENT_LENGTH + 1)];

    for (const intent of invalidIntents) {
      expect(() => startValidatedSession({ startSession }, intent)).toThrow(/session intent/i);
    }

    expect(startSession).not.toHaveBeenCalled();
  });
});
