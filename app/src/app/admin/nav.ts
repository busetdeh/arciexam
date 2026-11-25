import type { NavItem } from "@/components/DashboardShell";
import type { AuthProfile } from "@/hooks/useAuthUser";

export const ADMIN_NAV: NavItem[] = [
  { label: "Dasbor Admin", href: "/admin", icon: "dashboard" },
  { label: "Sekolah & Institusi", href: "/admin/institutions", icon: "apartment" },
  { label: "Tagihan & Reporting", href: "/admin/billing", icon: "receipt_long" },
  {
    label: "Konten Portal",
    href: "/admin/portal-content",
    icon: "web",
    children: [
      { label: "Paket Harga", href: "/admin/pricing", icon: "sell" },
    ],
  },
  { label: "Pengaturan & Integrasi", href: "/admin/settings", icon: "settings" },
];

export const OPERATOR_NAV: NavItem[] = [
  { label: "Dasbor Sekolah", href: "/admin", icon: "dashboard" },
  { label: "Sekolah & Siswa", href: "/admin/institutions", icon: "apartment" },
];

export function isRootOwner(
  profile?: Pick<AuthProfile, "email" | "institution"> | null
): boolean {
  if (!profile) return false;
  const email = (profile.email ?? "").trim().toLowerCase();
  const inst = (profile.institution ?? "").trim().toLowerCase();
  return (
    email === "guntur@arciexam.com" ||
    inst.includes("arci exam pusat") ||
    inst.includes("superadmin")
  );
}

export function getAdminNav(
  profile?: Pick<AuthProfile, "email" | "institution"> | null
): NavItem[] {
  return isRootOwner(profile) ? ADMIN_NAV : OPERATOR_NAV;
}

export function getAdminRoleLabel(
  profile?: Pick<AuthProfile, "email" | "institution"> | null
): string {
  return isRootOwner(profile) ? "Superadmin / Owner" : "Operator Sekolah";
}
