# LLM Classification Design

## Purpose

Drift Catcher needs a more reliable classifier than the current deterministic heuristic. The MVP should validate whether LLM-based intent matching makes the app feel useful while keeping the implementation small, fast, and resilient to quick tab changes.

The first production path should use a cloud model. The architecture should also make local classification possible later without rewriting session behavior.

## Recommendation

Use OpenAI as the first cloud provider, with `gpt-5.4-nano` as the default model.

This classification task is small, frequent, and schema-shaped. It needs low latency, low cost, and predictable structured output more than deep reasoning. `gpt-5.4-nano` fits that profile better than flagship models, and the classifier can be upgraded to `gpt-5.4-mini` if field testing shows nano is too weak.

Local classification should be represented in the provider contract now, but the first local implementation should remain the existing heuristic fallback. Real local model support can come later through Ollama, LM Studio, or llama.cpp once there is evidence that privacy/offline operation is worth the added distribution and quality-tuning cost.

## Goals

- Classify active Chrome tab URL/title against the declared focus intent with an LLM.
- Return the existing `DriftClassification` shape: `label`, `score`, and `reasons`.
- Avoid stale notifications when users switch tabs quickly.
- Keep the app usable without an API key, while offline, or during provider failures.
- Keep local classification pluggable for a future provider.

## Non-Goals

- Full local model integration in this milestone.
- Page content extraction beyond URL and title.
- User-facing model/provider settings UI.
- Persistence of classification history.
- Fine-tuning, eval dashboards, or automatic prompt optimization.

## Provider Architecture

The desktop main process should own classification. The session service should depend on an async classifier interface instead of a synchronous function.

```ts
export interface ClassifierInput {
  intent: string;
  event: TabActivityEvent;
}

export interface DriftClassifier {
  classify(input: ClassifierInput, signal?: AbortSignal): Promise<DriftClassification>;
}
```

Provider selection should be handled by a small factory in the desktop main process:

- If `OPENAI_API_KEY` is present, use the OpenAI classifier.
- If the cloud classifier times out, errors, or returns invalid output, use the heuristic fallback.
- If no API key is present, use the heuristic classifier directly.

The provider factory should leave room for future values such as `DRIFT_CLASSIFIER_PROVIDER=openai`, `heuristic`, or `local`, but the MVP can keep the default automatic.

## OpenAI Classifier

The OpenAI classifier should call the Responses API with a strict structured output schema equivalent to:

```json
{
  "label": "aligned | maybe_related | drift",
  "score": "number from 0 to 1",
  "reasons": "one to three short strings"
}
```

Prompt guidance should be concise:

- Compare the user's current intent to the active tab title and URL.
- Treat research, docs, search, AI chat, source control, and work tools as possibly related unless clearly off task.
- Treat entertainment, social, shopping, and unrelated news as drift when they do not support the intent.
- Prefer `maybe_related` when evidence is insufficient.
- Do not moralize or infer sensitive traits.
- Return only the schema.

The request should use a short timeout, initially 2 seconds. A timeout should not block UI updates and should fall back to the heuristic.

## Fast Tab Switching

Classification must not notify for old tabs.

The session service should treat each tab activity as a new classification request:

1. Store the incoming tab event as `currentActivity` immediately.
2. Increment a monotonically increasing classification request id.
3. Debounce LLM classification for 300-500ms to avoid calls for tabs the user only flicks through.
4. Start async classification for the latest event.
5. When a result returns, verify that:
   - the session is still active;
   - the request id is still the latest request id;
   - the current intent still matches the intent used for the request;
   - the current activity still matches the event used for the request.
6. Ignore stale results.
7. Only update `latestClassification` and emit drift notifications for fresh results.

This prevents a late result from an old distracting tab from notifying after the user has already moved back to an aligned tab.

## State And UI

The MVP can keep the shared state shape unchanged unless implementation needs an explicit pending indicator. If a pending indicator is added, it should be optional and narrowly named, such as `classificationStatus: "idle" | "pending" | "classified" | "error"`.

The current tab should update immediately. The latest classification should update only when a fresh result resolves. If classification fails and the heuristic fallback succeeds, the UI should show the fallback classification with a reason that makes the fallback visible.

## Error Handling

Failures should be contained inside the classifier layer:

- Missing API key: use heuristic.
- Timeout: abort cloud request and use heuristic.
- Network/provider error: use heuristic.
- Invalid structured output: use heuristic.
- Unknown provider value: use heuristic and set a useful `lastError`.

Provider failures should not stop session tracking or WebSocket ingestion.

## Testing

Unit coverage should focus on behavior that can regress user trust:

- OpenAI classifier maps valid structured output into `DriftClassification`.
- OpenAI classifier falls back on timeout, invalid output, and provider error.
- Session service ignores stale classification results.
- Session service does not notify for a drift result from an old tab.
- Session service still notifies for a fresh drift result.
- No API key path uses the heuristic.

Manual verification should cover:

- Fast tab switching from a distracting tab back to an aligned tab does not produce a stale notification.
- A clearly unrelated active tab produces a notification after the debounce and classifier response.
- Running without `OPENAI_API_KEY` still behaves like the current MVP.

## Rollout

The first implementation should be minimal:

1. Convert classifier and session service contracts to async.
2. Add stale-result suppression and debounce.
3. Add OpenAI classifier with structured output and timeout.
4. Add provider factory and environment documentation.
5. Keep heuristic fallback always available.

After MVP validation, add a local provider using the same interface.
