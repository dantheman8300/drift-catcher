import type { InboundMessage, TabActivityEvent } from "./contracts.js";
import { isValidUrl } from "./url.js";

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

  return {
    ok: true,
    value: {
      id: value.id,
      activity: value.activity,
      url: value.url,
      title: value.title,
      occurredAt: value.occurredAt,
      source: {
        browser: value.source.browser,
        extensionVersion: value.source.extensionVersion,
      },
    },
  };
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
      payload: payload.value,
    },
  };
}
