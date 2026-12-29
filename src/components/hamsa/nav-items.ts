"use client";

import {
  FileTextIcon,
  LayoutDashboardIcon,
  ListTodoIcon,
  SettingsIcon,
  UploadIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
};

export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Overview", icon: LayoutDashboardIcon },
  { href: "/leads", label: "Leads", icon: UsersIcon },
  { href: "/import", label: "Import", icon: UploadIcon },
  { href: "/queue", label: "Queue", icon: ListTodoIcon },
  { href: "/templates", label: "Templates", icon: FileTextIcon },
  { href: "/settings", label: "Settings", icon: SettingsIcon },
];

export function isNavActive(pathname: string, href: string): boolean {
  if (href === "/") {
    return pathname === "/";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}
