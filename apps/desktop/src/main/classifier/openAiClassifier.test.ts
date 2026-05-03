import { describe, expect, it, vi } from "vitest";
import type { TabActivityEvent } from "@drift-catcher/shared";
import { createOpenAiClassifier } from "./openAiClassifier";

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

function fakeClient(output: unknown) {
  return {
    responses: {
      parse: vi.fn(async () => ({
        output_parsed: output
      }))
    }
  };
}

describe("createOpenAiClassifier", () => {
  it("classifies with structured output", async () => {
    const client = fakeClient({
      label: "drift",
      score: 0.82,
      reasons: ["The active tab appears unrelated to the declared intent."]
    });
    const classifier = createOpenAiClassifier({ client, model: "gpt-5.4-nano" });

    const result = await classifier.classify({
      intent: "Prepare frontend system design interview",
      event: event()
    });

    expect(result).toEqual({
      label: "drift",
      score: 0.82,
      reasons: ["The active tab appears unrelated to the declared intent."]
    });
    expect(client.responses.parse).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "gpt-5.4-nano",
        input: expect.any(Array),
        text: expect.any(Object)
      }),
      expect.any(Object)
    );
  });

  it("rejects invalid structured output", async () => {
    const classifier = createOpenAiClassifier({
      client: fakeClient({ label: "off_task", score: 0.8, reasons: ["bad label"] }),
      model: "gpt-5.4-nano"
    });

    await expect(
      classifier.classify({
        intent: "Prepare frontend system design interview",
        event: event()
      })
    ).rejects.toThrow("classification.label must be aligned, maybe_related, or drift");
  });

  it("passes abort signals to the OpenAI request", async () => {
    const client = fakeClient({
      label: "aligned",
      score: 0.9,
      reasons: ["The page matches the declared intent."]
    });
    const classifier = createOpenAiClassifier({ client, model: "gpt-5.4-nano" });
    const controller = new AbortController();

    await classifier.classify(
      {
        intent: "Prepare frontend system design interview",
        event: event()
      },
      controller.signal
    );

    expect(client.responses.parse).toHaveBeenCalledWith(expect.any(Object), {
      signal: controller.signal
    });
  });
});
