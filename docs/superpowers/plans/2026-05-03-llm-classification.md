# LLM Classification Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add cloud-first LLM drift classification with a local-ready provider boundary, heuristic fallback, and stale-tab notification protection.

**Architecture:** Convert the desktop classifier seam to async and let the session service gate late results with a monotonically increasing request id. Add an OpenAI classifier behind a provider factory, wrap it with timeout/fallback behavior, and keep the existing heuristic as the local/fallback classifier.

**Tech Stack:** TypeScript, Electron main process, Vitest, OpenAI Node SDK, pnpm workspace.

---

## File Structure

- Modify `apps/desktop/package.json`: add the `openai` runtime dependency.
- Modify `apps/desktop/src/main/classifier/types.ts`: make `DriftClassifier.classify` async and accept an optional `AbortSignal`.
- Modify `apps/desktop/src/main/classifier/heuristicClassifier.ts`: keep `classifyWithHeuristic` synchronous for tests and expose async `heuristicClassifier.classify`.
- Create `apps/desktop/src/main/classifier/classificationValidation.ts`: validate unknown provider output into `DriftClassification`.
- Create `apps/desktop/src/main/classifier/openAiClassifier.ts`: implement OpenAI structured-output classification.
- Create `apps/desktop/src/main/classifier/providerFactory.ts`: select OpenAI when configured and heuristic otherwise.
- Modify `apps/desktop/src/main/session/sessionService.ts`: make tab handling async internally, debounce classification, ignore stale results, and notify only for fresh drift results.
- Modify `apps/desktop/src/main/index.ts`: wire the provider factory instead of the heuristic classifier directly.
- Modify `apps/desktop/src/main/classifier/heuristicClassifier.test.ts`: update expectations for async classifier wrapper while preserving sync helper tests.
- Create `apps/desktop/src/main/classifier/classificationValidation.test.ts`: cover valid and invalid provider output.
- Create `apps/desktop/src/main/classifier/providerFactory.test.ts`: cover provider selection and fallback wrapping.
- Create `apps/desktop/src/main/classifier/openAiClassifier.test.ts`: cover request shape, valid output, invalid output, and abort/timeout propagation using a fake client.
- Modify `apps/desktop/src/main/session/sessionService.test.ts`: update existing tests to await async classification and add stale-result tests.
- Modify `README.md`: document `OPENAI_API_KEY`, default provider behavior, fallback behavior, and fast-tab stale suppression.

---

### Task 1: Async Classifier Contract

**Files:**
- Modify: `apps/desktop/src/main/classifier/types.ts`
- Modify: `apps/desktop/src/main/classifier/heuristicClassifier.ts`
- Modify: `apps/desktop/src/main/classifier/heuristicClassifier.test.ts`

- [ ] **Step 1: Update the classifier type**

Change `apps/desktop/src/main/classifier/types.ts` to:

```ts
import type { DriftClassification, TabActivityEvent } from "@drift-catcher/shared";

export interface ClassifierInput {
  intent: string;
  event: TabActivityEvent;
}

export interface DriftClassifier {
  classify(input: ClassifierInput, signal?: AbortSignal): Promise<DriftClassification>;
}
```

- [ ] **Step 2: Update the heuristic wrapper**

Keep `classifyWithHeuristic` unchanged and update only the exported wrapper in `apps/desktop/src/main/classifier/heuristicClassifier.ts`:

```ts
export const heuristicClassifier: DriftClassifier = {
  classify: async (input) => classifyWithHeuristic(input)
};
```

- [ ] **Step 3: Add an async wrapper test**

Append this test to `apps/desktop/src/main/classifier/heuristicClassifier.test.ts` and update the import:

```ts
import { classifyWithHeuristic, heuristicClassifier } from "./heuristicClassifier";

it("exposes the heuristic through the async classifier interface", async () => {
  await expect(
    heuristicClassifier.classify({
      intent: "Prepare frontend system design interview",
      event: event({
        url: "https://www.greatfrontend.com/system-design",
        title: "Frontend system design interview guide"
      })
    })
  ).resolves.toMatchObject({
    label: "aligned"
  });
});
```

- [ ] **Step 4: Run the classifier tests**

Run:

```bash
pnpm --filter @drift-catcher/desktop test -- src/main/classifier/heuristicClassifier.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/desktop/src/main/classifier/types.ts apps/desktop/src/main/classifier/heuristicClassifier.ts apps/desktop/src/main/classifier/heuristicClassifier.test.ts
git commit -m "refactor: make classifier contract async" -m "Co-authored-by: OpenAI Codex <codex@openai.com>"
```

---

### Task 2: Classification Output Validation

**Files:**
- Create: `apps/desktop/src/main/classifier/classificationValidation.ts`
- Create: `apps/desktop/src/main/classifier/classificationValidation.test.ts`

- [ ] **Step 1: Write failing validation tests**

Create `apps/desktop/src/main/classifier/classificationValidation.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { parseDriftClassification } from "./classificationValidation";

describe("parseDriftClassification", () => {
  it("accepts valid provider output", () => {
    const result = parseDriftClassification({
      label: "maybe_related",
      score: 0.61,
      reasons: ["The page is a work tool but the title is broad."]
    });

    expect(result).toEqual({
      label: "maybe_related",
      score: 0.61,
      reasons: ["The page is a work tool but the title is broad."]
    });
  });

  it("clamps scores and limits reasons", () => {
    const result = parseDriftClassification({
      label: "drift",
      score: 2,
      reasons: ["one", "two", "three", "four"]
    });

    expect(result).toEqual({
      label: "drift",
      score: 1,
      reasons: ["one", "two", "three"]
    });
  });

  it("rejects invalid labels", () => {
    expect(() =>
      parseDriftClassification({
        label: "off_task",
        score: 0.8,
        reasons: ["unsupported label"]
      })
    ).toThrow("classification.label must be aligned, maybe_related, or drift");
  });

  it("rejects missing reasons", () => {
    expect(() =>
      parseDriftClassification({
        label: "aligned",
        score: 0.8,
        reasons: []
      })
    ).toThrow("classification.reasons must contain one to three strings");
  });
});
```

- [ ] **Step 2: Run the failing validation tests**

Run:

```bash
pnpm --filter @drift-catcher/desktop test -- src/main/classifier/classificationValidation.test.ts
```

Expected: FAIL because `classificationValidation.ts` does not exist.

- [ ] **Step 3: Implement validation**

Create `apps/desktop/src/main/classifier/classificationValidation.ts`:

```ts
import type { DriftClassification, DriftClassificationLabel } from "@drift-catcher/shared";

const LABELS = new Set<DriftClassificationLabel>(["aligned", "maybe_related", "drift"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function clampScore(score: number): number {
  if (score < 0) return 0;
  if (score > 1) return 1;
  return score;
}

export function parseDriftClassification(value: unknown): DriftClassification {
  if (!isRecord(value)) {
    throw new Error("classification must be an object");
  }

  if (typeof value.label !== "string" || !LABELS.has(value.label as DriftClassificationLabel)) {
    throw new Error("classification.label must be aligned, maybe_related, or drift");
  }

  if (typeof value.score !== "number" || !Number.isFinite(value.score)) {
    throw new Error("classification.score must be a finite number");
  }

  if (
    !Array.isArray(value.reasons) ||
    value.reasons.length < 1 ||
    value.reasons.length > 3 ||
    !value.reasons.every((reason) => typeof reason === "string" && reason.trim().length > 0)
  ) {
    throw new Error("classification.reasons must contain one to three strings");
  }

  return {
    label: value.label as DriftClassificationLabel,
    score: clampScore(value.score),
    reasons: value.reasons.slice(0, 3).map((reason) => reason.trim())
  };
}
```

- [ ] **Step 4: Run validation tests**

Run:

```bash
pnpm --filter @drift-catcher/desktop test -- src/main/classifier/classificationValidation.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/desktop/src/main/classifier/classificationValidation.ts apps/desktop/src/main/classifier/classificationValidation.test.ts
git commit -m "feat: validate drift classification output" -m "Co-authored-by: OpenAI Codex <codex@openai.com>"
```

---

### Task 3: Async Session Classification And Stale Result Suppression

**Files:**
- Modify: `apps/desktop/src/main/session/sessionService.ts`
- Modify: `apps/desktop/src/main/session/sessionService.test.ts`

- [ ] **Step 1: Convert existing session tests to async**

In `apps/desktop/src/main/session/sessionService.test.ts`:

- Change classifier stubs from `vi.fn(() => drift)` to `vi.fn(async () => drift)`.
- Change tests that call `service.handleTabActivity(...)` and then assert classification/notification state to `async` tests that `await service.handleTabActivity(...)`.
- Keep the inactive test synchronous only if it asserts that the classifier is not called and does not need async state.

Example conversion:

```ts
it("classifies active session events and notifies on drift", async () => {
  const classifier = vi.fn(async () => drift);
  const notifier = { notifyDrift: vi.fn() };
  const service = createSessionService({ classifier, notifier, now: () => new Date("2026-05-03T16:00:00.000Z") });

  service.startSession("Prepare frontend system design interview");
  await service.handleTabActivity(event());

  expect(classifier).toHaveBeenCalledWith(
    {
      intent: "Prepare frontend system design interview",
      event: event()
    },
    expect.any(AbortSignal)
  );
  expect(notifier.notifyDrift).toHaveBeenCalledTimes(1);
  expect(service.getState().latestClassification?.label).toBe("drift");
  expect(service.getState().lastNotificationAt).toBe("2026-05-03T16:00:00.000Z");
});
```

- [ ] **Step 2: Add stale-result tests**

Append these tests to `apps/desktop/src/main/session/sessionService.test.ts`:

```ts
function deferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
} {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}

it("does not notify when an old drift result returns after a newer aligned tab", async () => {
  const first = deferred<DriftClassification>();
  const classifier = vi
    .fn<(input: { intent: string; event: TabActivityEvent }, signal?: AbortSignal) => Promise<DriftClassification>>()
    .mockReturnValueOnce(first.promise)
    .mockResolvedValueOnce(aligned);
  const notifier = { notifyDrift: vi.fn() };
  const service = createSessionService({ classifier, notifier, now: () => new Date("2026-05-03T16:00:00.000Z") });

  service.startSession("Prepare frontend system design interview");
  const oldRequest = service.handleTabActivity(event("https://www.youtube.com/watch?v=abc"));
  await service.handleTabActivity({
    ...event("https://developer.mozilla.org/en-US/docs/Web/CSS"),
    id: "evt-2",
    title: "CSS layout documentation"
  });

  first.resolve(drift);
  await oldRequest;

  expect(notifier.notifyDrift).not.toHaveBeenCalled();
  expect(service.getState().currentActivity?.id).toBe("evt-2");
  expect(service.getState().latestClassification?.label).toBe("aligned");
});

it("does not apply a classification result after the session stops", async () => {
  const pending = deferred<DriftClassification>();
  const classifier = vi.fn(async () => pending.promise);
  const notifier = { notifyDrift: vi.fn() };
  const service = createSessionService({ classifier, notifier, now: () => new Date("2026-05-03T16:00:00.000Z") });

  service.startSession("Prepare frontend system design interview");
  const request = service.handleTabActivity(event());
  service.stopSession();

  pending.resolve(drift);
  await request;

  expect(notifier.notifyDrift).not.toHaveBeenCalled();
  expect(service.getState().sessionActive).toBe(false);
  expect(service.getState().latestClassification).toBeNull();
});
```

- [ ] **Step 3: Run session tests to confirm failure**

Run:

```bash
pnpm --filter @drift-catcher/desktop test -- src/main/session/sessionService.test.ts
```

Expected: FAIL because `sessionService` still expects a synchronous classifier.

- [ ] **Step 4: Implement async classification in the session service**

Update the relevant types and `handleTabActivity` in `apps/desktop/src/main/session/sessionService.ts`.

The option type should become:

```ts
export interface SessionServiceOptions {
  classifier: (input: ClassifierInput, signal?: AbortSignal) => Promise<DriftClassification>;
  notifier: Notifier;
  now: () => Date;
  cooldownMs?: number;
}
```

The service interface should become:

```ts
export interface SessionService {
  getState(): AppStateSnapshot;
  subscribe(listener: Listener): () => void;
  startSession(intent: string): AppStateSnapshot;
  stopSession(): AppStateSnapshot;
  setSocketStatus(status: WebSocketStatus, error?: string | null): AppStateSnapshot;
  handleTabActivity(event: TabActivityEvent): Promise<AppStateSnapshot>;
}
```

Add these private variables near `state`:

```ts
  let classificationRequestId = 0;
  let activeClassificationController: AbortController | null = null;
```

Update `startSession` and `stopSession` to cancel old work:

```ts
      classificationRequestId += 1;
      activeClassificationController?.abort();
      activeClassificationController = null;
```

Replace `handleTabActivity` with:

```ts
    async handleTabActivity(event) {
      if (!state.sessionActive || state.intent.trim().length === 0) {
        return getState();
      }

      activeClassificationController?.abort();
      const requestId = classificationRequestId + 1;
      classificationRequestId = requestId;
      const intent = state.intent;
      const activity = structuredClone(event);
      const controller = new AbortController();
      activeClassificationController = controller;

      update({
        currentActivity: structuredClone(activity),
        lastError: null
      });

      let classification: DriftClassification;
      try {
        classification = await options.classifier({ intent, event: activity }, controller.signal);
      } catch (error) {
        if (controller.signal.aborted) return getState();
        return update({ lastError: error instanceof Error ? error.message : String(error) });
      }

      if (
        !state.sessionActive ||
        requestId !== classificationRequestId ||
        state.intent !== intent ||
        state.currentActivity?.id !== activity.id ||
        state.currentActivity.url !== activity.url
      ) {
        return getState();
      }

      const next: Partial<AppStateSnapshot> = {
        latestClassification: structuredClone(classification),
        lastError: null
      };

      if (classification.label === "drift") {
        const at = options.now();
        if (canNotify(activity, at)) {
          options.notifier.notifyDrift({ intent, event: activity, classification });
          rememberNotification(activity, at);
          next.lastNotificationAt = at.toISOString();
        }
      }

      return update(next);
    }
```

- [ ] **Step 5: Run session tests**

Run:

```bash
pnpm --filter @drift-catcher/desktop test -- src/main/session/sessionService.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/desktop/src/main/session/sessionService.ts apps/desktop/src/main/session/sessionService.test.ts
git commit -m "feat: ignore stale classification results" -m "Co-authored-by: OpenAI Codex <codex@openai.com>"
```

---

### Task 4: Debounced Classification Scheduler

**Files:**
- Modify: `apps/desktop/src/main/session/sessionService.ts`
- Modify: `apps/desktop/src/main/session/sessionService.test.ts`

- [ ] **Step 1: Add debounce tests**

Append this test to `apps/desktop/src/main/session/sessionService.test.ts`:

```ts
it("debounces classification for rapid tab changes", async () => {
  vi.useFakeTimers();
  const classifier = vi.fn(async () => aligned);
  const notifier = { notifyDrift: vi.fn() };
  const service = createSessionService({
    classifier,
    notifier,
    now: () => new Date("2026-05-03T16:00:00.000Z"),
    classificationDebounceMs: 400
  });

  service.startSession("Prepare frontend system design interview");
  const first = service.handleTabActivity(event("https://www.youtube.com/watch?v=abc"));
  const second = service.handleTabActivity({
    ...event("https://developer.mozilla.org/en-US/docs/Web/CSS"),
    id: "evt-2",
    title: "CSS layout documentation"
  });

  await vi.advanceTimersByTimeAsync(399);
  expect(classifier).not.toHaveBeenCalled();

  await vi.advanceTimersByTimeAsync(1);
  await Promise.all([first, second]);

  expect(classifier).toHaveBeenCalledTimes(1);
  expect(classifier.mock.calls[0][0].event.id).toBe("evt-2");

  vi.useRealTimers();
});
```

- [ ] **Step 2: Run the debounce test to confirm failure**

Run:

```bash
pnpm --filter @drift-catcher/desktop test -- src/main/session/sessionService.test.ts
```

Expected: FAIL because `classificationDebounceMs` is not a supported option yet.

- [ ] **Step 3: Implement debounce support**

Update `SessionServiceOptions` in `apps/desktop/src/main/session/sessionService.ts`:

```ts
export interface SessionServiceOptions {
  classifier: (input: ClassifierInput, signal?: AbortSignal) => Promise<DriftClassification>;
  notifier: Notifier;
  now: () => Date;
  cooldownMs?: number;
  classificationDebounceMs?: number;
}
```

Add near the top of `createSessionService`:

```ts
  const classificationDebounceMs = options.classificationDebounceMs ?? 400;
```

Add near the other private variables:

```ts
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingDebounceResolve: ((state: AppStateSnapshot) => void) | null = null;
```

Add a helper inside `createSessionService`:

```ts
  function clearPendingDebounce(snapshot = getState()): void {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (pendingDebounceResolve) {
      pendingDebounceResolve(snapshot);
      pendingDebounceResolve = null;
    }
  }
```

Call `clearPendingDebounce()` in `startSession` and `stopSession` before aborting the active controller.

In `handleTabActivity`, replace the direct classifier call with a debounced promise. After `update({ currentActivity... })`, return:

```ts
      clearPendingDebounce();

      return new Promise<AppStateSnapshot>((resolve) => {
        pendingDebounceResolve = resolve;
        debounceTimer = setTimeout(() => {
          debounceTimer = null;
          pendingDebounceResolve = null;
          void classifyFreshActivity(requestId, intent, activity, controller).then(resolve);
        }, classificationDebounceMs);
      });
```

Extract the existing post-debounce classification body into:

```ts
  async function classifyFreshActivity(
    requestId: number,
    intent: string,
    activity: TabActivityEvent,
    controller: AbortController
  ): Promise<AppStateSnapshot> {
    let classification: DriftClassification;
    try {
      classification = await options.classifier({ intent, event: activity }, controller.signal);
    } catch (error) {
      if (controller.signal.aborted) return getState();
      return update({ lastError: error instanceof Error ? error.message : String(error) });
    }

    if (
      !state.sessionActive ||
      requestId !== classificationRequestId ||
      state.intent !== intent ||
      state.currentActivity?.id !== activity.id ||
      state.currentActivity.url !== activity.url
    ) {
      return getState();
    }

    const next: Partial<AppStateSnapshot> = {
      latestClassification: structuredClone(classification),
      lastError: null
    };

    if (classification.label === "drift") {
      const at = options.now();
      if (canNotify(activity, at)) {
        options.notifier.notifyDrift({ intent, event: activity, classification });
        rememberNotification(activity, at);
        next.lastNotificationAt = at.toISOString();
      }
    }

    return update(next);
  }
```

- [ ] **Step 4: Run session tests**

Run:

```bash
pnpm --filter @drift-catcher/desktop test -- src/main/session/sessionService.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/desktop/src/main/session/sessionService.ts apps/desktop/src/main/session/sessionService.test.ts
git commit -m "feat: debounce tab classification" -m "Co-authored-by: OpenAI Codex <codex@openai.com>"
```

---

### Task 5: OpenAI Classifier

**Files:**
- Modify: `apps/desktop/package.json`
- Create: `apps/desktop/src/main/classifier/openAiClassifier.ts`
- Create: `apps/desktop/src/main/classifier/openAiClassifier.test.ts`

- [ ] **Step 1: Add the OpenAI dependency**

Run:

```bash
pnpm --filter @drift-catcher/desktop add openai
```

Expected: `apps/desktop/package.json` gains an `openai` dependency and `pnpm-lock.yaml` updates.

- [ ] **Step 2: Write failing OpenAI classifier tests**

Create `apps/desktop/src/main/classifier/openAiClassifier.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import type { TabActivityEvent } from "@drift-catcher/shared";
import { createOpenAiClassifier } from "./openAiClassifier";

function event(): TabActivityEvent {
  return {
    id: "evt-1",
    activity: "activated",
    url: "https://www.youtube.com/watch?v=abc",
    title: "Minecraft farm tutorial",
    occurredAt: "2026-05-03T16:00:00.000Z",
    source: {
      browser: "chrome",
      extensionVersion: "0.0.1"
    }
  };
}

function fakeClient(output: unknown) {
  return {
    responses: {
      parse: vi.fn(async () => ({
        output_parsed: output
      }))
    }
  };
}

describe("createOpenAiClassifier", () => {
  it("classifies with structured output", async () => {
    const client = fakeClient({
      label: "drift",
      score: 0.82,
      reasons: ["The active tab appears unrelated to the declared intent."]
    });
    const classifier = createOpenAiClassifier({ client, model: "gpt-5.4-nano" });

    const result = await classifier.classify({
      intent: "Prepare frontend system design interview",
      event: event()
    });

    expect(result).toEqual({
      label: "drift",
      score: 0.82,
      reasons: ["The active tab appears unrelated to the declared intent."]
    });
    expect(client.responses.parse).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "gpt-5.4-nano",
        input: expect.any(Array),
        text: expect.any(Object)
      }),
      expect.any(Object)
    );
  });

  it("rejects invalid structured output", async () => {
    const classifier = createOpenAiClassifier({
      client: fakeClient({ label: "off_task", score: 0.8, reasons: ["bad label"] }),
      model: "gpt-5.4-nano"
    });

    await expect(
      classifier.classify({
        intent: "Prepare frontend system design interview",
        event: event()
      })
    ).rejects.toThrow("classification.label must be aligned, maybe_related, or drift");
  });

  it("passes abort signals to the OpenAI request", async () => {
    const client = fakeClient({
      label: "aligned",
      score: 0.9,
      reasons: ["The page matches the declared intent."]
    });
    const classifier = createOpenAiClassifier({ client, model: "gpt-5.4-nano" });
    const controller = new AbortController();

    await classifier.classify(
      {
        intent: "Prepare frontend system design interview",
        event: event()
      },
      controller.signal
    );

    expect(client.responses.parse).toHaveBeenCalledWith(expect.any(Object), {
      signal: controller.signal
    });
  });
});
```

- [ ] **Step 3: Run failing OpenAI tests**

Run:

```bash
pnpm --filter @drift-catcher/desktop test -- src/main/classifier/openAiClassifier.test.ts
```

Expected: FAIL because `openAiClassifier.ts` does not exist.

- [ ] **Step 4: Implement OpenAI classifier**

Create `apps/desktop/src/main/classifier/openAiClassifier.ts`:

```ts
import OpenAI from "openai";
import type { DriftClassification } from "@drift-catcher/shared";
import type { ClassifierInput, DriftClassifier } from "./types";
import { parseDriftClassification } from "./classificationValidation";

interface OpenAiResponsesClient {
  responses: {
    parse(request: Record<string, unknown>, options?: { signal?: AbortSignal }): Promise<{ output_parsed: unknown }>;
  };
}

export interface OpenAiClassifierOptions {
  client?: OpenAiResponsesClient;
  apiKey?: string;
  model?: string;
}

const DEFAULT_MODEL = "gpt-5.4-nano";

function classificationPrompt(input: ClassifierInput): string {
  return [
    "Classify whether the active browser tab supports the user's current focus intent.",
    "",
    `Intent: ${input.intent}`,
    `Tab title: ${input.event.title || "(empty)"}`,
    `Tab URL: ${input.event.url}`,
    "",
    "Use aligned when the tab directly supports the intent.",
    "Use maybe_related when the tab may be a work tool, docs, search, AI chat, source control, or otherwise plausibly useful.",
    "Use drift when the tab is clearly unrelated entertainment, social, shopping, news, or another off-task page.",
    "Prefer maybe_related when evidence is insufficient.",
    "Do not moralize, shame, or infer sensitive traits."
  ].join("\n");
}

export function createOpenAiClassifier(options: OpenAiClassifierOptions = {}): DriftClassifier {
  const client =
    options.client ??
    new OpenAI({
      apiKey: options.apiKey
    });
  const model = options.model ?? DEFAULT_MODEL;

  return {
    async classify(input, signal): Promise<DriftClassification> {
      const response = await client.responses.parse(
        {
          model,
          input: [
            {
              role: "system",
              content:
                "You are a terse intent classifier. Return only the requested structured classification object."
            },
            {
              role: "user",
              content: classificationPrompt(input)
            }
          ],
          text: {
            format: {
              type: "json_schema",
              name: "drift_classification",
              strict: true,
              schema: {
                type: "object",
                additionalProperties: false,
                properties: {
                  label: {
                    type: "string",
                    enum: ["aligned", "maybe_related", "drift"]
                  },
                  score: {
                    type: "number",
                    minimum: 0,
                    maximum: 1
                  },
                  reasons: {
                    type: "array",
                    minItems: 1,
                    maxItems: 3,
                    items: {
                      type: "string"
                    }
                  }
                },
                required: ["label", "score", "reasons"]
              }
            }
          },
          reasoning: {
            effort: "none"
          }
        },
        { signal }
      );

      return parseDriftClassification(response.output_parsed);
    }
  };
}
```

- [ ] **Step 5: Run OpenAI classifier tests**

Run:

```bash
pnpm --filter @drift-catcher/desktop test -- src/main/classifier/openAiClassifier.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/desktop/package.json pnpm-lock.yaml apps/desktop/src/main/classifier/openAiClassifier.ts apps/desktop/src/main/classifier/openAiClassifier.test.ts
git commit -m "feat: add openai drift classifier" -m "Co-authored-by: OpenAI Codex <codex@openai.com>"
```

---

### Task 6: Provider Factory, Timeout, And Fallback

**Files:**
- Create: `apps/desktop/src/main/classifier/providerFactory.ts`
- Create: `apps/desktop/src/main/classifier/providerFactory.test.ts`

- [ ] **Step 1: Write failing provider factory tests**

Create `apps/desktop/src/main/classifier/providerFactory.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import type { DriftClassification, TabActivityEvent } from "@drift-catcher/shared";
import { createClassifierProvider } from "./providerFactory";

function event(): TabActivityEvent {
  return {
    id: "evt-1",
    activity: "activated",
    url: "https://www.youtube.com/watch?v=abc",
    title: "Minecraft farm tutorial",
    occurredAt: "2026-05-03T16:00:00.000Z",
    source: {
      browser: "chrome",
      extensionVersion: "0.0.1"
    }
  };
}

const fallbackClassification: DriftClassification = {
  label: "drift",
  score: 0.82,
  reasons: ["distracting host with no intent overlap"]
};

describe("createClassifierProvider", () => {
  it("uses the fallback classifier when no OpenAI key is configured", async () => {
    const fallback = vi.fn(async () => fallbackClassification);
    const classifier = createClassifierProvider({
      env: {},
      fallbackClassifier: { classify: fallback }
    });

    const result = await classifier.classify({
      intent: "Prepare frontend system design interview",
      event: event()
    });

    expect(result).toEqual(fallbackClassification);
    expect(fallback).toHaveBeenCalledTimes(1);
  });

  it("uses OpenAI when an API key is configured", async () => {
    const cloudClassification: DriftClassification = {
      label: "maybe_related",
      score: 0.55,
      reasons: ["The tab may support research."]
    };
    const cloud = vi.fn(async () => cloudClassification);
    const fallback = vi.fn(async () => fallbackClassification);
    const classifier = createClassifierProvider({
      env: { OPENAI_API_KEY: "test-key" },
      cloudClassifier: { classify: cloud },
      fallbackClassifier: { classify: fallback }
    });

    const result = await classifier.classify({
      intent: "Prepare frontend system design interview",
      event: event()
    });

    expect(result).toEqual(cloudClassification);
    expect(cloud).toHaveBeenCalledTimes(1);
    expect(fallback).not.toHaveBeenCalled();
  });

  it("falls back when the cloud classifier fails", async () => {
    const cloud = vi.fn(async () => {
      throw new Error("provider unavailable");
    });
    const fallback = vi.fn(async () => fallbackClassification);
    const classifier = createClassifierProvider({
      env: { OPENAI_API_KEY: "test-key" },
      cloudClassifier: { classify: cloud },
      fallbackClassifier: { classify: fallback }
    });

    const result = await classifier.classify({
      intent: "Prepare frontend system design interview",
      event: event()
    });

    expect(result).toEqual({
      ...fallbackClassification,
      reasons: ["fallback heuristic after cloud classifier error", ...fallbackClassification.reasons]
    });
  });
});
```

- [ ] **Step 2: Run failing provider factory tests**

Run:

```bash
pnpm --filter @drift-catcher/desktop test -- src/main/classifier/providerFactory.test.ts
```

Expected: FAIL because `providerFactory.ts` does not exist.

- [ ] **Step 3: Implement provider factory**

Create `apps/desktop/src/main/classifier/providerFactory.ts`:

```ts
import type { DriftClassification } from "@drift-catcher/shared";
import { heuristicClassifier } from "./heuristicClassifier";
import { createOpenAiClassifier } from "./openAiClassifier";
import type { ClassifierInput, DriftClassifier } from "./types";

interface ClassifierEnv {
  OPENAI_API_KEY?: string;
  DRIFT_CLASSIFIER_PROVIDER?: string;
  DRIFT_CLASSIFIER_MODEL?: string;
}

export interface ClassifierProviderOptions {
  env?: ClassifierEnv;
  cloudClassifier?: DriftClassifier;
  fallbackClassifier?: DriftClassifier;
  timeoutMs?: number;
}

function withFallbackReason(classification: DriftClassification, reason: string): DriftClassification {
  return {
    ...classification,
    reasons: [reason, ...classification.reasons].slice(0, 3)
  };
}

async function classifyWithTimeout(
  classifier: DriftClassifier,
  input: ClassifierInput,
  parentSignal: AbortSignal | undefined,
  timeoutMs: number
): Promise<DriftClassification> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  function abortFromParent(): void {
    controller.abort();
  }

  parentSignal?.addEventListener("abort", abortFromParent, { once: true });

  try {
    return await classifier.classify(input, controller.signal);
  } finally {
    clearTimeout(timeout);
    parentSignal?.removeEventListener("abort", abortFromParent);
  }
}

export function createClassifierProvider(options: ClassifierProviderOptions = {}): DriftClassifier {
  const env = options.env ?? process.env;
  const fallbackClassifier = options.fallbackClassifier ?? heuristicClassifier;
  const provider = env.DRIFT_CLASSIFIER_PROVIDER ?? "auto";
  const shouldUseOpenAi = provider === "openai" || (provider === "auto" && Boolean(env.OPENAI_API_KEY));

  if (!shouldUseOpenAi) {
    return fallbackClassifier;
  }

  const cloudClassifier =
    options.cloudClassifier ??
    createOpenAiClassifier({
      apiKey: env.OPENAI_API_KEY,
      model: env.DRIFT_CLASSIFIER_MODEL
    });
  const timeoutMs = options.timeoutMs ?? 2000;

  return {
    async classify(input, signal) {
      try {
        return await classifyWithTimeout(cloudClassifier, input, signal, timeoutMs);
      } catch {
        const fallback = await fallbackClassifier.classify(input, signal);
        return withFallbackReason(fallback, "fallback heuristic after cloud classifier error");
      }
    }
  };
}
```

- [ ] **Step 4: Run provider factory tests**

Run:

```bash
pnpm --filter @drift-catcher/desktop test -- src/main/classifier/providerFactory.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/desktop/src/main/classifier/providerFactory.ts apps/desktop/src/main/classifier/providerFactory.test.ts
git commit -m "feat: select classifier provider with fallback" -m "Co-authored-by: OpenAI Codex <codex@openai.com>"
```

---

### Task 7: Wire Provider And Update App Entry

**Files:**
- Modify: `apps/desktop/src/main/index.ts`

- [ ] **Step 1: Update main-process classifier wiring**

In `apps/desktop/src/main/index.ts`, replace:

```ts
import { heuristicClassifier } from "./classifier/heuristicClassifier";
```

with:

```ts
import { createClassifierProvider } from "./classifier/providerFactory";
```

Replace:

```ts
const sessionService = createSessionService({
  classifier: heuristicClassifier.classify,
  notifier: createElectronNotifier(),
  now: () => new Date()
});
```

with:

```ts
const classifier = createClassifierProvider();

const sessionService = createSessionService({
  classifier: classifier.classify,
  notifier: createElectronNotifier(),
  now: () => new Date()
});
```

- [ ] **Step 2: Run desktop typecheck**

Run:

```bash
pnpm --filter @drift-catcher/desktop typecheck
```

Expected: PASS.

- [ ] **Step 3: Run desktop tests**

Run:

```bash
pnpm --filter @drift-catcher/desktop test
```

Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add apps/desktop/src/main/index.ts
git commit -m "feat: wire classifier provider" -m "Co-authored-by: OpenAI Codex <codex@openai.com>"
```

---

### Task 8: README And Final Verification

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Update README description**

Change the first paragraph in `README.md` to:

```md
Drift Catcher is a lightweight intent-aware Mac desktop companion and Chrome extension. The current MVP tracks the current focus intent in memory, receives active Chrome tab URL/title events over a local WebSocket, classifies likely drift through a cloud-first classifier with heuristic fallback, and sends neutral native macOS notifications only for the latest active tab.
```

- [ ] **Step 2: Add classifier configuration docs**

Add this section after `Run Desktop App`:

````md
## Classification Configuration

By default, the desktop app uses OpenAI for classification when `OPENAI_API_KEY` is present. If the key is missing, the provider times out, the network is unavailable, or the model returns invalid structured output, the app falls back to the local heuristic classifier.

```bash
OPENAI_API_KEY=sk-... pnpm dev:desktop
```

Optional environment variables:

- `DRIFT_CLASSIFIER_PROVIDER=auto` uses OpenAI when `OPENAI_API_KEY` is set and otherwise uses the heuristic fallback.
- `DRIFT_CLASSIFIER_PROVIDER=openai` forces the OpenAI classifier path.
- `DRIFT_CLASSIFIER_PROVIDER=heuristic` forces local heuristic classification.
- `DRIFT_CLASSIFIER_MODEL=gpt-5.4-nano` overrides the OpenAI model.

The classifier debounces rapid tab changes and ignores stale model results, so a late result from an old tab cannot trigger a notification after the user has moved elsewhere.
````

- [ ] **Step 3: Update deferred list**

In `README.md`, replace:

```md
SQLite persistence, LLM providers, session recaps, save-for-later, notification action buttons, page text snippets, mobile apps, and deep OS monitoring are outside this MVP.
```

with:

```md
SQLite persistence, full local model providers, session recaps, save-for-later, notification action buttons, page text snippets, mobile apps, and deep OS monitoring are outside this MVP.
```

- [ ] **Step 4: Run full verification**

Run:

```bash
pnpm --filter @drift-catcher/desktop test
pnpm --filter @drift-catcher/desktop typecheck
pnpm --filter @drift-catcher/desktop build
```

Expected: all commands PASS.

- [ ] **Step 5: Commit**

```bash
git add README.md
git commit -m "docs: document llm classification setup" -m "Co-authored-by: OpenAI Codex <codex@openai.com>"
```

---

## Final Manual Check

- [ ] Start without `OPENAI_API_KEY`:

```bash
pnpm dev:desktop
```

Expected: app runs with heuristic fallback.

- [ ] Start with `OPENAI_API_KEY`:

```bash
OPENAI_API_KEY=sk-... pnpm dev:desktop
```

Expected: app runs with OpenAI-backed classification.

- [ ] With a session active, switch quickly from a distracting tab to a related docs tab.

Expected: no stale notification from the distracting tab after the docs tab is active.

- [ ] With a session active, remain on a clearly unrelated tab.

Expected: a neutral macOS notification appears after debounce and classification.

## Self-Review

- Spec coverage: provider selection, OpenAI structured output, local-ready fallback, stale-result suppression, debounce, README documentation, and verification are each covered by tasks.
- Placeholder scan: no placeholder tokens or unspecified edge-case instructions remain.
- Type consistency: `DriftClassifier.classify(input, signal)` is used consistently after Task 1; session service accepts `classificationDebounceMs` after Task 4; provider factory uses `OPENAI_API_KEY`, `DRIFT_CLASSIFIER_PROVIDER`, and `DRIFT_CLASSIFIER_MODEL`.
