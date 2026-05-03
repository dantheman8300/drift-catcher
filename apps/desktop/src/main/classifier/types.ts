import type { DriftClassification, TabActivityEvent } from "@drift-catcher/shared";

export interface ClassifierInput {
  intent: string;
  event: TabActivityEvent;
}

export interface DriftClassifier {
  classify(input: ClassifierInput): DriftClassification;
}
