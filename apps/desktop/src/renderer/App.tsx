import type { AppStateSnapshot } from "@drift-catcher/shared";
import { createElement as h, type ChangeEvent, type FormEvent, useEffect, useMemo, useState } from "react";
import { activityHost, classificationText, sessionButtonLabel } from "./viewModel";

const initialState: AppStateSnapshot = {
  sessionActive: false,
  intent: "",
  socketStatus: "disconnected",
  currentActivity: null,
  latestClassification: null,
  lastNotificationAt: null,
  lastError: null
};

function statusLabel(status: AppStateSnapshot["socketStatus"]): string {
  return status
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function scoreText(state: AppStateSnapshot): string {
  if (!state.latestClassification) return "No score";
  return `${Math.round(state.latestClassification.score * 100)}%`;
}

function notificationText(state: AppStateSnapshot): string {
  if (!state.lastNotificationAt) return "None";
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit"
  }).format(new Date(state.lastNotificationAt));
}

export function App() {
  const [state, setState] = useState<AppStateSnapshot>(initialState);
  const [intentInput, setIntentInput] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [rendererError, setRendererError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    window.driftCatcher
      .getState()
      .then((snapshot) => {
        if (!mounted) return;
        setState(snapshot);
        setIntentInput(snapshot.intent);
      })
      .catch((error: unknown) => {
        if (mounted) setRendererError(error instanceof Error ? error.message : String(error));
      });

    const unsubscribe = window.driftCatcher.onStateChange((snapshot) => {
      setState(snapshot);
      if (snapshot.sessionActive) setIntentInput(snapshot.intent);
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const trimmedIntent = intentInput.trim();
  const activityTitle = state.currentActivity?.title || "No tab activity yet";
  const classificationReasons = useMemo(() => state.latestClassification?.reasons ?? [], [state.latestClassification]);
  const canSubmit = state.sessionActive || trimmedIntent.length > 0;

  async function handleSessionSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!canSubmit || isSubmitting) return;

    setIsSubmitting(true);
    setRendererError(null);
    try {
      const nextState = state.sessionActive
        ? await window.driftCatcher.stopSession()
        : await window.driftCatcher.startSession(trimmedIntent);
      setState(nextState);
      if (!nextState.sessionActive) setIntentInput("");
    } catch (error) {
      setRendererError(error instanceof Error ? error.message : String(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  return h(
    "main",
    { className: "app-shell" },
    h(
      "header",
      { className: "app-header" },
      h("div", null, h("h1", null, "Drift Catcher"), h("p", null, state.sessionActive ? state.intent : "Session inactive")),
      h("span", { className: `status-pill status-${state.socketStatus}` }, statusLabel(state.socketStatus))
    ),
    h(
      "form",
      { className: "session-form", onSubmit: handleSessionSubmit },
      h("label", { htmlFor: "intent" }, "Session Intent"),
      h("textarea", {
        id: "intent",
        value: intentInput,
        onChange: (event: ChangeEvent<HTMLTextAreaElement>) => setIntentInput(event.currentTarget.value),
        disabled: state.sessionActive || isSubmitting,
        rows: 3,
        placeholder: "Write the task you want to stay focused on"
      }),
      h(
        "button",
        { type: "submit", disabled: !canSubmit || isSubmitting, className: state.sessionActive ? "secondary" : "primary" },
        isSubmitting ? "Working..." : sessionButtonLabel(state)
      )
    ),
    h(
      "section",
      { className: "summary-grid", "aria-label": "Session summary" },
      h("div", null, h("span", null, "Activity Host"), h("strong", null, activityHost(state) || "None")),
      h("div", null, h("span", null, "Classification"), h("strong", null, classificationText(state.latestClassification))),
      h("div", null, h("span", null, "Score"), h("strong", null, scoreText(state))),
      h("div", null, h("span", null, "Last Alert"), h("strong", null, notificationText(state)))
    ),
    h(
      "section",
      { className: "activity-panel" },
      h("div", { className: "section-heading" }, h("h2", null, "Current Activity"), h("span", null, state.currentActivity?.activity ?? "idle")),
      h("p", { className: "activity-title" }, activityTitle),
      state.currentActivity ? h("p", { className: "activity-url" }, state.currentActivity.url) : null,
      classificationReasons.length > 0
        ? h(
            "ul",
            { className: "reason-list" },
            classificationReasons.map((reason) => h("li", { key: reason }, reason))
          )
        : null
    ),
    state.lastError || rendererError
      ? h("p", { className: "error-message", role: "alert" }, state.lastError ?? rendererError)
      : null
  );
}
