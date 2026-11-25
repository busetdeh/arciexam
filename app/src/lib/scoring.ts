export interface ScorableQuestion {
  id: string;
  correctOption: string;
  points: number;
  type?: "pilihan-ganda" | "esai" | "numerik";
}

export interface ScoreResult {
  score: number;
  correctCount: number;
  earnedPoints: number;
  totalPoints: number;
  totalQuestions: number;
}

export function calculateExamScore(
  questions: ScorableQuestion[],
  answers: Record<string, string>
): ScoreResult {
  let correctCount = 0;
  let earnedPoints = 0;
  let totalPoints = 0;

  for (const q of questions) {
    const pts = Number.isFinite(q.points) && q.points > 0 ? q.points : 0;
    totalPoints += pts;
    const given = (answers[q.id] ?? "").trim();
    if (!given) continue;

    if (q.type === "esai") {
      // Essay questions are flagged for manual review; auto-award 0 until graded
      continue;
    }

    if (given.toLowerCase() === (q.correctOption ?? "").trim().toLowerCase()) {
      correctCount++;
      earnedPoints += pts;
    }
  }

  const score =
    totalPoints > 0 ? Math.round((earnedPoints / totalPoints) * 100) : 0;

  return {
    score,
    correctCount,
    earnedPoints,
    totalPoints,
    totalQuestions: questions.length,
  };
}
