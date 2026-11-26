/**
 * Utility functions for exam schedule and duration calculations.
 */

export function calculateEndsAt(startsAtStr: string, durationMinutes: number): string {
  if (!startsAtStr || !durationMinutes || isNaN(durationMinutes) || durationMinutes <= 0) {
    return "";
  }
  const startDate = new Date(startsAtStr);
  if (isNaN(startDate.getTime())) return "";
  const endDate = new Date(startDate.getTime() + durationMinutes * 60 * 1000);

  const pad = (n: number) => n.toString().padStart(2, "0");
  const year = endDate.getFullYear();
  const month = pad(endDate.getMonth() + 1);
  const day = pad(endDate.getDate());
  const hours = pad(endDate.getHours());
  const minutes = pad(endDate.getMinutes());

  return `${year}-${month}-${day}T${hours}:${minutes}`;
}
