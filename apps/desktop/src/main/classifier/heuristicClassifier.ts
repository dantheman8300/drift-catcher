import type { DriftClassification } from "@drift-catcher/shared";
import { normalizeHost } from "@drift-catcher/shared";
import type { ClassifierInput, DriftClassifier } from "./types";

const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "for",
  "in",
  "of",
  "on",
  "the",
  "to",
  "with",
  "work",
  "prepare",
  "research"
]);

const WORK_ADJACENT_HOSTS = new Set([
  "chatgpt.com",
  "claude.ai",
  "developer.mozilla.org",
  "docs.github.com",
  "github.com",
  "google.com",
  "stackoverflow.com"
]);

const DISTRACTING_HOSTS = new Set([
  "facebook.com",
  "instagram.com",
  "netflix.com",
  "reddit.com",
  "tiktok.com",
  "twitch.tv",
  "twitter.com",
  "x.com",
  "youtube.com"
]);

const DISTRACTING_TITLE_TERMS = new Set([
  "compilation",
  "minecraft",
  "reaction",
  "shorts",
  "trailer",
  "viral"
]);

function tokenize(value: string): Set<string> {
  return new Set(
    value
      .toLowerCase()
      .split(/[^a-z0-9]+/u)
      .map((token) => token.trim())
      .filter((token) => token.length > 2 && !STOP_WORDS.has(token))
  );
}

function urlText(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname} ${parsed.pathname.replaceAll("/", " ")}`;
  } catch {
    return url;
  }
}

function countOverlap(intentTokens: Set<string>, contentTokens: Set<string>): number {
  let overlap = 0;
  for (const token of intentTokens) {
    if (contentTokens.has(token)) overlap += 1;
  }
  return overlap;
}

export function classifyWithHeuristic(input: ClassifierInput): DriftClassification {
  const host = normalizeHost(input.event.url);
  const intentTokens = tokenize(input.intent);
  const contentTokens = tokenize(`${input.event.title} ${urlText(input.event.url)}`);
  const titleTokens = tokenize(input.event.title);
  const overlap = countOverlap(intentTokens, contentTokens);
  const overlapRatio = intentTokens.size === 0 ? 0 : overlap / intentTokens.size;
  const isWorkAdjacent = WORK_ADJACENT_HOSTS.has(host);
  const isDistractingHost = DISTRACTING_HOSTS.has(host);
  const hasDistractingTitle = [...titleTokens].some((token) => DISTRACTING_TITLE_TERMS.has(token));
  const reasons: string[] = [];

  if (overlap >= 2 || overlapRatio >= 0.45) {
    reasons.push("strong title or URL overlap with intent");
    return { label: "aligned", score: 0.85, reasons };
  }

  if (overlap === 1) {
    reasons.push("weak overlap with intent");
    return { label: "maybe_related", score: 0.55, reasons };
  }

  if (isWorkAdjacent) {
    reasons.push("ambiguous work-adjacent host");
    return { label: "maybe_related", score: 0.45, reasons };
  }

  if (isDistractingHost && overlap === 0) {
    reasons.push("distracting host with no intent overlap");
    return { label: "drift", score: 0.82, reasons };
  }

  if (hasDistractingTitle && overlap === 0) {
    reasons.push("distracting title terms with no intent overlap");
    return { label: "drift", score: 0.72, reasons };
  }

  reasons.push("no meaningful intent overlap");
  return { label: "drift", score: 0.65, reasons };
}

export const heuristicClassifier: DriftClassifier = {
  classify: classifyWithHeuristic
};
