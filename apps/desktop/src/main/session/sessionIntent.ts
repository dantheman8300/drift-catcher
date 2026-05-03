import type { AppStateSnapshot } from "@drift-catcher/shared";
import type { SessionService } from "./sessionService";

export const MAX_SESSION_INTENT_LENGTH = 240;

type StartSession = Pick<SessionService, "startSession">;

export function validateSessionIntent(input: unknown): string {
  if (typeof input !== "string") {
    throw new Error("Session intent must be a string.");
  }

  const intent = input.trim();
  if (intent.length === 0) {
    throw new Error("Session intent is required.");
  }

  if (intent.length > MAX_SESSION_INTENT_LENGTH) {
    throw new Error(`Session intent must be ${MAX_SESSION_INTENT_LENGTH} characters or fewer.`);
  }

  return intent;
}

export function startValidatedSession(sessionService: StartSession, input: unknown): AppStateSnapshot {
  return sessionService.startSession(validateSessionIntent(input));
}
