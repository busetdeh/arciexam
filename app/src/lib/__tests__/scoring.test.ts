import { describe, expect, it } from "vitest";
import { calculateExamScore, type ScorableQuestion } from "../scoring";

describe("calculateExamScore", () => {
  const sampleQuestions: ScorableQuestion[] = [
    { id: "Q-1", type: "pilihan-ganda", correctOption: "B", points: 20 },
    { id: "Q-2", type: "pilihan-ganda", correctOption: "A", points: 30 },
    { id: "Q-3", type: "numerik", correctOption: "42", points: 50 },
  ];

  it("scores 100 when all answers are correct", () => {
    const res = calculateExamScore(sampleQuestions, {
      "Q-1": "B",
      "Q-2": "A",
      "Q-3": "42",
    });
    expect(res.score).toBe(100);
    expect(res.correctCount).toBe(3);
    expect(res.earnedPoints).toBe(100);
    expect(res.totalPoints).toBe(100);
  });

  it("scores weighted partial credit accurately", () => {
    const res = calculateExamScore(sampleQuestions, {
      "Q-1": "b", // case-insensitive trim check
      "Q-2": "C",
      "Q-3": "42",
    });
    expect(res.score).toBe(70);
    expect(res.correctCount).toBe(2);
  });

  it("skips auto-grading for essay questions", () => {
    const withEssay: ScorableQuestion[] = [
      { id: "Q-1", type: "pilihan-ganda", correctOption: "A", points: 50 },
      { id: "Q-2", type: "esai", correctOption: "anything", points: 50 },
    ];
    const res = calculateExamScore(withEssay, {
      "Q-1": "A",
      "Q-2": "anything",
    });
    expect(res.score).toBe(50);
    expect(res.correctCount).toBe(1);
  });

  it("returns 0 when question list is empty", () => {
    const res = calculateExamScore([], {});
    expect(res.score).toBe(0);
    expect(res.totalQuestions).toBe(0);
  });
});
