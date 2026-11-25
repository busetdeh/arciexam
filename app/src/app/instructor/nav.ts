import type { NavItem } from "@/components/DashboardShell";
import type { AuthProfile } from "@/hooks/useAuthUser";

export function getInstructorNav(
  profile?: Pick<AuthProfile, "canManageStudents"> | null
): NavItem[] {
  const items: NavItem[] = [
    { label: "Dasbor Guru / Dosen", href: "/instructor", icon: "dashboard" },
  ];

  if (profile?.canManageStudents) {
    items.push({
      label: "Manajemen Siswa",
      href: "/instructor/students",
      icon: "group",
    });
  }

  items.push(
    { label: "Exam Builder", href: "/instructor/builder", icon: "build" },
    { label: "Analitik & Hasil", href: "/instructor/analytics", icon: "analytics" }
  );

  return items;
}
