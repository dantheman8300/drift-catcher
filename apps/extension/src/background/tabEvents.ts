import type { TabActivityKind, TabActivityMessage } from "@drift-catcher/shared";

export interface MinimalChromeTab {
  id?: number;
  url?: string;
  title?: string;
}

export interface BuildTabActivityMessageInput {
  tab: MinimalChromeTab;
  activity: TabActivityKind;
  occurredAt: Date;
  extensionVersion: string | null;
}

export function buildTabActivityMessage(input: BuildTabActivityMessageInput): TabActivityMessage | null {
  const { tab, activity, occurredAt, extensionVersion } = input;

  if (tab.id === undefined || !tab.url) {
    return null;
  }

  return {
    type: "tab_activity",
    payload: {
      id: `tab-${tab.id}-${occurredAt.getTime()}-${activity}`,
      activity,
      url: tab.url,
      title: tab.title ?? "",
      occurredAt: occurredAt.toISOString(),
      source: {
        browser: "chrome",
        extensionVersion,
      },
    },
  };
}
