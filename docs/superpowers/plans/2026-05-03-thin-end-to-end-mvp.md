# Thin End-to-End MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the first working Drift Catcher loop: declare an in-memory intent in Electron, stream active Chrome tab URL/title events from the extension over localhost WebSocket, classify likely drift with a deterministic heuristic, and fire a neutral native macOS notification.

**Architecture:** Use a TypeScript pnpm workspace monorepo with `apps/desktop`, `apps/extension`, and `packages/shared`. The extension captures minimal tab activity and sends shared message envelopes to the Electron main process, which validates events, updates an in-memory session service, runs the classifier adapter, and notifies on drift.

**Tech Stack:** TypeScript, pnpm workspaces, Vitest, Electron, electron-vite, React, Vite, Chrome Extension Manifest V3, `ws`.

---

## File Structure

- `package.json`: root pnpm workspace scripts for install, test, typecheck, build, desktop dev, and extension build.
- `pnpm-workspace.yaml`: workspace package globs.
- `tsconfig.base.json`: shared strict TypeScript settings.
- `packages/shared/package.json`: build/test scripts for shared contracts.
- `packages/shared/tsconfig.json`: shared package TS config.
- `packages/shared/src/contracts.ts`: message, tab event, classification, and app-state types.
- `packages/shared/src/validation.ts`: runtime validation helpers for inbound WebSocket messages.
- `packages/shared/src/url.ts`: URL/host normalization helpers used by desktop and extension.
- `packages/shared/src/index.ts`: public exports.
- `packages/shared/src/*.test.ts`: shared package tests.
- `apps/desktop/package.json`: desktop app scripts and dependencies.
- `apps/desktop/electron.vite.config.ts`: Electron/Vite build configuration.
- `apps/desktop/tsconfig.json`: desktop TS config.
- `apps/desktop/index.html`: renderer HTML entry.
- `apps/desktop/src/main/classifier/*`: classifier adapter types and heuristic implementation.
- `apps/desktop/src/main/session/*`: in-memory session service and tests.
- `apps/desktop/src/main/ws/*`: local WebSocket server and tests.
- `apps/desktop/src/main/notifications/*`: Electron notification adapter.
- `apps/desktop/src/main/index.ts`: Electron main process composition root.
- `apps/desktop/src/preload/index.ts`: safe IPC bridge.
- `apps/desktop/src/renderer/*`: compact React UI.
- `apps/desktop/src/types/global.d.ts`: renderer global API type.
- `apps/extension/package.json`: extension scripts and dependencies.
- `apps/extension/vite.config.ts`: MV3 extension build entries.
- `apps/extension/public/manifest.json`: Chrome extension manifest.
- `apps/extension/popup.html`: popup HTML entry.
- `apps/extension/src/background/*`: tab capture and WebSocket streaming.
- `apps/extension/src/popup/*`: popup UI.
- `README.md`: local setup, run, load-extension, and manual verification instructions.

---

### Task 1: Workspace And Tooling

**Files:**
- Create: `package.json`
- Create: `pnpm-workspace.yaml`
- Create: `tsconfig.base.json`
- Create: `packages/shared/package.json`
- Create: `packages/shared/tsconfig.json`
- Create: `packages/shared/tsconfig.build.json`
- Create: `apps/desktop/package.json`
- Create: `apps/desktop/tsconfig.json`
- Create: `apps/extension/package.json`
- Create: `apps/extension/tsconfig.json`

- [ ] **Step 1: Create root workspace files**

Write `package.json`:

```json
{
  "name": "drift-catcher",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "packageManager": "pnpm@10.0.0",
  "scripts": {
    "build": "pnpm -r run build",
    "build:extension": "pnpm --filter @drift-catcher/extension run build",
    "dev:desktop": "pnpm --filter @drift-catcher/desktop run dev",
    "test": "pnpm -r run test",
    "typecheck": "pnpm -r run typecheck"
  },
  "engines": {
    "node": ">=20.19.0"
  },
  "devDependencies": {
    "typescript": "^5.9.3",
    "vitest": "^4.1.5"
  }
}
```

Write `pnpm-workspace.yaml`:

```yaml
packages:
  - "apps/*"
  - "packages/*"
```

Write `tsconfig.base.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "useDefineForClassFields": true,
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "allowJs": false,
    "skipLibCheck": true,
    "esModuleInterop": true,
    "allowSyntheticDefaultImports": true,
    "strict": true,
    "forceConsistentCasingInFileNames": true,
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "baseUrl": ".",
    "paths": {
      "@drift-catcher/shared": ["packages/shared/src/index.ts"]
    },
    "resolveJsonModule": true,
    "isolatedModules": true,
    "noEmit": true
  }
}
```

- [ ] **Step 2: Create package manifests**

Write `packages/shared/package.json`:

```json
{
  "name": "@drift-catcher/shared",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    }
  },
  "scripts": {
    "build": "tsc -p tsconfig.build.json",
    "test": "vitest run --passWithNoTests",
    "typecheck": "tsc --noEmit"
  },
  "devDependencies": {
    "typescript": "^5.9.3",
    "vitest": "^4.1.5"
  }
}
```

Write `apps/desktop/package.json`:

```json
{
  "name": "@drift-catcher/desktop",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "main": "./dist/main/index.js",
  "scripts": {
    "build": "electron-vite build",
    "dev": "electron-vite dev",
    "test": "vitest run --passWithNoTests",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "@drift-catcher/shared": "workspace:*",
    "react": "^19.2.5",
    "react-dom": "^19.2.5",
    "ws": "^8.20.0"
  },
  "devDependencies": {
    "@types/node": "^24.10.1",
    "@types/react": "^19.2.14",
    "@types/react-dom": "^19.2.3",
    "@types/ws": "^8.18.1",
    "@vitejs/plugin-react": "^5.1.2",
    "electron": "^41.5.0",
    "electron-vite": "^5.0.0",
    "typescript": "^5.9.3",
    "vite": "^7.2.7",
    "vitest": "^4.1.5"
  }
}
```

Write `apps/extension/package.json`:

```json
{
  "name": "@drift-catcher/extension",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "build": "vite build",
    "test": "vitest run --passWithNoTests",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "@drift-catcher/shared": "workspace:*",
    "react": "^19.2.5",
    "react-dom": "^19.2.5"
  },
  "devDependencies": {
    "@types/chrome": "^0.1.40",
    "@types/react": "^19.2.14",
    "@types/react-dom": "^19.2.3",
    "@vitejs/plugin-react": "^5.1.2",
    "typescript": "^5.9.3",
    "vite": "^7.2.7",
    "vitest": "^4.1.5"
  }
}
```

- [ ] **Step 3: Create package TypeScript configs**

Write `packages/shared/tsconfig.json`:

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "rootDir": "src",
    "outDir": "dist"
  },
  "include": ["src"]
}
```

Write `packages/shared/tsconfig.build.json`:

```json
{
  "extends": "./tsconfig.json",
  "compilerOptions": {
    "declaration": true,
    "emitDeclarationOnly": false,
    "noEmit": false
  }
}
```

Write `apps/desktop/tsconfig.json`:

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "types": ["node", "vitest/globals"]
  },
  "include": ["src", "electron.vite.config.ts"]
}
```

Write `apps/extension/tsconfig.json`:

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "types": ["chrome", "vitest/globals"]
  },
  "include": ["src", "vite.config.ts"]
}
```

- [ ] **Step 4: Install dependencies**

Run:

```bash
pnpm install
```

Expected: `pnpm-lock.yaml` is created and dependencies install without errors.

- [ ] **Step 5: Verify empty workspace scripts**

Run:

```bash
pnpm test
```

Expected: all workspace packages with `test` scripts exit successfully with no tests found because each script uses `--passWithNoTests`.

- [ ] **Step 6: Commit**

Run:

```bash
git add package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json packages/shared/package.json packages/shared/tsconfig.json packages/shared/tsconfig.build.json apps/desktop/package.json apps/desktop/tsconfig.json apps/extension/package.json apps/extension/tsconfig.json
git commit -m "chore: scaffold workspace tooling" -m "Co-authored-by: OpenAI Codex <codex@openai.com>"
```

---

### Task 2: Shared Contracts And Validation

**Files:**
- Create: `packages/shared/src/contracts.ts`
- Create: `packages/shared/src/url.ts`
- Create: `packages/shared/src/validation.ts`
- Create: `packages/shared/src/index.ts`
- Test: `packages/shared/src/validation.test.ts`

- [ ] **Step 1: Write failing validation tests**

Create `packages/shared/src/validation.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { normalizeHost, validateInboundMessage } from "./index";

const validMessage = {
  type: "tab_activity",
  payload: {
    id: "evt-1",
    activity: "activated",
    url: "https://developer.mozilla.org/en-US/docs/Web/CSS/flexbox",
    title: "Basic concepts of flexbox - CSS",
    occurredAt: "2026-05-03T16:00:00.000Z",
    source: {
      browser: "chrome",
      extensionVersion: "0.0.1"
    }
  }
};

describe("validateInboundMessage", () => {
  it("accepts a valid tab activity message", () => {
    const result = validateInboundMessage(validMessage);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.payload.title).toBe("Basic concepts of flexbox - CSS");
    }
  });

  it("rejects malformed messages", () => {
    const result = validateInboundMessage({
      type: "tab_activity",
      payload: {
        ...validMessage.payload,
        url: "not a url"
      }
    });

    expect(result).toEqual({
      ok: false,
      error: "payload.url must be a valid URL"
    });
  });

  it("rejects unsupported browser sources", () => {
    const result = validateInboundMessage({
      ...validMessage,
      payload: {
        ...validMessage.payload,
        source: {
          browser: "firefox",
          extensionVersion: "0.0.1"
        }
      }
    });

    expect(result).toEqual({
      ok: false,
      error: "payload.source.browser must be chrome"
    });
  });
});

describe("normalizeHost", () => {
  it("lowercases hosts and removes a leading www prefix", () => {
    expect(normalizeHost("https://www.YouTube.com/watch?v=abc")).toBe("youtube.com");
  });
});
```

- [ ] **Step 2: Run tests to verify failure**

Run:

```bash
pnpm --filter @drift-catcher/shared test
```

Expected: FAIL because `./index` does not exist.

- [ ] **Step 3: Implement shared contracts**

Create `packages/shared/src/contracts.ts`:

```ts
export type DriftClassificationLabel = "aligned" | "maybe_related" | "drift";

export type TabActivityKind = "activated" | "updated";

export interface TabActivityEvent {
  id: string;
  activity: TabActivityKind;
  url: string;
  title: string;
  occurredAt: string;
  source: {
    browser: "chrome";
    extensionVersion: string | null;
  };
}

export interface TabActivityMessage {
  type: "tab_activity";
  payload: TabActivityEvent;
}

export type InboundMessage = TabActivityMessage;

export interface DriftClassification {
  label: DriftClassificationLabel;
  score: number;
  reasons: string[];
}

export type WebSocketStatus = "listening" | "connected" | "disconnected" | "error";

export interface AppStateSnapshot {
  sessionActive: boolean;
  intent: string;
  socketStatus: WebSocketStatus;
  currentActivity: TabActivityEvent | null;
  latestClassification: DriftClassification | null;
  lastNotificationAt: string | null;
  lastError: string | null;
}

export interface ServerStatusMessage {
  type: "server_status";
  payload: {
    listening: boolean;
  };
}
```

Create `packages/shared/src/url.ts`:

```ts
export function isValidUrl(value: string): boolean {
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

export function normalizeHost(url: string): string {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host.startsWith("www.") ? host.slice(4) : host;
  } catch {
    return "";
  }
}
```

Create `packages/shared/src/validation.ts`:

```ts
import type { InboundMessage, TabActivityEvent } from "./contracts";
import { isValidUrl } from "./url";

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isIsoDate(value: string): boolean {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString() === value;
}

function validateTabActivityEvent(value: unknown): ValidationResult<TabActivityEvent> {
  if (!isRecord(value)) return { ok: false, error: "payload must be an object" };
  if (!isNonEmptyString(value.id)) return { ok: false, error: "payload.id must be a non-empty string" };
  if (value.activity !== "activated" && value.activity !== "updated") {
    return { ok: false, error: "payload.activity must be activated or updated" };
  }
  if (!isNonEmptyString(value.url)) return { ok: false, error: "payload.url must be a non-empty string" };
  if (!isValidUrl(value.url)) return { ok: false, error: "payload.url must be a valid URL" };
  if (typeof value.title !== "string") return { ok: false, error: "payload.title must be a string" };
  if (!isNonEmptyString(value.occurredAt) || !isIsoDate(value.occurredAt)) {
    return { ok: false, error: "payload.occurredAt must be an ISO timestamp" };
  }
  if (!isRecord(value.source)) return { ok: false, error: "payload.source must be an object" };
  if (value.source.browser !== "chrome") {
    return { ok: false, error: "payload.source.browser must be chrome" };
  }
  if (typeof value.source.extensionVersion !== "string" && value.source.extensionVersion !== null) {
    return { ok: false, error: "payload.source.extensionVersion must be a string or null" };
  }

  return { ok: true, value: value as TabActivityEvent };
}

export function validateInboundMessage(value: unknown): ValidationResult<InboundMessage> {
  if (!isRecord(value)) return { ok: false, error: "message must be an object" };
  if (value.type !== "tab_activity") return { ok: false, error: "message.type must be tab_activity" };

  const payload = validateTabActivityEvent(value.payload);
  if (!payload.ok) return payload;

  return {
    ok: true,
    value: {
      type: "tab_activity",
      payload: payload.value
    }
  };
}
```

Create `packages/shared/src/index.ts`:

```ts
export type {
  AppStateSnapshot,
  DriftClassification,
  DriftClassificationLabel,
  InboundMessage,
  ServerStatusMessage,
  TabActivityEvent,
  TabActivityKind,
  TabActivityMessage,
  WebSocketStatus
} from "./contracts";
export { isValidUrl, normalizeHost } from "./url";
export { validateInboundMessage, type ValidationResult } from "./validation";
```

- [ ] **Step 4: Run shared tests**

Run:

```bash
pnpm --filter @drift-catcher/shared test
```

Expected: PASS.

- [ ] **Step 5: Typecheck and build shared package**

Run:

```bash
pnpm --filter @drift-catcher/shared typecheck
pnpm --filter @drift-catcher/shared build
```

Expected: both commands pass and `packages/shared/dist` is created.

- [ ] **Step 6: Commit**

Run:

```bash
git add packages/shared
git commit -m "feat: add shared websocket contracts" -m "Co-authored-by: OpenAI Codex <codex@openai.com>"
```

---

### Task 3: Heuristic Classifier Adapter

**Files:**
- Create: `apps/desktop/src/main/classifier/types.ts`
- Create: `apps/desktop/src/main/classifier/heuristicClassifier.ts`
- Create: `apps/desktop/src/main/classifier/heuristicClassifier.test.ts`

- [ ] **Step 1: Write failing classifier tests**

Create `apps/desktop/src/main/classifier/heuristicClassifier.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import type { TabActivityEvent } from "@drift-catcher/shared";
import { classifyWithHeuristic } from "./heuristicClassifier";

function event(overrides: Partial<TabActivityEvent>): TabActivityEvent {
  return {
    id: "evt-1",
    activity: "activated",
    url: "https://example.com",
    title: "",
    occurredAt: "2026-05-03T16:00:00.000Z",
    source: {
      browser: "chrome",
      extensionVersion: "0.0.1"
    },
    ...overrides
  };
}

describe("classifyWithHeuristic", () => {
  it("classifies strong intent overlap as aligned", () => {
    const result = classifyWithHeuristic({
      intent: "Prepare frontend system design interview",
      event: event({
        url: "https://www.greatfrontend.com/system-design",
        title: "Frontend system design interview guide"
      })
    });

    expect(result.label).toBe("aligned");
    expect(result.score).toBeGreaterThanOrEqual(0.7);
    expect(result.reasons).toContain("strong title or URL overlap with intent");
  });

  it("classifies ambiguous work tools as maybe related", () => {
    const result = classifyWithHeuristic({
      intent: "Work on Drift Catcher architecture",
      event: event({
        url: "https://github.com/electron-vite/electron-vite",
        title: "electron-vite documentation"
      })
    });

    expect(result.label).toBe("maybe_related");
    expect(result.score).toBe(0.45);
    expect(result.reasons).toContain("ambiguous work-adjacent host");
  });

  it("classifies unrelated distracting pages as drift", () => {
    const result = classifyWithHeuristic({
      intent: "Prepare frontend system design interview",
      event: event({
        url: "https://www.youtube.com/watch?v=abc123",
        title: "Minecraft farm tutorial"
      })
    });

    expect(result.label).toBe("drift");
    expect(result.reasons).toContain("distracting host with no intent overlap");
  });

  it("does not classify a short intent with one distracting-page overlap as aligned", () => {
    const result = classifyWithHeuristic({
      intent: "design",
      event: event({
        url: "https://www.youtube.com/watch?v=def456",
        title: "Design compilation trailer"
      })
    });

    expect(result.label).not.toBe("aligned");
  });
});
```

- [ ] **Step 2: Run tests to verify failure**

Run:

```bash
pnpm --filter @drift-catcher/desktop test -- src/main/classifier/heuristicClassifier.test.ts
```

Expected: FAIL because `heuristicClassifier` does not exist.

- [ ] **Step 3: Implement classifier types**

Create `apps/desktop/src/main/classifier/types.ts`:

```ts
import type { DriftClassification, TabActivityEvent } from "@drift-catcher/shared";

export interface ClassifierInput {
  intent: string;
  event: TabActivityEvent;
}

export interface DriftClassifier {
  classify(input: ClassifierInput): DriftClassification;
}
```

- [ ] **Step 4: Implement the balanced heuristic**

Create `apps/desktop/src/main/classifier/heuristicClassifier.ts`:

```ts
import type { DriftClassification } from "@drift-catcher/shared";
import { normalizeHost } from "@drift-catcher/shared";
import type { ClassifierInput, DriftClassifier } from "./types";

const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "for",
  "in",
  "of",
  "on",
  "the",
  "to",
  "with",
  "work",
  "prepare",
  "research"
]);

const WORK_ADJACENT_HOSTS = new Set([
  "chatgpt.com",
  "claude.ai",
  "developer.mozilla.org",
  "docs.github.com",
  "github.com",
  "google.com",
  "stackoverflow.com"
]);

const DISTRACTING_HOSTS = new Set([
  "facebook.com",
  "instagram.com",
  "netflix.com",
  "reddit.com",
  "tiktok.com",
  "twitch.tv",
  "twitter.com",
  "x.com",
  "youtube.com"
]);

const DISTRACTING_TITLE_TERMS = new Set([
  "compilation",
  "minecraft",
  "reaction",
  "shorts",
  "trailer",
  "viral"
]);

function tokenize(value: string): Set<string> {
  return new Set(
    value
      .toLowerCase()
      .split(/[^a-z0-9]+/u)
      .map((token) => token.trim())
      .filter((token) => token.length > 2 && !STOP_WORDS.has(token))
  );
}

function urlText(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname} ${parsed.pathname.replaceAll("/", " ")}`;
  } catch {
    return url;
  }
}

function countOverlap(intentTokens: Set<string>, contentTokens: Set<string>): number {
  let overlap = 0;
  for (const token of intentTokens) {
    if (contentTokens.has(token)) overlap += 1;
  }
  return overlap;
}

export function classifyWithHeuristic(input: ClassifierInput): DriftClassification {
  const host = normalizeHost(input.event.url);
  const intentTokens = tokenize(input.intent);
  const contentTokens = tokenize(`${input.event.title} ${urlText(input.event.url)}`);
  const titleTokens = tokenize(input.event.title);
  const overlap = countOverlap(intentTokens, contentTokens);
  const isWorkAdjacent = WORK_ADJACENT_HOSTS.has(host);
  const isDistractingHost = DISTRACTING_HOSTS.has(host);
  const hasDistractingTitle = [...titleTokens].some((token) => DISTRACTING_TITLE_TERMS.has(token));
  const reasons: string[] = [];

  if (overlap >= 2) {
    reasons.push("strong title or URL overlap with intent");
    return { label: "aligned", score: 0.85, reasons };
  }

  if (overlap === 1) {
    reasons.push("weak overlap with intent");
    return { label: "maybe_related", score: 0.55, reasons };
  }

  if (isWorkAdjacent) {
    reasons.push("ambiguous work-adjacent host");
    return { label: "maybe_related", score: 0.45, reasons };
  }

  if (isDistractingHost && overlap === 0) {
    reasons.push("distracting host with no intent overlap");
    return { label: "drift", score: 0.82, reasons };
  }

  if (hasDistractingTitle && overlap === 0) {
    reasons.push("distracting title terms with no intent overlap");
    return { label: "drift", score: 0.72, reasons };
  }

  reasons.push("no meaningful intent overlap");
  return { label: "drift", score: 0.65, reasons };
}

export const heuristicClassifier: DriftClassifier = {
  classify: classifyWithHeuristic
};
```

- [ ] **Step 5: Run classifier tests**

Run:

```bash
pnpm --filter @drift-catcher/desktop test -- src/main/classifier/heuristicClassifier.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit**

Run:

```bash
git add apps/desktop/src/main/classifier
git commit -m "feat: add heuristic drift classifier" -m "Co-authored-by: OpenAI Codex <codex@openai.com>"
```

---

### Task 4: In-Memory Session Service

**Files:**
- Create: `apps/desktop/src/main/session/sessionService.ts`
- Create: `apps/desktop/src/main/session/sessionService.test.ts`

- [ ] **Step 1: Write failing session service tests**

Create `apps/desktop/src/main/session/sessionService.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import type { DriftClassification, TabActivityEvent } from "@drift-catcher/shared";
import { createSessionService } from "./sessionService";

function event(url = "https://www.youtube.com/watch?v=abc"): TabActivityEvent {
  return {
    id: "evt-1",
    activity: "activated",
    url,
    title: "Minecraft farm tutorial",
    occurredAt: "2026-05-03T16:00:00.000Z",
    source: {
      browser: "chrome",
      extensionVersion: "0.0.1"
    }
  };
}

const drift: DriftClassification = {
  label: "drift",
  score: 0.82,
  reasons: ["distracting host with no intent overlap"]
};

describe("createSessionService", () => {
  it("ignores tab activity while inactive", () => {
    const classifier = vi.fn(() => drift);
    const notifier = { notifyDrift: vi.fn() };
    const service = createSessionService({ classifier, notifier, now: () => new Date("2026-05-03T16:00:00.000Z") });

    service.handleTabActivity(event());

    expect(classifier).not.toHaveBeenCalled();
    expect(notifier.notifyDrift).not.toHaveBeenCalled();
    expect(service.getState().currentActivity).toBeNull();
  });

  it("classifies active session events and notifies on drift", () => {
    const classifier = vi.fn(() => drift);
    const notifier = { notifyDrift: vi.fn() };
    const service = createSessionService({ classifier, notifier, now: () => new Date("2026-05-03T16:00:00.000Z") });

    service.startSession("Prepare frontend system design interview");
    service.handleTabActivity(event());

    expect(classifier).toHaveBeenCalledWith({
      intent: "Prepare frontend system design interview",
      event: event()
    });
    expect(notifier.notifyDrift).toHaveBeenCalledTimes(1);
    expect(service.getState().latestClassification?.label).toBe("drift");
    expect(service.getState().lastNotificationAt).toBe("2026-05-03T16:00:00.000Z");
  });

  it("enforces a two minute notification cooldown by host", () => {
    const classifier = vi.fn(() => drift);
    const notifier = { notifyDrift: vi.fn() };
    let now = new Date("2026-05-03T16:00:00.000Z");
    const service = createSessionService({ classifier, notifier, now: () => now, cooldownMs: 120_000 });

    service.startSession("Prepare frontend system design interview");
    service.handleTabActivity(event("https://www.youtube.com/watch?v=abc"));
    now = new Date("2026-05-03T16:01:00.000Z");
    service.handleTabActivity(event("https://www.youtube.com/watch?v=def"));
    now = new Date("2026-05-03T16:02:01.000Z");
    service.handleTabActivity(event("https://www.youtube.com/watch?v=ghi"));

    expect(notifier.notifyDrift).toHaveBeenCalledTimes(2);
  });
});
```

- [ ] **Step 2: Run tests to verify failure**

Run:

```bash
pnpm --filter @drift-catcher/desktop test -- src/main/session/sessionService.test.ts
```

Expected: FAIL because `sessionService` does not exist.

- [ ] **Step 3: Implement session service**

Create `apps/desktop/src/main/session/sessionService.ts`:

```ts
import type { AppStateSnapshot, DriftClassification, TabActivityEvent, WebSocketStatus } from "@drift-catcher/shared";
import { normalizeHost } from "@drift-catcher/shared";
import type { ClassifierInput } from "../classifier/types";

export interface Notifier {
  notifyDrift(input: { intent: string; event: TabActivityEvent; classification: DriftClassification }): void;
}

export interface SessionServiceOptions {
  classifier: (input: ClassifierInput) => DriftClassification;
  notifier: Notifier;
  now: () => Date;
  cooldownMs?: number;
}

type Listener = (state: AppStateSnapshot) => void;

export interface SessionService {
  getState(): AppStateSnapshot;
  subscribe(listener: Listener): () => void;
  startSession(intent: string): AppStateSnapshot;
  stopSession(): AppStateSnapshot;
  setSocketStatus(status: WebSocketStatus, error?: string | null): AppStateSnapshot;
  handleTabActivity(event: TabActivityEvent): AppStateSnapshot;
}

export function createSessionService(options: SessionServiceOptions): SessionService {
  const cooldownMs = options.cooldownMs ?? 120_000;
  const listeners = new Set<Listener>();
  const notificationCooldowns = new Map<string, number>();
  let state: AppStateSnapshot = {
    sessionActive: false,
    intent: "",
    socketStatus: "disconnected",
    currentActivity: null,
    latestClassification: null,
    lastNotificationAt: null,
    lastError: null
  };

  function emit(): void {
    const snapshot = getState();
    for (const listener of listeners) listener(snapshot);
  }

  function getState(): AppStateSnapshot {
    return structuredClone(state);
  }

  function update(next: Partial<AppStateSnapshot>): AppStateSnapshot {
    state = { ...state, ...next };
    emit();
    return getState();
  }

  function notificationKey(event: TabActivityEvent): string {
    return normalizeHost(event.url) || event.url;
  }

  function canNotify(event: TabActivityEvent, at: Date): boolean {
    const key = notificationKey(event);
    const last = notificationCooldowns.get(key);
    return last === undefined || at.getTime() - last >= cooldownMs;
  }

  function rememberNotification(event: TabActivityEvent, at: Date): void {
    notificationCooldowns.set(notificationKey(event), at.getTime());
  }

  return {
    getState,
    subscribe(listener) {
      listeners.add(listener);
      listener(getState());
      return () => listeners.delete(listener);
    },
    startSession(intent) {
      return update({
        sessionActive: true,
        intent: intent.trim(),
        latestClassification: null,
        lastError: null
      });
    },
    stopSession() {
      notificationCooldowns.clear();
      return update({
        sessionActive: false,
        intent: "",
        latestClassification: null
      });
    },
    setSocketStatus(status, error = null) {
      return update({ socketStatus: status, lastError: error });
    },
    handleTabActivity(event) {
      if (!state.sessionActive || state.intent.trim().length === 0) {
        return getState();
      }

      const classification = options.classifier({ intent: state.intent, event });
      const next: Partial<AppStateSnapshot> = {
        currentActivity: event,
        latestClassification: classification,
        lastError: null
      };

      if (classification.label === "drift") {
        const at = options.now();
        if (canNotify(event, at)) {
          options.notifier.notifyDrift({ intent: state.intent, event, classification });
          rememberNotification(event, at);
          next.lastNotificationAt = at.toISOString();
        }
      }

      return update(next);
    }
  };
}
```

- [ ] **Step 4: Run session service tests**

Run:

```bash
pnpm --filter @drift-catcher/desktop test -- src/main/session/sessionService.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

Run:

```bash
git add apps/desktop/src/main/session
git commit -m "feat: add in-memory session service" -m "Co-authored-by: OpenAI Codex <codex@openai.com>"
```

---

### Task 5: Local WebSocket Tab Activity Server

**Files:**
- Create: `apps/desktop/src/main/ws/tabActivityServer.ts`
- Create: `apps/desktop/src/main/ws/tabActivityServer.test.ts`

- [ ] **Step 1: Write failing WebSocket tests**

Create `apps/desktop/src/main/ws/tabActivityServer.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import WebSocket from "ws";
import { createTabActivityServer, type TabActivityServer } from "./tabActivityServer";

let server: TabActivityServer | null = null;

afterEach(async () => {
  if (server) await server.stop();
  server = null;
});

const validMessage = {
  type: "tab_activity",
  payload: {
    id: "evt-1",
    activity: "activated",
    url: "https://developer.mozilla.org/en-US/docs/Web/CSS/flexbox",
    title: "Basic concepts of flexbox - CSS",
    occurredAt: "2026-05-03T16:00:00.000Z",
    source: {
      browser: "chrome",
      extensionVersion: "0.0.1"
    }
  }
};

function waitForOpen(socket: WebSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    socket.once("open", () => resolve());
    socket.once("error", reject);
  });
}

async function waitForAssertion(assertion: () => void): Promise<void> {
  const startedAt = Date.now();
  let lastError: unknown;
  while (Date.now() - startedAt < 500) {
    try {
      assertion();
      return;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  }
  throw lastError;
}

describe("createTabActivityServer", () => {
  it("ingests valid tab activity messages", async () => {
    const onEvent = vi.fn();
    server = createTabActivityServer({ port: 0, host: "127.0.0.1", onEvent });
    await server.start();

    const client = new WebSocket(`ws://127.0.0.1:${server.port()}`);
    await waitForOpen(client);
    client.send(JSON.stringify(validMessage));
    await waitForAssertion(() => expect(onEvent).toHaveBeenCalledTimes(1));

    expect(onEvent).toHaveBeenCalledWith(validMessage.payload);
    client.close();
  });

  it("drops malformed messages", async () => {
    const onEvent = vi.fn();
    const logger = { warn: vi.fn(), error: vi.fn(), info: vi.fn() };
    server = createTabActivityServer({ port: 0, host: "127.0.0.1", onEvent, logger });
    await server.start();

    const client = new WebSocket(`ws://127.0.0.1:${server.port()}`);
    await waitForOpen(client);
    client.send(JSON.stringify({ type: "tab_activity", payload: { url: "bad" } }));

    await waitForAssertion(() => expect(logger.warn).toHaveBeenCalled());
    expect(onEvent).not.toHaveBeenCalled();
    client.close();
  });
});
```

- [ ] **Step 2: Run tests to verify failure**

Run:

```bash
pnpm --filter @drift-catcher/desktop test -- src/main/ws/tabActivityServer.test.ts
```

Expected: FAIL because `tabActivityServer` does not exist.

- [ ] **Step 3: Implement WebSocket server**

Create `apps/desktop/src/main/ws/tabActivityServer.ts`:

```ts
import { validateInboundMessage, type TabActivityEvent, type WebSocketStatus } from "@drift-catcher/shared";
import { WebSocketServer } from "ws";

export interface Logger {
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

export interface TabActivityServerOptions {
  port: number;
  host: string;
  onEvent: (event: TabActivityEvent) => void;
  onStatus?: (status: WebSocketStatus, error?: string | null) => void;
  logger?: Logger;
}

export interface TabActivityServer {
  start(): Promise<void>;
  stop(): Promise<void>;
  port(): number;
}

const defaultLogger: Logger = {
  info: console.info,
  warn: console.warn,
  error: console.error
};

export function createTabActivityServer(options: TabActivityServerOptions): TabActivityServer {
  let server: WebSocketServer | null = null;
  const logger = options.logger ?? defaultLogger;

  return {
    start() {
      return new Promise((resolve, reject) => {
        server = new WebSocketServer({ port: options.port, host: options.host });

        server.once("listening", () => {
          options.onStatus?.("listening", null);
          logger.info(`Tab activity server listening on ${options.host}:${this.port()}`);
          resolve();
        });

        server.once("error", (error) => {
          options.onStatus?.("error", error.message);
          reject(error);
        });

        server.on("connection", (socket) => {
          options.onStatus?.("connected", null);
          socket.send(JSON.stringify({ type: "server_status", payload: { listening: true } }));

          socket.on("message", (raw) => {
            let parsed: unknown;
            try {
              parsed = JSON.parse(raw.toString());
            } catch {
              logger.warn("Dropped malformed WebSocket message: invalid JSON");
              return;
            }

            const result = validateInboundMessage(parsed);
            if (!result.ok) {
              logger.warn(`Dropped malformed WebSocket message: ${result.error}`);
              return;
            }

            options.onEvent(result.value.payload);
          });

          socket.on("close", () => {
            options.onStatus?.("disconnected", null);
          });
        });
      });
    },
    stop() {
      return new Promise((resolve, reject) => {
        if (!server) {
          resolve();
          return;
        }
        const activeServer = server;
        server = null;
        activeServer.close((error) => {
          if (error) reject(error);
          else resolve();
        });
      });
    },
    port() {
      const address = server?.address();
      if (typeof address === "object" && address !== null) return address.port;
      return options.port;
    }
  };
}
```

- [ ] **Step 4: Run WebSocket tests**

Run:

```bash
pnpm --filter @drift-catcher/desktop test -- src/main/ws/tabActivityServer.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

Run:

```bash
git add apps/desktop/src/main/ws
git commit -m "feat: ingest tab activity over websocket" -m "Co-authored-by: OpenAI Codex <codex@openai.com>"
```

---

### Task 6: Electron Runtime And Desktop UI

**Files:**
- Create: `apps/desktop/electron.vite.config.ts`
- Create: `apps/desktop/index.html`
- Create: `apps/desktop/src/main/index.ts`
- Create: `apps/desktop/src/main/notifications/electronNotifier.ts`
- Create: `apps/desktop/src/preload/index.ts`
- Create: `apps/desktop/src/renderer/main.tsx`
- Create: `apps/desktop/src/renderer/App.tsx`
- Create: `apps/desktop/src/renderer/viewModel.ts`
- Create: `apps/desktop/src/renderer/viewModel.test.ts`
- Create: `apps/desktop/src/renderer/styles.css`
- Create: `apps/desktop/src/types/global.d.ts`

- [ ] **Step 1: Write failing renderer view-model tests**

Create `apps/desktop/src/renderer/viewModel.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import type { AppStateSnapshot } from "@drift-catcher/shared";
import { activityHost, classificationText, sessionButtonLabel } from "./viewModel";

const state: AppStateSnapshot = {
  sessionActive: false,
  intent: "",
  socketStatus: "listening",
  currentActivity: {
    id: "evt-1",
    activity: "activated",
    url: "https://www.youtube.com/watch?v=abc",
    title: "Minecraft farm tutorial",
    occurredAt: "2026-05-03T16:00:00.000Z",
    source: { browser: "chrome", extensionVersion: "0.0.1" }
  },
  latestClassification: { label: "drift", score: 0.82, reasons: ["distracting host with no intent overlap"] },
  lastNotificationAt: "2026-05-03T16:00:00.000Z",
  lastError: null
};

describe("renderer view model", () => {
  it("formats activity host", () => {
    expect(activityHost(state)).toBe("youtube.com");
  });

  it("formats classification text", () => {
    expect(classificationText(state)).toBe("Drift");
  });

  it("chooses session button label", () => {
    expect(sessionButtonLabel({ ...state, sessionActive: true })).toBe("Stop Session");
    expect(sessionButtonLabel({ ...state, sessionActive: false })).toBe("Start Session");
  });
});
```

- [ ] **Step 2: Run test to verify failure**

Run:

```bash
pnpm --filter @drift-catcher/desktop test -- src/renderer/viewModel.test.ts
```

Expected: FAIL because `viewModel` does not exist.

- [ ] **Step 3: Implement renderer view-model helpers**

Create `apps/desktop/src/renderer/viewModel.ts`:

```ts
import type { AppStateSnapshot } from "@drift-catcher/shared";
import { normalizeHost } from "@drift-catcher/shared";

export function activityHost(state: AppStateSnapshot): string {
  return state.currentActivity ? normalizeHost(state.currentActivity.url) : "No activity yet";
}

export function classificationText(state: AppStateSnapshot): string {
  const label = state.latestClassification?.label;
  if (!label) return "No classification yet";
  if (label === "maybe_related") return "Maybe Related";
  return label[0].toUpperCase() + label.slice(1);
}

export function sessionButtonLabel(state: AppStateSnapshot): string {
  return state.sessionActive ? "Stop Session" : "Start Session";
}
```

- [ ] **Step 4: Run renderer helper test**

Run:

```bash
pnpm --filter @drift-catcher/desktop test -- src/renderer/viewModel.test.ts
```

Expected: PASS.

- [ ] **Step 5: Add Electron Vite configuration**

Create `apps/desktop/electron.vite.config.ts`:

```ts
import react from "@vitejs/plugin-react";
import { defineConfig, externalizeDepsPlugin } from "electron-vite";

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()]
  },
  preload: {
    plugins: [externalizeDepsPlugin()]
  },
  renderer: {
    plugins: [react()]
  }
});
```

Create `apps/desktop/index.html`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Drift Catcher</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/renderer/main.tsx"></script>
  </body>
</html>
```

- [ ] **Step 6: Add Electron notification adapter**

Create `apps/desktop/src/main/notifications/electronNotifier.ts`:

```ts
import { Notification } from "electron";
import type { Notifier } from "../session/sessionService";

export function createElectronNotifier(): Notifier {
  return {
    notifyDrift({ intent }) {
      if (!Notification.isSupported()) return;
      new Notification({
        title: "Drift Catcher",
        body: `This may be unrelated to: "${intent}"`
      }).show();
    }
  };
}
```

- [ ] **Step 7: Add Electron main process composition**

Create `apps/desktop/src/main/index.ts`:

```ts
import { app, BrowserWindow, ipcMain } from "electron";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { AppStateSnapshot } from "@drift-catcher/shared";
import { heuristicClassifier } from "./classifier/heuristicClassifier";
import { createElectronNotifier } from "./notifications/electronNotifier";
import { createSessionService } from "./session/sessionService";
import { createTabActivityServer } from "./ws/tabActivityServer";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let mainWindow: BrowserWindow | null = null;

const sessionService = createSessionService({
  classifier: heuristicClassifier.classify,
  notifier: createElectronNotifier(),
  now: () => new Date()
});

function broadcastState(state: AppStateSnapshot): void {
  mainWindow?.webContents.send("app-state:changed", state);
}

sessionService.subscribe(broadcastState);

const tabServer = createTabActivityServer({
  port: 3784,
  host: "127.0.0.1",
  onEvent: (event) => sessionService.handleTabActivity(event),
  onStatus: (status, error) => sessionService.setSocketStatus(status, error)
});

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 720,
    height: 560,
    title: "Drift Catcher",
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, "../renderer/index.html"));
  }
}

ipcMain.handle("app-state:get", () => sessionService.getState());
ipcMain.handle("session:start", (_event, intent: string) => sessionService.startSession(intent));
ipcMain.handle("session:stop", () => sessionService.stopSession());

app.whenReady().then(async () => {
  createWindow();
  try {
    await tabServer.start();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to start WebSocket server";
    sessionService.setSocketStatus("error", message);
  }
});

app.on("window-all-closed", async () => {
  await tabServer.stop();
  if (process.platform !== "darwin") app.quit();
});
```

- [ ] **Step 8: Add preload bridge and types**

Create `apps/desktop/src/preload/index.ts`:

```ts
import { contextBridge, ipcRenderer } from "electron";
import type { AppStateSnapshot } from "@drift-catcher/shared";

const api = {
  getState: () => ipcRenderer.invoke("app-state:get") as Promise<AppStateSnapshot>,
  startSession: (intent: string) => ipcRenderer.invoke("session:start", intent) as Promise<AppStateSnapshot>,
  stopSession: () => ipcRenderer.invoke("session:stop") as Promise<AppStateSnapshot>,
  onStateChange: (callback: (state: AppStateSnapshot) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, state: AppStateSnapshot) => callback(state);
    ipcRenderer.on("app-state:changed", listener);
    return () => ipcRenderer.removeListener("app-state:changed", listener);
  }
};

contextBridge.exposeInMainWorld("driftCatcher", api);
```

Create `apps/desktop/src/types/global.d.ts`:

```ts
import type { AppStateSnapshot } from "@drift-catcher/shared";

declare global {
  interface Window {
    driftCatcher: {
      getState(): Promise<AppStateSnapshot>;
      startSession(intent: string): Promise<AppStateSnapshot>;
      stopSession(): Promise<AppStateSnapshot>;
      onStateChange(callback: (state: AppStateSnapshot) => void): () => void;
    };
  }
}

export {};
```

- [ ] **Step 9: Add compact renderer UI**

Create `apps/desktop/src/renderer/main.tsx`:

```tsx
import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
```

Create `apps/desktop/src/renderer/App.tsx`:

```tsx
import { FormEvent, useEffect, useState } from "react";
import type { AppStateSnapshot } from "@drift-catcher/shared";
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

export function App() {
  const [state, setState] = useState<AppStateSnapshot>(initialState);
  const [intent, setIntent] = useState("");

  useEffect(() => {
    window.driftCatcher.getState().then((snapshot) => {
      setState(snapshot);
      setIntent(snapshot.intent);
    });
    return window.driftCatcher.onStateChange((snapshot) => {
      setState(snapshot);
      setIntent(snapshot.intent);
    });
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state.sessionActive) {
      setState(await window.driftCatcher.stopSession());
      setIntent("");
      return;
    }
    const trimmed = intent.trim();
    if (trimmed.length === 0) return;
    setState(await window.driftCatcher.startSession(trimmed));
  }

  return (
    <main className="app-shell">
      <header>
        <p className="eyebrow">Drift Catcher</p>
        <h1>I catch your drift.</h1>
      </header>

      <form className="session-form" onSubmit={submit}>
        <label htmlFor="intent">Current focus</label>
        <div className="intent-row">
          <input
            id="intent"
            value={intent}
            disabled={state.sessionActive}
            onChange={(event) => setIntent(event.target.value)}
            aria-label="Current focus intent"
          />
          <button type="submit">{sessionButtonLabel(state)}</button>
        </div>
      </form>

      <section className="status-grid" aria-label="Session status">
        <div>
          <span>Session</span>
          <strong>{state.sessionActive ? "Active" : "Idle"}</strong>
        </div>
        <div>
          <span>WebSocket</span>
          <strong>{state.socketStatus}</strong>
        </div>
        <div>
          <span>Classification</span>
          <strong>{classificationText(state)}</strong>
        </div>
      </section>

      <section className="activity-panel" aria-label="Current activity">
        <span>Current activity</span>
        <h2>{state.currentActivity?.title || "No tab activity yet"}</h2>
        <p>{activityHost(state)}</p>
      </section>

      <section className="activity-panel" aria-label="Notification state">
        <span>Last notification</span>
        <h2>{state.lastNotificationAt ? new Date(state.lastNotificationAt).toLocaleTimeString() : "None"}</h2>
        <p>{state.lastError ?? "Ready"}</p>
      </section>
    </main>
  );
}
```

Create `apps/desktop/src/renderer/styles.css`:

```css
:root {
  color: #1f2328;
  background: #f6f8fa;
  font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}

* {
  box-sizing: border-box;
}

body {
  margin: 0;
}

button,
input {
  font: inherit;
}

.app-shell {
  min-height: 100vh;
  padding: 32px;
}

.eyebrow,
.activity-panel span,
.status-grid span,
.session-form label {
  color: #57606a;
  display: block;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0;
  text-transform: uppercase;
}

h1 {
  font-size: 34px;
  line-height: 1.1;
  margin: 8px 0 28px;
}

.session-form {
  margin-bottom: 22px;
}

.intent-row {
  display: grid;
  gap: 10px;
  grid-template-columns: 1fr 150px;
  margin-top: 8px;
}

input {
  border: 1px solid #d0d7de;
  border-radius: 8px;
  min-width: 0;
  padding: 12px 14px;
}

button {
  background: #0969da;
  border: 0;
  border-radius: 8px;
  color: #fff;
  cursor: pointer;
  font-weight: 700;
  padding: 12px 14px;
}

.status-grid {
  display: grid;
  gap: 12px;
  grid-template-columns: repeat(3, 1fr);
  margin-bottom: 14px;
}

.status-grid div,
.activity-panel {
  background: #fff;
  border: 1px solid #d0d7de;
  border-radius: 8px;
  padding: 16px;
}

.status-grid strong {
  display: block;
  margin-top: 8px;
}

.activity-panel {
  margin-top: 12px;
}

.activity-panel h2 {
  font-size: 18px;
  line-height: 1.3;
  margin: 8px 0;
  overflow-wrap: anywhere;
}

.activity-panel p {
  color: #57606a;
  margin: 0;
  overflow-wrap: anywhere;
}
```

- [ ] **Step 10: Verify desktop tests, typecheck, and build**

Run:

```bash
pnpm --filter @drift-catcher/desktop test
pnpm --filter @drift-catcher/desktop typecheck
pnpm --filter @drift-catcher/desktop build
```

Expected: all three commands pass.

- [ ] **Step 11: Commit**

Run:

```bash
git add apps/desktop
git commit -m "feat: add desktop session app" -m "Co-authored-by: OpenAI Codex <codex@openai.com>"
```

---

### Task 7: Extension Event Shaping And Socket Client

**Files:**
- Create: `apps/extension/src/background/tabEvents.ts`
- Create: `apps/extension/src/background/tabEvents.test.ts`
- Create: `apps/extension/src/background/socketClient.ts`

- [ ] **Step 1: Write failing tab event shaping tests**

Create `apps/extension/src/background/tabEvents.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { buildTabActivityMessage } from "./tabEvents";

describe("buildTabActivityMessage", () => {
  it("builds a valid tab activity message from a Chrome tab", () => {
    const message = buildTabActivityMessage({
      tab: {
        id: 10,
        url: "https://developer.mozilla.org/en-US/docs/Web/CSS/flexbox",
        title: "Basic concepts of flexbox - CSS"
      },
      activity: "activated",
      occurredAt: new Date("2026-05-03T16:00:00.000Z"),
      extensionVersion: "0.0.1"
    });

    expect(message).toEqual({
      type: "tab_activity",
      payload: {
        id: "tab-10-1777824000000-activated",
        activity: "activated",
        url: "https://developer.mozilla.org/en-US/docs/Web/CSS/flexbox",
        title: "Basic concepts of flexbox - CSS",
        occurredAt: "2026-05-03T16:00:00.000Z",
        source: {
          browser: "chrome",
          extensionVersion: "0.0.1"
        }
      }
    });
  });

  it("returns null when a tab has no URL", () => {
    expect(
      buildTabActivityMessage({
        tab: { id: 10, title: "No URL" },
        activity: "activated",
        occurredAt: new Date("2026-05-03T16:00:00.000Z"),
        extensionVersion: null
      })
    ).toBeNull();
  });
});
```

- [ ] **Step 2: Run tests to verify failure**

Run:

```bash
pnpm --filter @drift-catcher/extension test -- src/background/tabEvents.test.ts
```

Expected: FAIL because `tabEvents` does not exist.

- [ ] **Step 3: Implement tab event shaping**

Create `apps/extension/src/background/tabEvents.ts`:

```ts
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
  if (!input.tab.url || input.tab.id === undefined) return null;

  return {
    type: "tab_activity",
    payload: {
      id: `tab-${input.tab.id}-${input.occurredAt.getTime()}-${input.activity}`,
      activity: input.activity,
      url: input.tab.url,
      title: input.tab.title ?? "",
      occurredAt: input.occurredAt.toISOString(),
      source: {
        browser: "chrome",
        extensionVersion: input.extensionVersion
      }
    }
  };
}
```

- [ ] **Step 4: Implement reconnecting socket client**

Create `apps/extension/src/background/socketClient.ts`:

```ts
import type { TabActivityMessage } from "@drift-catcher/shared";

export type ExtensionConnectionStatus = "connected" | "disconnected" | "connecting";

export interface SocketClientOptions {
  url: string;
  onStatus: (status: ExtensionConnectionStatus) => void;
}

export class LocalSocketClient {
  private socket: WebSocket | null = null;
  private reconnectTimer: number | null = null;

  constructor(private readonly options: SocketClientOptions) {}

  connect(): void {
    if (this.socket?.readyState === WebSocket.OPEN || this.socket?.readyState === WebSocket.CONNECTING) return;

    this.options.onStatus("connecting");
    this.socket = new WebSocket(this.options.url);

    this.socket.addEventListener("open", () => {
      this.options.onStatus("connected");
    });

    this.socket.addEventListener("close", () => {
      this.options.onStatus("disconnected");
      this.scheduleReconnect();
    });

    this.socket.addEventListener("error", () => {
      this.options.onStatus("disconnected");
      this.socket?.close();
    });
  }

  send(message: TabActivityMessage): void {
    this.connect();
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(message));
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null) return;
    this.reconnectTimer = self.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, 1500);
  }
}
```

- [ ] **Step 5: Run extension tests**

Run:

```bash
pnpm --filter @drift-catcher/extension test -- src/background/tabEvents.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit**

Run:

```bash
git add apps/extension/src/background/tabEvents.ts apps/extension/src/background/tabEvents.test.ts apps/extension/src/background/socketClient.ts
git commit -m "feat: shape extension tab activity events" -m "Co-authored-by: OpenAI Codex <codex@openai.com>"
```

---

### Task 8: Chrome Extension Background And Popup

**Files:**
- Create: `apps/extension/vite.config.ts`
- Create: `apps/extension/public/manifest.json`
- Create: `apps/extension/popup.html`
- Create: `apps/extension/src/background/index.ts`
- Create: `apps/extension/src/popup/main.tsx`
- Create: `apps/extension/src/popup/Popup.tsx`
- Create: `apps/extension/src/popup/styles.css`

- [ ] **Step 1: Add Vite extension build config**

Create `apps/extension/vite.config.ts`:

```ts
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      input: {
        popup: "popup.html",
        background: "src/background/index.ts"
      },
      output: {
        entryFileNames: "[name].js"
      }
    }
  }
});
```

- [ ] **Step 2: Add Chrome manifest**

Create `apps/extension/public/manifest.json`:

```json
{
  "manifest_version": 3,
  "name": "Drift Catcher",
  "description": "Streams active tab title and URL to the local Drift Catcher desktop app.",
  "version": "0.0.1",
  "permissions": ["storage", "tabs"],
  "background": {
    "service_worker": "background.js",
    "type": "module"
  },
  "action": {
    "default_popup": "popup.html",
    "default_title": "Drift Catcher"
  }
}
```

- [ ] **Step 3: Implement background service worker**

Create `apps/extension/src/background/index.ts`:

```ts
import { buildTabActivityMessage } from "./tabEvents";
import { LocalSocketClient, type ExtensionConnectionStatus } from "./socketClient";

const SOCKET_URL = "ws://localhost:3784";

const client = new LocalSocketClient({
  url: SOCKET_URL,
  onStatus: (status) => {
    void chrome.storage.local.set({ connectionStatus: status });
  }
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
    lastSentAt: new Date().toISOString()
  });
}

async function sendActiveTab(activity: "activated" | "updated"): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const message = buildTabActivityMessage({
    tab,
    activity,
    occurredAt: new Date(),
    extensionVersion: extensionVersion()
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
```

- [ ] **Step 4: Add popup HTML entry**

Create `apps/extension/popup.html`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Drift Catcher</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/popup/main.tsx"></script>
  </body>
</html>
```

- [ ] **Step 5: Add popup React UI**

Create `apps/extension/src/popup/main.tsx`:

```tsx
import React from "react";
import { createRoot } from "react-dom/client";
import { Popup } from "./Popup";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Popup />
  </React.StrictMode>
);
```

Create `apps/extension/src/popup/Popup.tsx`:

```tsx
import { useEffect, useState } from "react";
import { normalizeHost } from "@drift-catcher/shared";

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
  lastSentAt: ""
};

export function Popup() {
  const [state, setState] = useState(initialState);

  useEffect(() => {
    chrome.storage.local.get(initialState).then((value) => setState(value as PopupState));
    const listener = (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => {
      if (areaName !== "local") return;
      setState((current) => {
        const next = { ...current };
        for (const key of Object.keys(initialState) as Array<keyof PopupState>) {
          if (changes[key]) next[key] = changes[key].newValue ?? "";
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
```

Create `apps/extension/src/popup/styles.css`:

```css
:root {
  color: #1f2328;
  font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
}

* {
  box-sizing: border-box;
}

body {
  margin: 0;
  min-width: 320px;
}

.popup {
  padding: 16px;
}

header {
  align-items: center;
  display: flex;
  justify-content: space-between;
  margin-bottom: 16px;
}

header span,
section span {
  color: #57606a;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0;
  text-transform: uppercase;
}

header strong {
  background: #ddf4ff;
  border: 1px solid #54aeff;
  border-radius: 999px;
  color: #0969da;
  font-size: 12px;
  padding: 4px 8px;
}

h1 {
  font-size: 16px;
  line-height: 1.3;
  margin: 8px 0;
  overflow-wrap: anywhere;
}

p,
footer {
  color: #57606a;
  font-size: 13px;
  line-height: 1.4;
  margin: 0;
  overflow-wrap: anywhere;
}

footer {
  border-top: 1px solid #d0d7de;
  margin-top: 16px;
  padding-top: 12px;
}
```

- [ ] **Step 6: Verify extension tests, typecheck, and build**

Run:

```bash
pnpm --filter @drift-catcher/extension test
pnpm --filter @drift-catcher/extension typecheck
pnpm --filter @drift-catcher/extension build
```

Expected: all three commands pass and `apps/extension/dist/manifest.json` exists.

- [ ] **Step 7: Commit**

Run:

```bash
git add apps/extension
git commit -m "feat: add chrome extension shell" -m "Co-authored-by: OpenAI Codex <codex@openai.com>"
```

---

### Task 9: Local Setup Docs And Manual Verification

**Files:**
- Create: `README.md`

- [ ] **Step 1: Write README**

Create `README.md`:

```md
# Drift Catcher

Drift Catcher is a lightweight intent-aware Mac desktop companion and Chrome extension. The first MVP tracks the current focus intent in memory, receives active Chrome tab URL/title events over a local WebSocket, classifies likely drift with a deterministic heuristic, and sends neutral native macOS notifications.

## Requirements

- Node.js
- pnpm
- Google Chrome
- macOS for native notification verification

## Install

```bash
pnpm install
```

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

The extension sends only active tab URL, active tab title, activity kind, and timestamp to the local desktop app. It does not read page text, screenshots, keystrokes, forms, private messages, or arbitrary DOM content.

## Deferred

SQLite persistence, LLM providers, session recaps, save-for-later, notification action buttons, page text snippets, mobile apps, and deep OS monitoring are outside this MVP.
```

- [ ] **Step 2: Run all automated verification**

Run:

```bash
pnpm test
pnpm typecheck
pnpm build
```

Expected: all commands pass.

- [ ] **Step 3: Commit**

Run:

```bash
git add README.md
git commit -m "docs: add local mvp setup" -m "Co-authored-by: OpenAI Codex <codex@openai.com>"
```

---

### Task 10: Final End-To-End Check

**Files:**
- Modify after verification only when commands reveal concrete issues in existing files.

- [ ] **Step 1: Run full automated checks**

Run:

```bash
pnpm test
pnpm typecheck
pnpm build
```

Expected: all commands pass.

- [ ] **Step 2: Start the desktop app**

Run:

```bash
pnpm dev:desktop
```

Expected: Electron opens a compact Drift Catcher window and the UI shows WebSocket status `listening`.

- [ ] **Step 3: Build and load extension**

Run:

```bash
pnpm build:extension
```

Expected: `apps/extension/dist/manifest.json` exists. Load `apps/extension/dist` in Chrome as an unpacked extension.

- [ ] **Step 4: Verify aligned and drift behavior manually**

Use this sequence:

```text
Intent: Prepare frontend system design interview
Aligned page: https://developer.mozilla.org/en-US/docs/Web/CSS
Drift page: https://www.youtube.com/results?search_query=minecraft+farm+tutorial
```

Expected:

- Related page updates desktop current activity and does not notify as drift.
- YouTube Minecraft page updates desktop current activity and sends `This may be unrelated to: "Prepare frontend system design interview"`.
- Repeated YouTube tab updates within two minutes do not send repeated notifications.
- Stopping the session suppresses later notifications.

- [ ] **Step 5: Inspect git status**

Run:

```bash
git status --short
```

Expected: no unexpected untracked or modified files except build outputs ignored by `.gitignore`.

- [ ] **Step 6: Commit final fixes when verification required edits**

If Step 1 through Step 5 required code fixes, commit those exact files:

```bash
git add package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json packages/shared apps/desktop apps/extension README.md docs/superpowers
git commit -m "fix: complete mvp verification" -m "Co-authored-by: OpenAI Codex <codex@openai.com>"
```

If no fixes were required, do not create an empty commit.
