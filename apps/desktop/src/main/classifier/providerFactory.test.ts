import { describe, expect, it, vi } from "vitest";
import type { DriftClassification, TabActivityEvent } from "@drift-catcher/shared";
import { createOpenAiClassifier } from "./openAiClassifier";
import { createClassifierProvider } from "./providerFactory";

vi.mock("./openAiClassifier", () => ({
  createOpenAiClassifier: vi.fn(() => ({
    classify: async () => ({
      label: "aligned",
      score: 0.9,
      reasons: ["mocked OpenAI classifier"]
    })
  }))
}));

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

const input = {
  intent: "Prepare frontend system design interview",
  event: event()
};

describe("createClassifierProvider", () => {
  it("rejects when no OpenAI key is configured", async () => {
    const classifier = createClassifierProvider({
      env: {}
    });

    await expect(classifier.classify(input)).rejects.toThrow("OpenAI API key is required for drift classification");
  });

  it("rejects when no OpenAI key is configured and the parent signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const classifier = createClassifierProvider({
      env: {}
    });

    await expect(classifier.classify(input, controller.signal)).rejects.toThrow(/aborted/i);
  });

  it("uses OpenAI when an API key is configured", async () => {
    const cloudClassification: DriftClassification = {
      label: "maybe_related",
      score: 0.55,
      reasons: ["The tab may support research."]
    };
    const cloud = vi.fn(async () => cloudClassification);
    const classifier = createClassifierProvider({
      env: { OPENAI_API_KEY: "test-key" },
      cloudClassifier: { classify: cloud }
    });

    const result = await classifier.classify(input);

    expect(result).toEqual(cloudClassification);
    expect(cloud).toHaveBeenCalledTimes(1);
  });

  it("rejects when the cloud classifier fails", async () => {
    const cloud = vi.fn(async () => {
      throw new Error("provider unavailable");
    });
    const classifier = createClassifierProvider({
      env: { OPENAI_API_KEY: "test-key" },
      cloudClassifier: { classify: cloud }
    });

    await expect(classifier.classify(input)).rejects.toThrow("provider unavailable");
  });

  it("rejects after timeout even when the cloud classifier ignores abort", async () => {
    vi.useFakeTimers();
    try {
      const cloud = vi.fn(() => new Promise<DriftClassification>(() => undefined));
      const classifier = createClassifierProvider({
        env: { OPENAI_API_KEY: "test-key" },
        cloudClassifier: { classify: cloud },
        timeoutMs: 25
      });

      const resultPromise = expect(classifier.classify(input)).rejects.toThrow("cloud classifier timeout");

      await vi.advanceTimersByTimeAsync(24);

      await vi.advanceTimersByTimeAsync(1);
      await resultPromise;
    } finally {
      vi.useRealTimers();
    }
  });

  it("uses a five second default cloud classifier timeout", async () => {
    vi.useFakeTimers();
    try {
      const cloud = vi.fn(() => new Promise<DriftClassification>(() => undefined));
      const classifier = createClassifierProvider({
        env: { OPENAI_API_KEY: "test-key" },
        cloudClassifier: { classify: cloud }
      });

      const resultPromise = expect(classifier.classify(input)).rejects.toThrow("cloud classifier timeout");

      await vi.advanceTimersByTimeAsync(4_999);

      await vi.advanceTimersByTimeAsync(1);
      await resultPromise;
    } finally {
      vi.useRealTimers();
    }
  });

  it("rejects without fallback when the parent signal aborts while cloud classification is pending", async () => {
    const controller = new AbortController();
    const cloud = vi.fn(() => new Promise<DriftClassification>(() => undefined));
    const classifier = createClassifierProvider({
      env: { OPENAI_API_KEY: "test-key" },
      cloudClassifier: { classify: cloud }
    });

    const result = classifier.classify(input, controller.signal);
    controller.abort();

    await expect(result).rejects.toThrow(/aborted/i);
  });

  it("rejects when parent abort makes an abort-aware cloud classifier reject", async () => {
    const controller = new AbortController();
    const cloud = vi.fn(
      (_input, signal?: AbortSignal) =>
        new Promise<DriftClassification>((_resolve, reject) => {
          signal?.addEventListener("abort", () => reject(new Error("cloud saw child abort")), { once: true });
        })
    );
    const classifier = createClassifierProvider({
      env: { OPENAI_API_KEY: "test-key" },
      cloudClassifier: { classify: cloud }
    });

    const result = classifier.classify(input, controller.signal);
    controller.abort();

    await expect(result).rejects.toThrow(/aborted/i);
  });

  it("rejects when the parent signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const cloud = vi.fn(async () => ({
      label: "aligned" as const,
      score: 0.9,
      reasons: ["cloud result"]
    }));
    const classifier = createClassifierProvider({
      env: { OPENAI_API_KEY: "test-key" },
      cloudClassifier: { classify: cloud }
    });

    await expect(classifier.classify(input, controller.signal)).rejects.toThrow(/aborted/i);
    expect(cloud).not.toHaveBeenCalled();
  });

  it("rejects when the provider is forced to heuristic", async () => {
    const cloud = vi.fn(async () => ({
      label: "aligned" as const,
      score: 0.9,
      reasons: ["cloud result"]
    }));
    const classifier = createClassifierProvider({
      env: {
        OPENAI_API_KEY: "test-key",
        DRIFT_CLASSIFIER_PROVIDER: "heuristic"
      },
      cloudClassifier: { classify: cloud }
    });

    await expect(classifier.classify(input)).rejects.toThrow("unknown classifier provider: heuristic");
    expect(cloud).not.toHaveBeenCalled();
  });

  it("rejects with a useful error when the provider value is unsupported", async () => {
    const cloud = vi.fn(async () => ({
      label: "aligned" as const,
      score: 0.9,
      reasons: ["cloud result"]
    }));
    const classifier = createClassifierProvider({
      env: {
        OPENAI_API_KEY: "test-key",
        DRIFT_CLASSIFIER_PROVIDER: "opneai"
      },
      cloudClassifier: { classify: cloud }
    });

    await expect(classifier.classify(input)).rejects.toThrow("unknown classifier provider: opneai");
    expect(cloud).not.toHaveBeenCalled();
  });

  it("passes DRIFT_CLASSIFIER_MODEL into the OpenAI classifier", async () => {
    const cloudClassification: DriftClassification = {
      label: "maybe_related",
      score: 0.51,
      reasons: ["mocked OpenAI classifier"]
    };
    vi.mocked(createOpenAiClassifier).mockReturnValueOnce({
      classify: async () => cloudClassification
    });
    const classifier = createClassifierProvider({
      env: {
        OPENAI_API_KEY: "test-key",
        DRIFT_CLASSIFIER_MODEL: "gpt-test-model"
      }
    });

    const result = await classifier.classify(input);

    expect(result).toEqual(cloudClassification);
    expect(createOpenAiClassifier).toHaveBeenCalledWith({
      apiKey: "test-key",
      model: "gpt-test-model"
    });
  });
});
