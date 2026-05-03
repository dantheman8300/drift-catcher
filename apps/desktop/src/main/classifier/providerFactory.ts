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

class ParentAbortError extends Error {
  constructor() {
    super("classification aborted by parent signal");
    this.name = "ParentAbortError";
  }
}

function withFallbackReason(classification: DriftClassification, reason: string): DriftClassification {
  return {
    ...classification,
    reasons: [reason, ...classification.reasons].slice(0, 3)
  };
}

function throwIfParentAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) {
    throw new ParentAbortError();
  }
}

async function classifyWithTimeout(
  classifier: DriftClassifier,
  input: ClassifierInput,
  parentSignal: AbortSignal | undefined,
  timeoutMs: number
): Promise<DriftClassification> {
  throwIfParentAborted(parentSignal);

  const controller = new AbortController();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let abortFromParent: (() => void) | undefined;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timeout = setTimeout(() => {
      controller.abort();
      reject(new Error("cloud classifier timeout"));
    }, timeoutMs);
  });

  const parentAbortPromise = new Promise<never>((_, reject) => {
    abortFromParent = () => {
      controller.abort();
      reject(new ParentAbortError());
    };

    parentSignal?.addEventListener("abort", abortFromParent, { once: true });
  });

  try {
    return await Promise.race([classifier.classify(input, controller.signal), timeoutPromise, parentAbortPromise]);
  } finally {
    if (timeout) clearTimeout(timeout);
    if (abortFromParent) parentSignal?.removeEventListener("abort", abortFromParent);
  }
}

export function createClassifierProvider(options: ClassifierProviderOptions = {}): DriftClassifier {
  const env = options.env ?? process.env;
  const fallbackClassifier = options.fallbackClassifier ?? heuristicClassifier;
  const provider = env.DRIFT_CLASSIFIER_PROVIDER ?? "auto";
  const shouldUseOpenAi = provider === "openai" || (provider === "auto" && Boolean(env.OPENAI_API_KEY));

  if (!shouldUseOpenAi) {
    return {
      async classify(input, signal) {
        throwIfParentAborted(signal);
        return fallbackClassifier.classify(input, signal);
      }
    };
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
      } catch (error) {
        if (error instanceof ParentAbortError) {
          throw error;
        }

        throwIfParentAborted(signal);

        const fallback = await fallbackClassifier.classify(input, signal);
        return withFallbackReason(fallback, "fallback heuristic after cloud classifier error");
      }
    }
  };
}
