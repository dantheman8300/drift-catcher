import type { TabActivityMessage } from "@drift-catcher/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendActivatedTabActivity, sendUpdatedTabActivity } from "./activityDispatch";

const occurredAt = new Date("2026-05-03T17:00:00.000Z");

function createDependencies() {
  return {
    client: {
      send: vi.fn<(message: TabActivityMessage) => void>(),
    },
    storage: {
      set: vi.fn<(_items: Record<string, string>) => Promise<void>>(async () => undefined),
    },
    extensionVersion: vi.fn(() => "0.0.1"),
  };
}

describe("tab activity dispatch", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(occurredAt);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("sends the completed active tab provided by tabs.onUpdated", async () => {
    const dependencies = createDependencies();
    const tab = {
      id: 22,
      active: true,
      url: "https://example.com/non-focused-window",
      title: "Non-focused active tab",
    };

    await sendUpdatedTabActivity({ status: "complete" }, tab, dependencies);

    expect(dependencies.client.send).toHaveBeenCalledWith({
      type: "tab_activity",
      payload: {
        id: `tab-22-${occurredAt.getTime()}-updated`,
        activity: "updated",
        url: "https://example.com/non-focused-window",
        title: "Non-focused active tab",
        occurredAt: occurredAt.toISOString(),
        source: {
          browser: "chrome",
          extensionVersion: "0.0.1",
        },
      },
    });
    expect(dependencies.storage.set).toHaveBeenCalledWith({
      lastSentTitle: "Non-focused active tab",
      lastSentUrl: "https://example.com/non-focused-window",
      lastSentAt: occurredAt.toISOString(),
    });
  });

  it("ignores tabs.onUpdated events unless the tab is complete and active", async () => {
    const dependencies = createDependencies();
    const tab = {
      id: 22,
      active: true,
      url: "https://example.com/loading",
      title: "Still loading",
    };

    await sendUpdatedTabActivity({ status: "loading" }, tab, dependencies);
    await sendUpdatedTabActivity({ status: "complete" }, { ...tab, active: false }, dependencies);

    expect(dependencies.client.send).not.toHaveBeenCalled();
    expect(dependencies.storage.set).not.toHaveBeenCalled();
  });

  it("fetches the activated tab by activeInfo.tabId", async () => {
    const dependencies = createDependencies();
    const tabs = {
      get: vi.fn(async (tabId: number) => ({
        id: tabId,
        url: "https://example.com/activated",
        title: "Activated tab",
      })),
    };

    await sendActivatedTabActivity({ tabId: 51, windowId: 9 }, { ...dependencies, tabs });

    expect(tabs.get).toHaveBeenCalledWith(51);
    expect(dependencies.client.send).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({
          id: `tab-51-${occurredAt.getTime()}-activated`,
          activity: "activated",
          url: "https://example.com/activated",
          title: "Activated tab",
        }),
      }),
    );
  });
});
