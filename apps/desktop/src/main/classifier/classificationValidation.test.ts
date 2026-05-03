import { describe, expect, it } from "vitest";
import { parseDriftClassification } from "./classificationValidation";

describe("parseDriftClassification", () => {
  it("accepts valid provider output", () => {
    const result = parseDriftClassification({
      label: "maybe_related",
      score: 0.61,
      reasons: ["The page is a work tool but the title is broad."]
    });

    expect(result).toEqual({
      label: "maybe_related",
      score: 0.61,
      reasons: ["The page is a work tool but the title is broad."]
    });
  });

  it("clamps scores and limits reasons", () => {
    const result = parseDriftClassification({
      label: "drift",
      score: 2,
      reasons: ["one", "two", "three", "four"]
    });

    expect(result).toEqual({
      label: "drift",
      score: 1,
      reasons: ["one", "two", "three"]
    });
  });

  it("ignores invalid reasons after the first three", () => {
    const result = parseDriftClassification({
      label: "drift",
      score: 0.9,
      reasons: ["one", "two", "three", ""]
    });

    expect(result).toEqual({
      label: "drift",
      score: 0.9,
      reasons: ["one", "two", "three"]
    });
  });

  it("rejects invalid labels", () => {
    expect(() =>
      parseDriftClassification({
        label: "off_task",
        score: 0.8,
        reasons: ["unsupported label"]
      })
    ).toThrow("classification.label must be aligned, maybe_related, or drift");
  });

  it("rejects invalid scores", () => {
    expect(() =>
      parseDriftClassification({
        label: "aligned",
        score: Number.NaN,
        reasons: ["score is not finite"]
      })
    ).toThrow("classification.score must be a finite number");
  });

  it("rejects malformed provider output", () => {
    expect(() => parseDriftClassification(null)).toThrow("classification must be an object");
  });

  it("rejects missing reasons", () => {
    expect(() =>
      parseDriftClassification({
        label: "aligned",
        score: 0.8,
        reasons: []
      })
    ).toThrow("classification.reasons must contain one to three strings");
  });
});
