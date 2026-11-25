import { ExamRunner } from "@/components/student/ExamRunner";

export default async function StudentExamByIdPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ExamRunner examId={id} />;
}
