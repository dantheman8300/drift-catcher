import { describe, expect, it } from "vitest";
import type { TabActivityEvent } from "@drift-catcher/shared";
import { classifyWithHeuristic, heuristicClassifier } from "./heuristicClassifier";

function event(overrides: Partial<TabActivityEvent>): TabActivityEvent {
  return {
    id: "evt-1",
    activity: "activated",
    url: "https://example.com",
    title: "",
    occurredAt: "2026-05-03T16:00:00.000Z",
    source: {
      browser: "chrome",
      extensionVersion: "0.0.1"
    },
    ...overrides
  };
}

describe("classifyWithHeuristic", () => {
  it("classifies strong intent overlap as aligned", () => {
    const result = classifyWithHeuristic({
      intent: "Prepare frontend system design interview",
      event: event({
        url: "https://www.greatfrontend.com/system-design",
        title: "Frontend system design interview guide"
      })
    });

    expect(result.label).toBe("aligned");
    expect(result.score).toBeGreaterThanOrEqual(0.7);
    expect(result.reasons).toContain("strong title or URL overlap with intent");
  });

  it("classifies ambiguous work tools as maybe related", () => {
    const result = classifyWithHeuristic({
      intent: "Work on Drift Catcher architecture",
      event: event({
        url: "https://github.com/electron-vite/electron-vite",
        title: "electron-vite documentation"
      })
    });

    expect(result.label).toBe("maybe_related");
    expect(result.score).toBe(0.45);
    expect(result.reasons).toContain("ambiguous work-adjacent host");
  });

  it("classifies unrelated distracting pages as drift", () => {
    const result = classifyWithHeuristic({
      intent: "Prepare frontend system design interview",
      event: event({
        url: "https://www.youtube.com/watch?v=abc123",
        title: "Minecraft farm tutorial"
      })
    });

    expect(result.label).toBe("drift");
    expect(result.reasons).toContain("distracting host with no intent overlap");
  });

  it("does not classify a short intent with one distracting-page overlap as aligned", () => {
    const result = classifyWithHeuristic({
      intent: "design",
      event: event({
        url: "https://www.youtube.com/watch?v=def456",
        title: "Design compilation trailer"
      })
    });

    expect(result.label).not.toBe("aligned");
  });

  it("exposes the heuristic through the async classifier interface", async () => {
    await expect(
      heuristicClassifier.classify({
        intent: "Prepare frontend system design interview",
        event: event({
          url: "https://www.greatfrontend.com/system-design",
          title: "Frontend system design interview guide"
        })
      })
    ).resolves.toMatchObject({
      label: "aligned"
    });
  });
});
