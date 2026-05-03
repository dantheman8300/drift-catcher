import { sendActivatedTabActivity, sendUpdatedTabActivity } from "./activityDispatch";
import { LocalSocketClient, type ExtensionConnectionStatus } from "./socketClient";

const SOCKET_URL = "ws://localhost:3784";

const client = new LocalSocketClient({
  url: SOCKET_URL,
  onStatus: (status) => {
    void chrome.storage.local.set({ connectionStatus: status });
  },
});

const initialConnectionStatus: ExtensionConnectionStatus = "disconnected";
const dispatchDependencies = {
  client,
  storage: chrome.storage.local,
  extensionVersion,
  tabs: chrome.tabs,
};

function extensionVersion(): string | null {
  try {
    return chrome.runtime.getManifest().version ?? null;
  } catch {
    return null;
  }
}

chrome.runtime.onInstalled.addListener(() => {
  void chrome.storage.local.set({ connectionStatus: initialConnectionStatus });
  client.connect();
});

chrome.runtime.onStartup.addListener(() => {
  client.connect();
});

chrome.tabs.onActivated.addListener((activeInfo) => {
  void sendActivatedTabActivity(activeInfo, dispatchDependencies);
});

chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
  void sendUpdatedTabActivity(changeInfo, tab, dispatchDependencies);
});

client.connect();
