# Drift Catcher

Drift Catcher is a lightweight intent-aware Mac desktop companion and Chrome extension. The current MVP tracks the current focus intent in memory, receives active Chrome tab URL/title events over a local WebSocket, classifies likely drift through a conservative cloud classifier, and sends neutral native macOS notifications only for the latest active tab.

## Requirements

- Node.js >=20.19.0
- pnpm 10.x, preferably Corepack-managed pnpm matching `packageManager` (`pnpm@10.0.0`)
- Google Chrome
- macOS for native notification verification

## Install

```bash
pnpm install
pnpm build
```

Run `pnpm build` once after install to generate package outputs, including `packages/shared/dist`.

## Run Desktop App

```bash
pnpm dev:desktop
```

The desktop app listens for tab activity at `ws://localhost:3784`.

## Classification Configuration

By default, the desktop app uses OpenAI for classification when `OPENAI_API_KEY` is present. Drift Catcher does not use a local heuristic classifier as a runtime fallback for notifications. If the key is missing, the provider times out after five seconds, the network is unavailable, or the model returns invalid structured output, the app records the classifier error and does not send a drift notification.

```bash
OPENAI_API_KEY=sk-... pnpm dev:desktop
```

Optional environment variables:

- `DRIFT_CLASSIFIER_PROVIDER=auto` uses OpenAI when `OPENAI_API_KEY` is set and otherwise treats classification as unavailable.
- `DRIFT_CLASSIFIER_PROVIDER=openai` forces the OpenAI classifier path.
- `DRIFT_CLASSIFIER_MODEL=gpt-5.4-nano` overrides the OpenAI model.

The classifier debounces rapid tab changes and ignores stale model results, so a late result from an old tab cannot trigger a notification after the user has moved elsewhere.

The classifier is intentionally conservative: ambiguous tabs, new tabs, generic searches, docs, source control, AI chat, media pages, and work tools should not notify unless the model sees clear off-task evidence.

Cloud classification sends only the focus intent, tab title, and hostname/redacted URL to the provider. OpenAI requests use `store: false`.

## Build And Load Extension

```bash
pnpm build:extension
```

In Chrome:

1. Open `chrome://extensions`.
2. Enable Developer Mode.
3. Click Load unpacked.
4. Select `apps/extension/dist`.

## Manual MVP Verification

1. Start the desktop app with `pnpm dev:desktop`.
2. Load the unpacked extension from `apps/extension/dist`.
3. Enter an intent such as `Prepare frontend system design interview`.
4. Start the session.
5. Open a related page, such as MDN CSS docs, and confirm the app shows `Aligned` or `Maybe Related`.
6. Open a new tab or generic Google search and confirm no notification appears.
7. Open a related page, such as a coding YouTube video for the current bug, and confirm no notification appears.
8. Open an obviously unrelated page, such as a YouTube Minecraft tutorial during a bug-fixing session, and confirm a neutral macOS notification appears.
9. Run without `OPENAI_API_KEY` and confirm classifier errors do not notify.
10. Stop the session and confirm later tab events no longer notify.

## Privacy Posture

The extension sends active tab URL, active tab title, activity kind, timestamp, generated event id, and source metadata (`browser` and `extensionVersion`) to the local desktop app. It does not read page text, screenshots, keystrokes, forms, private messages, or arbitrary DOM content.

## Deferred

SQLite persistence, full local model providers, session recaps, save-for-later, notification action buttons, page text snippets, mobile apps, and deep OS monitoring are outside this MVP.
