# Drift Catcher

Drift Catcher is a lightweight intent-aware Mac desktop companion and Chrome extension. The first MVP tracks the current focus intent in memory, receives active Chrome tab URL/title events over a local WebSocket, classifies likely drift with a deterministic heuristic, and sends neutral native macOS notifications.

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
6. Open an unrelated page, such as a YouTube Minecraft tutorial, and confirm a neutral macOS notification appears.
7. Refresh or navigate within the same host within two minutes and confirm notifications do not spam.
8. Stop the session and confirm later tab events no longer notify.

## Privacy Posture

The extension sends active tab URL, active tab title, activity kind, timestamp, generated event id, and source metadata (`browser` and `extensionVersion`) to the local desktop app. It does not read page text, screenshots, keystrokes, forms, private messages, or arbitrary DOM content.

## Deferred

SQLite persistence, LLM providers, session recaps, save-for-later, notification action buttons, page text snippets, mobile apps, and deep OS monitoring are outside this MVP.
