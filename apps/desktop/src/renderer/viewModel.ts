import type { AppStateSnapshot, DriftClassification } from "@drift-catcher/shared";
import { normalizeHost } from "@drift-catcher/shared";

function titleCase(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function activityHost(state: AppStateSnapshot): string {
  if (!state.currentActivity) return "";
  return normalizeHost(state.currentActivity.url);
}

export function classificationText(classification: DriftClassification | null): string {
  if (!classification) return "Unclassified";
  return classification.label.split("_").map(titleCase).join(" ");
}

export function sessionButtonLabel(state: AppStateSnapshot): string {
  return state.sessionActive ? "Stop Session" : "Start Session";
}
