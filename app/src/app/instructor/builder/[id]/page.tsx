import { ExamBuilderView } from "@/components/instructor/ExamBuilderView";

export default async function ExamBuilderByIdPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ExamBuilderView examId={id} />;
}
