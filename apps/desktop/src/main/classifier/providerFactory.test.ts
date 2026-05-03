import { describe, expect, it, vi } from "vitest";
import type { DriftClassification, TabActivityEvent } from "@drift-catcher/shared";
import { createClassifierProvider } from "./providerFactory";

function event(): TabActivityEvent {
  return {
    id: "evt-1",
    activity: "activated",
    url: "https://www.youtube.com/watch?v=abc",
    title: "Minecraft farm tutorial",
    occurredAt: "2026-05-03T16:00:00.000Z",
    source: {
      browser: "chrome",
      extensionVersion: "0.0.1"
    }
  };
}

const fallbackClassification: DriftClassification = {
  label: "drift",
  score: 0.82,
  reasons: ["distracting host with no intent overlap"]
};

const input = {
  intent: "Prepare frontend system design interview",
  event: event()
};

describe("createClassifierProvider", () => {
  it("uses the fallback classifier when no OpenAI key is configured", async () => {
    const fallback = vi.fn(async () => fallbackClassification);
    const classifier = createClassifierProvider({
      env: {},
      fallbackClassifier: { classify: fallback }
    });

    const result = await classifier.classify(input);

    expect(result).toEqual(fallbackClassification);
    expect(fallback).toHaveBeenCalledTimes(1);
  });

  it("uses OpenAI when an API key is configured", async () => {
    const cloudClassification: DriftClassification = {
      label: "maybe_related",
      score: 0.55,
      reasons: ["The tab may support research."]
    };
    const cloud = vi.fn(async () => cloudClassification);
    const fallback = vi.fn(async () => fallbackClassification);
    const classifier = createClassifierProvider({
      env: { OPENAI_API_KEY: "test-key" },
      cloudClassifier: { classify: cloud },
      fallbackClassifier: { classify: fallback }
    });

    const result = await classifier.classify(input);

    expect(result).toEqual(cloudClassification);
    expect(cloud).toHaveBeenCalledTimes(1);
    expect(fallback).not.toHaveBeenCalled();
  });

  it("falls back when the cloud classifier fails", async () => {
    const cloud = vi.fn(async () => {
      throw new Error("provider unavailable");
    });
    const fallback = vi.fn(async () => fallbackClassification);
    const classifier = createClassifierProvider({
      env: { OPENAI_API_KEY: "test-key" },
      cloudClassifier: { classify: cloud },
      fallbackClassifier: { classify: fallback }
    });

    const result = await classifier.classify(input);

    expect(result).toEqual({
      ...fallbackClassification,
      reasons: ["fallback heuristic after cloud classifier error", ...fallbackClassification.reasons]
    });
  });

  it("falls back after timeout even when the cloud classifier ignores abort", async () => {
    vi.useFakeTimers();
    try {
      const cloud = vi.fn(() => new Promise<DriftClassification>(() => undefined));
      const fallback = vi.fn(async () => fallbackClassification);
      const classifier = createClassifierProvider({
        env: { OPENAI_API_KEY: "test-key" },
        cloudClassifier: { classify: cloud },
        fallbackClassifier: { classify: fallback },
        timeoutMs: 25
      });

      const resultPromise = classifier.classify(input);

      await vi.advanceTimersByTimeAsync(24);
      expect(fallback).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(1);
      const result = await resultPromise;

      expect(result).toEqual({
        ...fallbackClassification,
        reasons: ["fallback heuristic after cloud classifier error", ...fallbackClassification.reasons]
      });
      expect(fallback).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
