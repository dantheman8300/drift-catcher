import { describe, expect, it, vi } from "vitest";
import type { DriftClassification, TabActivityEvent } from "@drift-catcher/shared";
import { createSessionService } from "./sessionService";

function event(url = "https://www.youtube.com/watch?v=abc"): TabActivityEvent {
  return {
    id: "evt-1",
    activity: "activated",
    url,
    title: "Minecraft farm tutorial",
    occurredAt: "2026-05-03T16:00:00.000Z",
    source: {
      browser: "chrome",
      extensionVersion: "0.0.1"
    }
  };
}

const drift: DriftClassification = {
  label: "drift",
  score: 0.82,
  reasons: ["distracting host with no intent overlap"]
};

const aligned: DriftClassification = {
  label: "aligned",
  score: 0.91,
  reasons: ["activity matches the session intent"]
};

describe("createSessionService", () => {
  it("ignores tab activity while inactive", () => {
    const classifier = vi.fn(() => drift);
    const notifier = { notifyDrift: vi.fn() };
    const service = createSessionService({ classifier, notifier, now: () => new Date("2026-05-03T16:00:00.000Z") });

    service.handleTabActivity(event());

    expect(classifier).not.toHaveBeenCalled();
    expect(notifier.notifyDrift).not.toHaveBeenCalled();
    expect(service.getState().currentActivity).toBeNull();
  });

  it("classifies active session events and notifies on drift", () => {
    const classifier = vi.fn(() => drift);
    const notifier = { notifyDrift: vi.fn() };
    const service = createSessionService({ classifier, notifier, now: () => new Date("2026-05-03T16:00:00.000Z") });

    service.startSession("Prepare frontend system design interview");
    service.handleTabActivity(event());

    expect(classifier).toHaveBeenCalledWith({
      intent: "Prepare frontend system design interview",
      event: event()
    });
    expect(notifier.notifyDrift).toHaveBeenCalledTimes(1);
    expect(service.getState().latestClassification?.label).toBe("drift");
    expect(service.getState().lastNotificationAt).toBe("2026-05-03T16:00:00.000Z");
  });

  it("does not notify for aligned classifications", () => {
    const classifier = vi.fn(() => aligned);
    const notifier = { notifyDrift: vi.fn() };
    const service = createSessionService({ classifier, notifier, now: () => new Date("2026-05-03T16:00:00.000Z") });

    service.startSession("Prepare frontend system design interview");
    service.handleTabActivity(event());

    expect(notifier.notifyDrift).not.toHaveBeenCalled();
    expect(service.getState().latestClassification?.label).toBe("aligned");
  });

  it("enforces a two minute notification cooldown by host", () => {
    const classifier = vi.fn(() => drift);
    const notifier = { notifyDrift: vi.fn() };
    let now = new Date("2026-05-03T16:00:00.000Z");
    const service = createSessionService({ classifier, notifier, now: () => now, cooldownMs: 120_000 });

    service.startSession("Prepare frontend system design interview");
    service.handleTabActivity(event("https://www.youtube.com/watch?v=abc"));
    now = new Date("2026-05-03T16:01:00.000Z");
    service.handleTabActivity(event("https://www.youtube.com/watch?v=def"));
    now = new Date("2026-05-03T16:02:01.000Z");
    service.handleTabActivity(event("https://www.youtube.com/watch?v=ghi"));

    expect(notifier.notifyDrift).toHaveBeenCalledTimes(2);
  });

  it("isolates emitted snapshots between listeners", () => {
    const classifier = vi.fn(() => drift);
    const notifier = { notifyDrift: vi.fn() };
    const service = createSessionService({ classifier, notifier, now: () => new Date("2026-05-03T16:00:00.000Z") });
    const listenerBIntents: string[] = [];

    service.subscribe((snapshot) => {
      snapshot.intent = "mutated by listener A";
    });
    service.subscribe((snapshot) => {
      listenerBIntents.push(snapshot.intent);
    });

    service.startSession("Prepare frontend system design interview");

    expect(listenerBIntents).toContain("Prepare frontend system design interview");
    expect(listenerBIntents).not.toContain("mutated by listener A");
  });

  it("resets per-session fields and cooldowns when starting a replacement session", () => {
    const classifier = vi.fn(() => drift);
    const notifier = { notifyDrift: vi.fn() };
    const service = createSessionService({
      classifier,
      notifier,
      now: () => new Date("2026-05-03T16:00:00.000Z"),
      cooldownMs: 120_000
    });

    service.startSession("Prepare frontend system design interview");
    service.handleTabActivity(event("https://www.youtube.com/watch?v=abc"));
    service.startSession("Write the project README");

    expect(service.getState().currentActivity).toBeNull();
    expect(service.getState().latestClassification).toBeNull();
    expect(service.getState().lastNotificationAt).toBeNull();

    service.handleTabActivity(event("https://www.youtube.com/watch?v=def"));

    expect(notifier.notifyDrift).toHaveBeenCalledTimes(2);
  });

  it("clears per-session state when stopping a session", () => {
    const classifier = vi.fn(() => drift);
    const notifier = { notifyDrift: vi.fn() };
    const service = createSessionService({ classifier, notifier, now: () => new Date("2026-05-03T16:00:00.000Z") });

    service.startSession("Prepare frontend system design interview");
    service.handleTabActivity(event());
    service.stopSession();

    expect(service.getState().sessionActive).toBe(false);
    expect(service.getState().intent).toBe("");
    expect(service.getState().currentActivity).toBeNull();
    expect(service.getState().latestClassification).toBeNull();
    expect(service.getState().lastNotificationAt).toBeNull();
  });

  it("stores cloned activity and classification state", () => {
    const mutableEvent = event();
    const mutableClassification: DriftClassification = {
      label: "drift",
      score: 0.82,
      reasons: ["original reason"]
    };
    const classifier = vi.fn(() => mutableClassification);
    const notifier = { notifyDrift: vi.fn() };
    const service = createSessionService({ classifier, notifier, now: () => new Date("2026-05-03T16:00:00.000Z") });

    service.startSession("Prepare frontend system design interview");
    service.handleTabActivity(mutableEvent);
    mutableEvent.title = "Mutated after handling";
    mutableClassification.reasons.push("mutated after handling");

    expect(service.getState().currentActivity?.title).toBe("Minecraft farm tutorial");
    expect(service.getState().latestClassification?.reasons).toEqual(["original reason"]);
  });
});
