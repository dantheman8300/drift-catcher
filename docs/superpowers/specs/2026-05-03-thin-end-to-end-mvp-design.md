# Thin End-to-End MVP Design

## Product Intent

Drift Catcher is a lightweight Mac desktop companion and Chrome extension that notices when browsing activity appears to drift from a declared focus intent. The first milestone should prove the core loop: declare intent, observe active browser tabs, classify relevance, and gently notify on likely drift.

The MVP should feel like an awareness layer, not a blocker or surveillance tool. It should avoid productivity-shaming language, invasive content capture, long-term storage, analytics, recaps, saved curiosities, and task-management features.

## Scope

This design covers the first thin end-to-end milestone:

- Electron desktop app.
- Chrome Extension Manifest V3 extension.
- Local WebSocket bridge at `ws://localhost:3784`.
- In-memory session state only.
- Deterministic balanced drift heuristic behind a classifier adapter.
- Native macOS notification when likely drift is detected.
- Minimal desktop and extension UI.

Deferred from this milestone:

- SQLite and Drizzle persistence.
- LLM providers.
- embeddings.
- session recap generation.
- save-for-later or curiosity inbox.
- action buttons inside notifications.
- extension content scripts.
- page text capture.
- screenshots, keylogging, private message reading, or deep OS monitoring.
- mobile apps.

## Architecture

The browser extension is the "eyes" and the Electron desktop app is the "brain."

The extension watches active browser tab changes and navigation updates. It sends minimal tab activity events to the desktop app over a local WebSocket connection. The desktop app owns session state, classification, and native notifications.

The first repo should be a TypeScript workspace monorepo:

- `apps/desktop`: Electron + React desktop app.
- `apps/extension`: Chrome MV3 extension.
- `packages/shared`: shared event and classifier contracts.

The classifier should initially live inside the desktop app because only the desktop process consumes it. It can move to a separate package once there are multiple providers or consumers.

## Browser Extension

The extension is responsible for capturing and streaming minimal browsing context:

- active tab URL.
- active tab title.
- tab activation timestamp.
- navigation/update timestamp.
- connection status.

It must not capture page text, screenshots, keystrokes, form contents, private messages, or arbitrary DOM content in this milestone.

The background service worker should listen for:

- `chrome.tabs.onActivated`
- `chrome.tabs.onUpdated`
- extension startup/install lifecycle events where useful for reconnecting

For each active tab activity event, it should shape a shared `TabActivityEvent` message and send it to `ws://localhost:3784`. If the desktop app is not running, it should retry calmly and show disconnected state in the popup.

The extension popup should show:

- connection status.
- last sent tab title or hostname.
- a short privacy note that only URL, title, and activity timestamps are sent.

The popup should not start or stop sessions. The desktop app remains the source of truth.

## Desktop App

The desktop app has two responsibilities: a compact session UI and the local runtime brain.

The Electron main process should:

- start the WebSocket server on `localhost:3784`.
- validate incoming tab activity messages.
- pass valid events into the in-memory session service.
- own native macOS notifications.
- log and drop malformed messages.

The React renderer should show a compact utility window with:

- intent input.
- `Start Session` and `Stop Session` controls.
- WebSocket status: listening, connected, disconnected.
- current activity: page title and hostname.
- latest classification: aligned, maybe related, or drift.
- last notification time, if any.

No charts, productivity analytics, history views, recaps, saved curiosities, project boards, or settings screens should be included in this milestone.

## Shared Contracts

`packages/shared` should define the message boundary between extension and desktop:

- `TabActivityEvent`
- `DriftClassification`
- WebSocket message envelopes
- validation helpers

The contracts should be plain TypeScript, small enough for both apps to consume without framework dependencies.

Expected classification values:

- `aligned`
- `maybe_related`
- `drift`

The first shared tab event should contain:

- unique event id.
- event type `tab_activity`.
- URL.
- title.
- timestamp.
- source metadata with `browser: "chrome"` and `extensionVersion`, using `null` when the version is unavailable.

## Runtime Flow

1. User opens the desktop app.
2. Desktop app starts a local WebSocket server.
3. Extension connects to `ws://localhost:3784`.
4. User enters a focus intent and starts a session.
5. Extension streams active tab activity events.
6. Desktop app ignores tab activity if no session is active.
7. During an active session, desktop app classifies each valid event against the current intent.
8. If the result is `drift`, the desktop app immediately fires a native macOS notification, subject to cooldown.
9. Desktop UI updates with the latest activity and classification.

## Drift Classification

The first classifier should be deterministic and inspectable. It should be implemented behind an adapter so OpenAI, Anthropic, local embeddings, or local models can be added later without changing the session service contract.

The balanced heuristic should:

- normalize intent, URL hostname/path, and title to lowercase tokens.
- compare intent tokens against title, hostname, and path tokens.
- treat strong overlap as `aligned`.
- treat weak overlap, search result pages, docs, GitHub, Stack Overflow, ChatGPT, Claude, and similar ambiguous work tools as `maybe_related` unless there is stronger evidence.
- treat low overlap plus distracting domain or title signals as `drift`.
- avoid hard-blocking domains or implying that an entire domain is always bad.

The heuristic should be conservative enough to avoid obviously silly false positives, but not so conservative that the first product loop never triggers. It should prioritize visible behavior for the first demo.

## Notification Behavior

The first intervention is notification-only.

The desktop app should send a native macOS notification when:

- a session is active.
- the latest classification is `drift`.
- the normalized URL or hostname is not inside a short cooldown window.

The notification should be immediate once a drift classification is produced. A two-minute cooldown by normalized URL or hostname is enough for the first MVP to prevent repeated tab update spam.

Notification copy should remain neutral:

`This may be unrelated to: "Frontend interview prep"`

The notification should not shame, score, block, or require a response. It should not include action buttons in the first milestone.

If notification permission is unavailable or notification delivery fails, the desktop app should continue running and show the latest classification in the UI.

## Error Handling

If the extension cannot connect to the desktop WebSocket server, it should:

- show disconnected state in the popup.
- retry without noisy user alerts.
- keep the browser usable.

If the desktop app receives malformed WebSocket messages, it should:

- drop the message.
- log a warning for development.
- keep the WebSocket server alive.

If the WebSocket port is unavailable, the desktop app should surface a clear local error state. Automatic port switching is not part of the first milestone because the extension has a fixed local target.

## Testing Strategy

Initial tests should focus on the product loop rather than exhaustive Electron packaging:

- shared message validation accepts valid tab activity events.
- shared message validation rejects malformed tab activity events.
- classifier examples cover aligned, maybe related, and drift cases.
- session service ignores events when inactive.
- session service classifies events when active.
- session service requests notification on drift.
- notification cooldown prevents repeated spam for the same URL or host.
- WebSocket ingestion accepts valid tab events and drops invalid messages.
- extension event shaping can be tested as pure functions where browser APIs are difficult to test directly.

Manual verification should include:

- run the desktop app.
- load the unpacked extension in Chrome.
- start a session with a concrete intent.
- navigate to an aligned page and confirm no notification.
- navigate to an unrelated page and confirm a native macOS notification appears.
- stop the session and confirm further browsing events do not notify.

## Acceptance Criteria

The milestone is complete when:

- the desktop app can start and stop a focus session with an in-memory intent.
- the extension can connect to the desktop app over local WebSocket.
- active tab URL/title events flow from extension to desktop.
- the desktop app classifies tab activity while a session is active.
- likely drift produces a neutral native macOS notification.
- repeated events do not spam notifications because cooldown is enforced.
- the desktop UI shows current activity and latest classification.
- the extension popup shows connection state and privacy posture.

## Open Decisions For Later

- whether to add OpenAI or Anthropic provider first.
- when to introduce SQLite and Drizzle.
- whether notification clicks should open a decision card.
- whether to support browser action badges.
- whether to add content snippets with explicit opt-in.
- how to package and sign the Mac app.
