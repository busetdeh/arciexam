export function parseUnitAndClass(
  unit?: string | null,
  explicitClass?: string | null
): {
  unit: string;
  className: string;
} {
  const rawExplicit = (explicitClass ?? "").trim();
  const rawUnit = (unit ?? "").trim();

  if (rawExplicit) {
    const cleanSchool = rawUnit.replace(/\s*\([^)]*\)\s*$/, "").trim() || rawUnit;
    return {
      unit: cleanSchool || "-",
      className: rawExplicit,
    };
  }

  const match = rawUnit.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  if (match) {
    return {
      unit: match[1].trim() || rawUnit,
      className: match[2].trim(),
    };
  }

  return {
    unit: rawUnit || "-",
    className: "",
  };
}

export function formatUnitWithClass(school: string, className?: string | null): string {
  const cleanSchool = school.replace(/\s*\([^)]*\)\s*$/, "").trim();
  const cleanClass = (className ?? "").trim();
  if (!cleanClass) return cleanSchool || "Institusi";
  return `${cleanSchool || "Institusi"} (${cleanClass})`;
}
