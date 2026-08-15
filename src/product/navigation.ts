export interface ProductNavigationItem {
  href: string;
  label: string;
  shortLabel: string;
  marker: string;
}

export const PRODUCT_NAVIGATION: readonly ProductNavigationItem[] = [
  { href: "/use-soon", label: "Use Soon", shortLabel: "Soon", marker: "01" },
  { href: "/cards", label: "My Cards", shortLabel: "Cards", marker: "02" },
  { href: "/best-card", label: "Best Card", shortLabel: "Best", marker: "03" },
  { href: "/reminders", label: "Reminders", shortLabel: "Alerts", marker: "04" },
  { href: "/settings", label: "Settings", shortLabel: "Settings", marker: "05" },
] as const;
