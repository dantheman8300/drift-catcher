import type { TabActivityMessage } from "@drift-catcher/shared";
import { describe, expect, it } from "vitest";
import { buildTabActivityMessage } from "./tabEvents";

describe("buildTabActivityMessage", () => {
  it("builds a valid tab activity message from a minimal Chrome tab", () => {
    const occurredAt = new Date("2026-05-03T16:00:00.000Z");
    const message = buildTabActivityMessage({
      tab: {
        id: 42,
        url: "https://developer.mozilla.org/en-US/docs/Web/API/chrome.tabs",
        title: "chrome.tabs - Chrome for Developers",
      },
      activity: "activated",
      occurredAt,
      extensionVersion: "0.0.1",
    });

    const expected: TabActivityMessage = {
      type: "tab_activity",
      payload: {
        id: `tab-42-${occurredAt.getTime()}-activated`,
        activity: "activated",
        url: "https://developer.mozilla.org/en-US/docs/Web/API/chrome.tabs",
        title: "chrome.tabs - Chrome for Developers",
        occurredAt: occurredAt.toISOString(),
        source: {
          browser: "chrome",
          extensionVersion: "0.0.1",
        },
      },
    };

    expect(message).toEqual(expected);
  });

  it("returns null when the tab has no URL", () => {
    const message = buildTabActivityMessage({
      tab: {
        id: 42,
        title: "Missing URL",
      },
      activity: "updated",
      occurredAt: new Date("2026-05-03T16:00:00.000Z"),
      extensionVersion: "0.0.1",
    });

    expect(message).toBeNull();
  });

  it("returns null when the tab has no id", () => {
    const message = buildTabActivityMessage({
      tab: {
        url: "https://example.com",
        title: "Missing ID",
      },
      activity: "updated",
      occurredAt: new Date("2026-05-03T16:00:00.000Z"),
      extensionVersion: "0.0.1",
    });

    expect(message).toBeNull();
  });
});
