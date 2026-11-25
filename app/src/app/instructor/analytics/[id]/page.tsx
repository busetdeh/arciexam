import { AnalyticsView } from "@/components/instructor/AnalyticsView";

export default async function InstructorAnalyticsByIdPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <AnalyticsView examId={id} />;
}
