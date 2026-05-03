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

  if (!Array.isArray(value.reasons) || value.reasons.length < 1) {
    throw new Error("classification.reasons must contain one to three strings");
  }

  const reasons = value.reasons.slice(0, 3);

  if (!reasons.every((reason) => typeof reason === "string" && reason.trim().length > 0)) {
    throw new Error("classification.reasons must contain one to three strings");
  }

  return {
    label: value.label as DriftClassificationLabel,
    score: clampScore(value.score),
    reasons: reasons.map((reason) => reason.trim())
  };
}
