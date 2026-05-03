import { buildTabActivityMessage } from "./tabEvents";
import { LocalSocketClient, type ExtensionConnectionStatus } from "./socketClient";

const SOCKET_URL = "ws://localhost:3784";

const client = new LocalSocketClient({
  url: SOCKET_URL,
  onStatus: (status) => {
    void chrome.storage.local.set({ connectionStatus: status });
  },
});

const initialConnectionStatus: ExtensionConnectionStatus = "disconnected";

function extensionVersion(): string | null {
  try {
    return chrome.runtime.getManifest().version ?? null;
  } catch {
    return null;
  }
}

async function setLastSent(title: string, url: string): Promise<void> {
  await chrome.storage.local.set({
    lastSentTitle: title,
    lastSentUrl: url,
    lastSentAt: new Date().toISOString(),
  });
}

async function sendActiveTab(activity: "activated" | "updated"): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const message = buildTabActivityMessage({
    tab,
    activity,
    occurredAt: new Date(),
    extensionVersion: extensionVersion(),
  });

  if (!message) return;

  client.send(message);
  await setLastSent(message.payload.title, message.payload.url);
}

chrome.runtime.onInstalled.addListener(() => {
  void chrome.storage.local.set({ connectionStatus: initialConnectionStatus });
  client.connect();
});

chrome.runtime.onStartup.addListener(() => {
  client.connect();
});

chrome.tabs.onActivated.addListener(() => {
  void sendActiveTab("activated");
});

chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
  if (changeInfo.status !== "complete" || !tab.active) return;
  void sendActiveTab("updated");
});

client.connect();
