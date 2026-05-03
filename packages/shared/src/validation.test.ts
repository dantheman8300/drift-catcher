import { describe, expect, it } from "vitest";
import { normalizeHost, validateInboundMessage } from "./index.js";

const validMessage = {
  type: "tab_activity",
  payload: {
    id: "evt-1",
    activity: "activated",
    url: "https://developer.mozilla.org/en-US/docs/Web/CSS/flexbox",
    title: "Basic concepts of flexbox - CSS",
    occurredAt: "2026-05-03T16:00:00.000Z",
    source: {
      browser: "chrome",
      extensionVersion: "0.0.1",
    },
  },
};

describe("validateInboundMessage", () => {
  it("accepts a valid tab activity message", () => {
    const result = validateInboundMessage(validMessage);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.payload.title).toBe("Basic concepts of flexbox - CSS");
    }
  });

  it("rejects malformed messages", () => {
    const result = validateInboundMessage({
      type: "tab_activity",
      payload: {
        ...validMessage.payload,
        url: "not a url",
      },
    });

    expect(result).toEqual({
      ok: false,
      error: "payload.url must be a valid URL",
    });
  });

  it("rejects unsupported browser sources", () => {
    const result = validateInboundMessage({
      ...validMessage,
      payload: {
        ...validMessage.payload,
        source: {
          browser: "firefox",
          extensionVersion: "0.0.1",
        },
      },
    });

    expect(result).toEqual({
      ok: false,
      error: "payload.source.browser must be chrome",
    });
  });
});

describe("normalizeHost", () => {
  it("lowercases hosts and removes a leading www prefix", () => {
    expect(normalizeHost("https://www.YouTube.com/watch?v=abc")).toBe("youtube.com");
  });
});
