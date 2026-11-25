import { ResultsViewer } from "@/components/student/ResultsViewer";

export default async function StudentResultsByIdPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ResultsViewer attemptId={id} />;
}
