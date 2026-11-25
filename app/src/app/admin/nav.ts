import type { NavItem } from "@/components/DashboardShell";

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
