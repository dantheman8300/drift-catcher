import type { TabActivityKind, TabActivityMessage } from "@drift-catcher/shared";
import { buildTabActivityMessage, type MinimalChromeTab } from "./tabEvents";

interface ActivityClient {
  send(message: TabActivityMessage): void;
}

interface ActivityStorage {
  set(items: Record<string, string>): Promise<void> | void;
}

export interface TabActivityDispatchDependencies {
  client: ActivityClient;
  storage: ActivityStorage;
  extensionVersion: () => string | null;
}

export interface ActivatedTabActivityDependencies extends TabActivityDispatchDependencies {
  tabs: {
    get(tabId: number): Promise<MinimalChromeTab>;
  };
}

export async function sendTabActivity(
  tab: MinimalChromeTab,
  activity: TabActivityKind,
  dependencies: TabActivityDispatchDependencies,
): Promise<void> {
  const message = buildTabActivityMessage({
    tab,
    activity,
    occurredAt: new Date(),
    extensionVersion: dependencies.extensionVersion(),
  });

  if (!message) return;

  dependencies.client.send(message);
  await dependencies.storage.set({
    lastSentTitle: message.payload.title,
    lastSentUrl: message.payload.url,
    lastSentAt: new Date().toISOString(),
  });
}

export async function sendUpdatedTabActivity(
  changeInfo: Pick<chrome.tabs.OnUpdatedInfo, "status">,
  tab: MinimalChromeTab & Pick<chrome.tabs.Tab, "active">,
  dependencies: TabActivityDispatchDependencies,
): Promise<void> {
  if (changeInfo.status !== "complete" || !tab.active) return;

  await sendTabActivity(tab, "updated", dependencies);
}

export async function sendActivatedTabActivity(
  activeInfo: Pick<chrome.tabs.OnActivatedInfo, "tabId" | "windowId">,
  dependencies: ActivatedTabActivityDependencies,
): Promise<void> {
  const tab = await dependencies.tabs.get(activeInfo.tabId);
  await sendTabActivity(tab, "activated", dependencies);
}
