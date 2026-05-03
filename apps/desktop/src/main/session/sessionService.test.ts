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
    const classifier = vi.fn(async () => drift);
    const notifier = { notifyDrift: vi.fn() };
    const service = createSessionService({
      classifier,
      notifier,
      now: () => new Date("2026-05-03T16:00:00.000Z"),
      classificationDebounceMs: 0
    });

    service.handleTabActivity(event());

    expect(classifier).not.toHaveBeenCalled();
    expect(notifier.notifyDrift).not.toHaveBeenCalled();
    expect(service.getState().currentActivity).toBeNull();
  });

  it("classifies active session events and notifies on drift", async () => {
    const classifier = vi.fn(async () => drift);
    const notifier = { notifyDrift: vi.fn() };
    const service = createSessionService({
      classifier,
      notifier,
      now: () => new Date("2026-05-03T16:00:00.000Z"),
      classificationDebounceMs: 0
    });

    service.startSession("Prepare frontend system design interview");
    await service.handleTabActivity(event());

    expect(classifier).toHaveBeenCalledWith(
      {
        intent: "Prepare frontend system design interview",
        event: event()
      },
      expect.any(AbortSignal)
    );
    expect(notifier.notifyDrift).toHaveBeenCalledTimes(1);
    expect(service.getState().latestClassification?.label).toBe("drift");
    expect(service.getState().lastNotificationAt).toBe("2026-05-03T16:00:00.000Z");
  });

  it("does not notify for aligned classifications", async () => {
    const classifier = vi.fn(async () => aligned);
    const notifier = { notifyDrift: vi.fn() };
    const service = createSessionService({
      classifier,
      notifier,
      now: () => new Date("2026-05-03T16:00:00.000Z"),
      classificationDebounceMs: 0
    });

    service.startSession("Prepare frontend system design interview");
    await service.handleTabActivity(event());

    expect(notifier.notifyDrift).not.toHaveBeenCalled();
    expect(service.getState().latestClassification?.label).toBe("aligned");
  });

  it("records classifier errors without notifying", async () => {
    const classifier = vi.fn(async () => {
      throw new Error("OpenAI API key is required for drift classification");
    });
    const notifier = { notifyDrift: vi.fn() };
    const service = createSessionService({
      classifier,
      notifier,
      now: () => new Date("2026-05-03T16:00:00.000Z"),
      classificationDebounceMs: 0
    });

    service.startSession("Fix the payment redirect bug");
    const resolved = await service.handleTabActivity(event());

    expect(classifier).toHaveBeenCalledTimes(1);
    expect(notifier.notifyDrift).not.toHaveBeenCalled();
    expect(resolved.lastError).toBe("OpenAI API key is required for drift classification");
    expect(resolved.lastNotificationAt).toBeNull();
  });

  it("enforces a two minute notification cooldown by host", async () => {
    const classifier = vi.fn(async () => drift);
    const notifier = { notifyDrift: vi.fn() };
    let now = new Date("2026-05-03T16:00:00.000Z");
    const service = createSessionService({
      classifier,
      notifier,
      now: () => now,
      cooldownMs: 120_000,
      classificationDebounceMs: 0
    });

    service.startSession("Prepare frontend system design interview");
    await service.handleTabActivity(event("https://www.youtube.com/watch?v=abc"));
    now = new Date("2026-05-03T16:01:00.000Z");
    await service.handleTabActivity(event("https://www.youtube.com/watch?v=def"));
    now = new Date("2026-05-03T16:02:01.000Z");
    await service.handleTabActivity(event("https://www.youtube.com/watch?v=ghi"));

    expect(notifier.notifyDrift).toHaveBeenCalledTimes(2);
  });

  it("isolates emitted snapshots between listeners", () => {
    const classifier = vi.fn(async () => drift);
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

  it("resets per-session fields and cooldowns when starting a replacement session", async () => {
    const classifier = vi.fn(async () => drift);
    const notifier = { notifyDrift: vi.fn() };
    const service = createSessionService({
      classifier,
      notifier,
      now: () => new Date("2026-05-03T16:00:00.000Z"),
      cooldownMs: 120_000,
      classificationDebounceMs: 0
    });

    service.startSession("Prepare frontend system design interview");
    await service.handleTabActivity(event("https://www.youtube.com/watch?v=abc"));
    service.startSession("Write the project README");

    expect(service.getState().currentActivity).toBeNull();
    expect(service.getState().latestClassification).toBeNull();
    expect(service.getState().lastNotificationAt).toBeNull();

    await service.handleTabActivity(event("https://www.youtube.com/watch?v=def"));

    expect(notifier.notifyDrift).toHaveBeenCalledTimes(2);
  });

  it("clears per-session state when stopping a session", async () => {
    const classifier = vi.fn(async () => drift);
    const notifier = { notifyDrift: vi.fn() };
    const service = createSessionService({
      classifier,
      notifier,
      now: () => new Date("2026-05-03T16:00:00.000Z"),
      classificationDebounceMs: 0
    });

    service.startSession("Prepare frontend system design interview");
    await service.handleTabActivity(event());
    service.stopSession();

    expect(service.getState().sessionActive).toBe(false);
    expect(service.getState().intent).toBe("");
    expect(service.getState().currentActivity).toBeNull();
    expect(service.getState().latestClassification).toBeNull();
    expect(service.getState().lastNotificationAt).toBeNull();
  });

  it("stores cloned activity and classification state", async () => {
    const mutableEvent = event();
    const mutableClassification: DriftClassification = {
      label: "drift",
      score: 0.82,
      reasons: ["original reason"]
    };
    const classifier = vi.fn(async () => mutableClassification);
    const notifier = { notifyDrift: vi.fn() };
    const service = createSessionService({
      classifier,
      notifier,
      now: () => new Date("2026-05-03T16:00:00.000Z"),
      classificationDebounceMs: 0
    });

    service.startSession("Prepare frontend system design interview");
    await service.handleTabActivity(mutableEvent);
    mutableEvent.title = "Mutated after handling";
    mutableClassification.reasons.push("mutated after handling");

    expect(service.getState().currentActivity?.title).toBe("Minecraft farm tutorial");
    expect(service.getState().latestClassification?.reasons).toEqual(["original reason"]);
  });

  it("debounces classification for rapid tab changes", async () => {
    vi.useFakeTimers();
    try {
      const classifier = vi.fn<
        (input: { intent: string; event: TabActivityEvent }, signal?: AbortSignal) => Promise<DriftClassification>
      >(async () => aligned);
      const notifier = { notifyDrift: vi.fn() };
      const service = createSessionService({
        classifier,
        notifier,
        now: () => new Date("2026-05-03T16:00:00.000Z"),
        classificationDebounceMs: 400
      });

      service.startSession("Prepare frontend system design interview");
      const first = service.handleTabActivity(event("https://www.youtube.com/watch?v=abc"));
      const second = service.handleTabActivity({
        ...event("https://developer.mozilla.org/en-US/docs/Web/CSS"),
        id: "evt-2",
        title: "CSS layout documentation"
      });

      await vi.advanceTimersByTimeAsync(399);
      expect(classifier).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(1);
      await Promise.all([first, second]);

      expect(classifier).toHaveBeenCalledTimes(1);
      expect(classifier.mock.calls[0][0].event.id).toBe("evt-2");
    } finally {
      vi.useRealTimers();
    }
  });

  it("resolves a pending debounced activity with the stopped session snapshot", async () => {
    const classifier = vi.fn(async () => aligned);
    const notifier = { notifyDrift: vi.fn() };
    const service = createSessionService({
      classifier,
      notifier,
      now: () => new Date("2026-05-03T16:00:00.000Z"),
      classificationDebounceMs: 400
    });

    service.startSession("Prepare frontend system design interview");
    const request = service.handleTabActivity(event());
    const stopped = service.stopSession();
    const resolved = await request;

    expect(resolved).toEqual(stopped);
    expect(resolved.sessionActive).toBe(false);
    expect(resolved.intent).toBe("");
    expect(resolved.currentActivity).toBeNull();
    expect(classifier).not.toHaveBeenCalled();
  });

  it("resolves a pending debounced activity with the replacement session snapshot", async () => {
    const classifier = vi.fn(async () => aligned);
    const notifier = { notifyDrift: vi.fn() };
    const service = createSessionService({
      classifier,
      notifier,
      now: () => new Date("2026-05-03T16:00:00.000Z"),
      classificationDebounceMs: 400
    });

    service.startSession("Prepare frontend system design interview");
    const request = service.handleTabActivity(event());
    const replacement = service.startSession("Write the project README");
    const resolved = await request;

    expect(resolved).toEqual(replacement);
    expect(resolved.sessionActive).toBe(true);
    expect(resolved.intent).toBe("Write the project README");
    expect(resolved.currentActivity).toBeNull();
    expect(classifier).not.toHaveBeenCalled();
  });

  function deferred<T>(): {
    promise: Promise<T>;
    resolve: (value: T) => void;
  } {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((next) => {
      resolve = next;
    });
    return { promise, resolve };
  }

  it("does not notify when an old drift result returns after a newer aligned tab", async () => {
    vi.useFakeTimers();
    try {
      const first = deferred<DriftClassification>();
      const classifier = vi
        .fn<(input: { intent: string; event: TabActivityEvent }, signal?: AbortSignal) => Promise<DriftClassification>>()
        .mockReturnValueOnce(first.promise)
        .mockResolvedValueOnce(aligned);
      const notifier = { notifyDrift: vi.fn() };
      const service = createSessionService({
        classifier,
        notifier,
        now: () => new Date("2026-05-03T16:00:00.000Z"),
        classificationDebounceMs: 400
      });

      service.startSession("Prepare frontend system design interview");
      const oldRequest = service.handleTabActivity(event("https://www.youtube.com/watch?v=abc"));
      await vi.advanceTimersByTimeAsync(400);
      const newRequest = service.handleTabActivity({
        ...event("https://developer.mozilla.org/en-US/docs/Web/CSS"),
        id: "evt-2",
        title: "CSS layout documentation"
      });
      await vi.advanceTimersByTimeAsync(400);
      await newRequest;

      first.resolve(drift);
      await oldRequest;

      expect(notifier.notifyDrift).not.toHaveBeenCalled();
      expect(service.getState().currentActivity?.id).toBe("evt-2");
      expect(service.getState().latestClassification?.label).toBe("aligned");
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not apply a classification result after the session stops", async () => {
    vi.useFakeTimers();
    try {
      const pending = deferred<DriftClassification>();
      const classifier = vi.fn(async () => pending.promise);
      const notifier = { notifyDrift: vi.fn() };
      const service = createSessionService({
        classifier,
        notifier,
        now: () => new Date("2026-05-03T16:00:00.000Z"),
        classificationDebounceMs: 400
      });

      service.startSession("Prepare frontend system design interview");
      const request = service.handleTabActivity(event());
      await vi.advanceTimersByTimeAsync(400);
      expect(classifier).toHaveBeenCalledTimes(1);

      service.stopSession();

      pending.resolve(drift);
      await request;

      expect(notifier.notifyDrift).not.toHaveBeenCalled();
      expect(service.getState().sessionActive).toBe(false);
      expect(service.getState().latestClassification).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("resolves an in-flight classification request when the session stops", async () => {
    vi.useFakeTimers();
    try {
      const classifier = vi.fn(() => new Promise<DriftClassification>(() => {}));
      const notifier = { notifyDrift: vi.fn() };
      const service = createSessionService({
        classifier,
        notifier,
        now: () => new Date("2026-05-03T16:00:00.000Z"),
        classificationDebounceMs: 400
      });

      service.startSession("Prepare frontend system design interview");
      const request = service.handleTabActivity(event());
      await vi.advanceTimersByTimeAsync(400);
      expect(classifier).toHaveBeenCalledTimes(1);

      const stopped = service.stopSession();
      await Promise.resolve();
      const resolved = await Promise.race([request, Promise.resolve("pending" as const)]);

      expect(resolved).toEqual(stopped);
      expect(notifier.notifyDrift).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("resolves an in-flight classification request when a newer tab starts classification", async () => {
    vi.useFakeTimers();
    try {
      const classifier = vi
        .fn<(input: { intent: string; event: TabActivityEvent }, signal?: AbortSignal) => Promise<DriftClassification>>()
        .mockReturnValueOnce(new Promise<DriftClassification>(() => {}))
        .mockResolvedValueOnce(aligned);
      const notifier = { notifyDrift: vi.fn() };
      const service = createSessionService({
        classifier,
        notifier,
        now: () => new Date("2026-05-03T16:00:00.000Z"),
        classificationDebounceMs: 400
      });

      service.startSession("Prepare frontend system design interview");
      const oldRequest = service.handleTabActivity(event("https://www.youtube.com/watch?v=abc"));
      await vi.advanceTimersByTimeAsync(400);
      expect(classifier).toHaveBeenCalledTimes(1);

      const newRequest = service.handleTabActivity({
        ...event("https://developer.mozilla.org/en-US/docs/Web/CSS"),
        id: "evt-2",
        title: "CSS layout documentation"
      });
      await Promise.resolve();
      const oldResolved = await Promise.race([oldRequest, Promise.resolve("pending" as const)]);

      expect(oldResolved).toMatchObject({
        currentActivity: expect.objectContaining({ id: "evt-2" }),
        latestClassification: null
      });

      await vi.advanceTimersByTimeAsync(400);
      await newRequest;

      expect(classifier).toHaveBeenCalledTimes(2);
      expect(service.getState().latestClassification?.label).toBe("aligned");
      expect(notifier.notifyDrift).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
