/**
 * Utility functions for exam schedule and duration calculations.
 */

export function toLocalDatetimeInputString(dateStrOrObj?: string | Date | null): string {
  if (!dateStrOrObj) return "";
  const d = typeof dateStrOrObj === "string" ? new Date(dateStrOrObj) : dateStrOrObj;
  if (isNaN(d.getTime())) return "";
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function calculateEndsAt(startsAtStr: string, durationMinutes: number): string {
  if (!startsAtStr || !durationMinutes || isNaN(durationMinutes) || durationMinutes <= 0) {
    return "";
  }
  const startDate = new Date(startsAtStr);
  if (isNaN(startDate.getTime())) return "";
  const endDate = new Date(startDate.getTime() + durationMinutes * 60 * 1000);

  return toLocalDatetimeInputString(endDate);
}
