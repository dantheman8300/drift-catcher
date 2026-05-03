# Conservative Drift Classification Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Drift Catcher notify only for LLM-confirmed obvious distractions, with the heuristic classifier deleted.

**Architecture:** Keep the existing async classifier boundary and session debounce/stale-result protections. Update the OpenAI prompt to make `maybe_related` the default for ambiguity, then change the provider factory so missing keys, unknown providers, cloud errors, timeouts, and invalid output reject instead of returning heuristic classifications. Session service already treats classifier rejection as non-notifying error state, so tests will lock that boundary down.

**Tech Stack:** TypeScript, Electron main process, Vitest, OpenAI Responses API structured output.

---

## File Structure

- Modify `apps/desktop/src/main/classifier/openAiClassifier.ts`: conservative prompt semantics.
- Modify `apps/desktop/src/main/classifier/openAiClassifier.test.ts`: prompt assertions for common-sense, conservative behavior.
- Modify `apps/desktop/src/main/classifier/providerFactory.ts`: remove runtime heuristic fallback from provider decisions.
- Modify `apps/desktop/src/main/classifier/providerFactory.test.ts`: convert fallback tests to rejection/non-fallback tests.
- Modify `apps/desktop/src/main/session/sessionService.test.ts`: add explicit classifier-error-does-not-notify coverage.
- Modify `README.md`: document LLM-only runtime classification and quiet unavailable behavior.
- Delete `apps/desktop/src/main/classifier/heuristicClassifier.ts`.
- Delete `apps/desktop/src/main/classifier/heuristicClassifier.test.ts`.

## Task 1: Conservative OpenAI Prompt

**Files:**
- Modify: `apps/desktop/src/main/classifier/openAiClassifier.ts`
- Modify: `apps/desktop/src/main/classifier/openAiClassifier.test.ts`

- [ ] **Step 1: Write failing prompt test**

Add this test to `apps/desktop/src/main/classifier/openAiClassifier.test.ts` inside `describe("createOpenAiClassifier", () => { ... })`:

```ts
  it("prompts for conservative common-sense drift classification", async () => {
    const client = fakeClient({
      label: "maybe_related",
      score: 0.5,
      reasons: ["Ambiguous tabs should not trigger a nudge."]
    });
    const classifier = createOpenAiClassifier({ client, model: "gpt-5.4-nano" });

    await classifier.classify({
      intent: "Fix the payment redirect bug",
      event: eventWithUrl("https://www.google.com/search?q=payment+redirect+bug")
    });

    const prompt = userPrompt(firstRequest(client));

    expect(prompt).toContain("common-sense nudge");
    expect(prompt).toContain("obvious distraction");
    expect(prompt).toContain("Do not use drift just because there is no obvious keyword overlap.");
    expect(prompt).toContain("New tabs, blank tabs, generic browser pages, search, docs, source control, AI chat, and work tools should be maybe_related unless there is clear off-task evidence.");
    expect(prompt).toContain("Use maybe_related when evidence is insufficient.");
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```bash
pnpm --filter @drift-catcher/desktop test -- src/main/classifier/openAiClassifier.test.ts
```

Expected: FAIL because the prompt does not contain the new conservative wording.

- [ ] **Step 3: Implement prompt update**

Replace `classificationPrompt` guidance in `apps/desktop/src/main/classifier/openAiClassifier.ts` with:

```ts
function classificationPrompt(input: ClassifierInput): string {
  return [
    "Classify whether the active browser tab supports the user's current focus intent.",
    "The goal is a gentle common-sense nudge only when the tab is an obvious distraction.",
    "Do not investigate weak evidence or try to prove a tab is unrelated.",
    "",
    `Intent: ${input.intent}`,
    `Tab title: ${input.event.title || "(empty)"}`,
    `Tab URL: ${minimizeUrl(input.event.url)}`,
    "",
    "Use aligned when the tab clearly supports the intent.",
    "Use maybe_related when the tab may support the intent or evidence is insufficient.",
    "Use drift only when the tab is clearly unrelated entertainment, games, social/chat, shopping, HR/admin, personal finance, unrelated news, or another obvious off-task page.",
    "Do not use drift just because there is no obvious keyword overlap.",
    "New tabs, blank tabs, generic browser pages, search, docs, source control, AI chat, and work tools should be maybe_related unless there is clear off-task evidence.",
    "YouTube or media pages can be aligned or maybe_related when the title plausibly supports the intent.",
    "Prefer maybe_related when evidence is insufficient.",
    "Do not moralize, shame, or infer sensitive traits."
  ].join("\n");
}
```

- [ ] **Step 4: Run test to verify it passes**

Run:

```bash
pnpm --filter @drift-catcher/desktop test -- src/main/classifier/openAiClassifier.test.ts
```

Expected: PASS.

## Task 2: Remove Runtime Heuristic Fallback

**Files:**
- Modify: `apps/desktop/src/main/classifier/providerFactory.ts`
- Modify: `apps/desktop/src/main/classifier/providerFactory.test.ts`

- [ ] **Step 1: Rewrite provider tests for quiet failures**

Update `apps/desktop/src/main/classifier/providerFactory.test.ts` so these cases reject and never call fallback:

```ts
  it("rejects when no OpenAI key is configured", async () => {
    const classifier = createClassifierProvider({
      env: {}
    });

    await expect(classifier.classify(input)).rejects.toThrow("OpenAI API key is required for drift classification");
  });

  it("rejects when the cloud classifier fails", async () => {
    const cloud = vi.fn(async () => {
      throw new Error("provider unavailable");
    });
    const classifier = createClassifierProvider({
      env: { OPENAI_API_KEY: "test-key" },
      cloudClassifier: { classify: cloud }
    });

    await expect(classifier.classify(input)).rejects.toThrow("provider unavailable");
  });

  it("rejects after timeout even when the cloud classifier ignores abort", async () => {
    vi.useFakeTimers();
    try {
      const cloud = vi.fn(() => new Promise<DriftClassification>(() => undefined));
      const classifier = createClassifierProvider({
        env: { OPENAI_API_KEY: "test-key" },
        cloudClassifier: { classify: cloud },
        timeoutMs: 25
      });

      const resultPromise = classifier.classify(input);

      await vi.advanceTimersByTimeAsync(24);

      await vi.advanceTimersByTimeAsync(1);
      await expect(resultPromise).rejects.toThrow("cloud classifier timeout");
    } finally {
      vi.useRealTimers();
    }
  });

  it("rejects with a useful error when the provider value is unsupported", async () => {
    const cloud = vi.fn(async () => ({
      label: "aligned" as const,
      score: 0.9,
      reasons: ["cloud result"]
    }));
    const classifier = createClassifierProvider({
      env: {
        OPENAI_API_KEY: "test-key",
        DRIFT_CLASSIFIER_PROVIDER: "opneai"
      },
      cloudClassifier: { classify: cloud }
    });

    await expect(classifier.classify(input)).rejects.toThrow("unknown classifier provider: opneai");
    expect(cloud).not.toHaveBeenCalled();
  });
```

Remove tests that assert forced heuristic is a production path. Remove `fallbackClassifier` from provider factory test setup and assertions; the option should no longer exist.

- [ ] **Step 2: Run test to verify it fails**

Run:

```bash
pnpm --filter @drift-catcher/desktop test -- src/main/classifier/providerFactory.test.ts
```

Expected: FAIL because provider still returns fallback classifications.

- [ ] **Step 3: Implement provider update**

Change `apps/desktop/src/main/classifier/providerFactory.ts`:

```ts
import { createOpenAiClassifier } from "./openAiClassifier";
import type { ClassifierInput, DriftClassifier } from "./types";
```

Remove the `DriftClassification` and `heuristicClassifier` imports, remove `fallbackClassifier` from `ClassifierProviderOptions`, delete `withFallbackReason`, and replace `createFallbackProvider` with:

```ts
function createUnavailableProvider(message: string): DriftClassifier {
  return {
    async classify(_input, signal) {
      throwIfParentAborted(signal);
      throw new Error(message);
    }
  };
}
```

Update provider selection:

```ts
export function createClassifierProvider(options: ClassifierProviderOptions = {}): DriftClassifier {
  const env = options.env ?? process.env;
  const provider = env.DRIFT_CLASSIFIER_PROVIDER ?? "auto";
  const isKnownProvider = provider === "auto" || provider === "openai";
  const shouldUseOpenAi = provider === "openai" || (provider === "auto" && Boolean(env.OPENAI_API_KEY));

  if (!isKnownProvider) {
    return createUnavailableProvider(`unknown classifier provider: ${provider}`);
  }

  if (!shouldUseOpenAi) {
    return createUnavailableProvider("OpenAI API key is required for drift classification");
  }

  const cloudClassifier =
    options.cloudClassifier ??
    createOpenAiClassifier({
      apiKey: env.OPENAI_API_KEY,
      model: env.DRIFT_CLASSIFIER_MODEL
    });
  const timeoutMs = options.timeoutMs ?? 5000;

  return {
    async classify(input, signal) {
      return classifyWithTimeout(cloudClassifier, input, signal, timeoutMs);
    }
  };
}
```

Do not keep a `fallbackClassifier` option. There is no supported heuristic fallback path.

- [ ] **Step 4: Run provider tests to verify they pass**

Run:

```bash
pnpm --filter @drift-catcher/desktop test -- src/main/classifier/providerFactory.test.ts
```

Expected: PASS.

## Task 3: Delete Heuristic Classifier

**Files:**
- Delete: `apps/desktop/src/main/classifier/heuristicClassifier.ts`
- Delete: `apps/desktop/src/main/classifier/heuristicClassifier.test.ts`

- [ ] **Step 1: Delete heuristic files**

Remove both files:

```bash
rm apps/desktop/src/main/classifier/heuristicClassifier.ts apps/desktop/src/main/classifier/heuristicClassifier.test.ts
```

- [ ] **Step 2: Verify no heuristic imports remain**

Run:

```bash
rg -n "heuristicClassifier|classifyWithHeuristic|fallbackClassifier|DRIFT_CLASSIFIER_PROVIDER=heuristic" apps README.md
```

Expected: no matches in `apps`; README heuristic-provider matches should be removed in Task 5.

## Task 4: Lock Session Non-Notification On Classifier Errors

**Files:**
- Modify: `apps/desktop/src/main/session/sessionService.test.ts`

- [ ] **Step 1: Add failing/guard session test**

Add a test to `apps/desktop/src/main/session/sessionService.test.ts`:

```ts
  it("records classifier errors without notifying", async () => {
    const classifier = vi.fn(async () => {
      throw new Error("OpenAI API key is required for drift classification");
    });
    const notifier = { notifyDrift: vi.fn() };
    const service = createSessionService({
      classifier,
      notifier,
      now: () => new Date("2026-05-03T16:00:00.000Z"),
      classificationDebounceMs: 0
    });

    service.startSession("Fix the payment redirect bug");
    const resolved = await service.handleTabActivity({
      id: "evt-1",
      activity: "activated",
      url: "https://www.youtube.com/watch?v=abc",
      title: "Minecraft farm tutorial",
      occurredAt: "2026-05-03T16:00:00.000Z",
      source: {
        browser: "chrome",
        extensionVersion: "0.0.1"
      }
    });

    expect(classifier).toHaveBeenCalledTimes(1);
    expect(notifier.notifyDrift).not.toHaveBeenCalled();
    expect(resolved.lastError).toBe("OpenAI API key is required for drift classification");
    expect(resolved.lastNotificationAt).toBeNull();
  });
```

- [ ] **Step 2: Run session tests**

Run:

```bash
pnpm --filter @drift-catcher/desktop test -- src/main/session/sessionService.test.ts
```

Expected: PASS if existing session behavior already matches the design. If it fails, change only `classifyFreshActivity` so classifier catch updates `lastError` without notifying.

## Task 5: Documentation Update

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Update README classification copy**

Change the classification section to say:

```md
By default, the desktop app uses OpenAI for classification when `OPENAI_API_KEY` is present. Drift Catcher does not use the local heuristic classifier as a runtime fallback for notifications. If the key is missing, the provider times out after five seconds, the network is unavailable, or the model returns invalid structured output, the app records the classifier error and does not send a drift notification.
```

Remove the `DRIFT_CLASSIFIER_PROVIDER=heuristic` bullet and replace the provider bullets with:

```md
- `DRIFT_CLASSIFIER_PROVIDER=auto` uses OpenAI when `OPENAI_API_KEY` is set and otherwise treats classification as unavailable.
- `DRIFT_CLASSIFIER_PROVIDER=openai` forces the OpenAI classifier path.
- `DRIFT_CLASSIFIER_MODEL=gpt-5.4-nano` overrides the OpenAI model.
```

Add:

```md
The classifier is intentionally conservative: ambiguous tabs, new tabs, generic searches, docs, source control, AI chat, and work tools should not notify unless the model sees clear off-task evidence.
```

- [ ] **Step 2: Update manual verification**

Replace the unrelated-page examples with:

```md
6. Open a new tab or generic Google search and confirm no notification appears.
7. Open a related page, such as a coding YouTube video for the current bug, and confirm no notification appears.
8. Open an obviously unrelated page, such as a YouTube Minecraft tutorial during a bug-fixing session, and confirm a neutral macOS notification appears.
9. Run without `OPENAI_API_KEY` and confirm classifier errors do not notify.
10. Stop the session and confirm later tab events no longer notify.
```

## Task 6: Full Verification

**Files:**
- Verify all modified files.

- [ ] **Step 1: Run focused tests**

Run:

```bash
pnpm --filter @drift-catcher/desktop test -- src/main/classifier/openAiClassifier.test.ts src/main/classifier/providerFactory.test.ts src/main/session/sessionService.test.ts
```

Expected: PASS.

- [ ] **Step 2: Run desktop test suite**

Run:

```bash
pnpm --filter @drift-catcher/desktop test
```

Expected: PASS.

- [ ] **Step 3: Run typecheck**

Run:

```bash
pnpm --filter @drift-catcher/desktop typecheck
```

Expected: PASS.

- [ ] **Step 4: Review diff**

Run:

```bash
git diff -- apps/desktop/src/main/classifier/openAiClassifier.ts apps/desktop/src/main/classifier/openAiClassifier.test.ts apps/desktop/src/main/classifier/providerFactory.ts apps/desktop/src/main/classifier/providerFactory.test.ts apps/desktop/src/main/session/sessionService.test.ts README.md
```

Expected: diff matches the approved design: conservative prompt, deleted heuristic classifier, no runtime heuristic fallback, classifier errors do not notify, README reflects quiet unavailable behavior.
