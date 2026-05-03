import type { DriftClassification } from "@drift-catcher/shared";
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
  timeoutMs?: number;
}

class ParentAbortError extends Error {
  constructor() {
    super("classification aborted by parent signal");
    this.name = "ParentAbortError";
  }
}

class CloudClassifierTimeoutError extends Error {
  constructor() {
    super("cloud classifier timeout");
    this.name = "CloudClassifierTimeoutError";
  }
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
  let didTimeout = false;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timeout = setTimeout(() => {
      didTimeout = true;
      controller.abort();
      reject(new CloudClassifierTimeoutError());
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
  } catch (error) {
    if (parentSignal?.aborted) {
      throw new ParentAbortError();
    }

    if (didTimeout) {
      throw new CloudClassifierTimeoutError();
    }

    throw error;
  } finally {
    if (timeout) clearTimeout(timeout);
    if (abortFromParent) parentSignal?.removeEventListener("abort", abortFromParent);
  }
}

function createUnavailableProvider(message: string): DriftClassifier {
  return {
    async classify(_input, signal) {
      throwIfParentAborted(signal);
      throw new Error(message);
    }
  };
}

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
