import { normalizeHost } from "@drift-catcher/shared";
import { useEffect, useState } from "react";

interface PopupState {
  connectionStatus: string;
  lastSentTitle: string;
  lastSentUrl: string;
  lastSentAt: string;
}

const initialState: PopupState = {
  connectionStatus: "disconnected",
  lastSentTitle: "",
  lastSentUrl: "",
  lastSentAt: "",
};

const storageDefaults: Record<string, string> = { ...initialState };

export function Popup() {
  const [state, setState] = useState(initialState);

  useEffect(() => {
    chrome.storage.local.get(storageDefaults).then((value) => {
      setState({ ...initialState, ...value } as PopupState);
    });

    const listener = (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => {
      if (areaName !== "local") return;

      setState((current) => {
        const next = { ...current };

        for (const key of Object.keys(initialState) as Array<keyof PopupState>) {
          if (!changes[key]) continue;

          const value = changes[key].newValue;
          next[key] = typeof value === "string" ? value : "";
        }

        return next;
      });
    };

    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }, []);

  return (
    <main className="popup">
      <header>
        <span>Drift Catcher</span>
        <strong>{state.connectionStatus}</strong>
      </header>
      <section>
        <span>Last sent</span>
        <h1>{state.lastSentTitle || "No tab sent yet"}</h1>
        <p>{state.lastSentUrl ? normalizeHost(state.lastSentUrl) : "Waiting for browser activity"}</p>
      </section>
      <footer>Only URL, title, and activity timestamps are sent to the local desktop app.</footer>
    </main>
  );
}
