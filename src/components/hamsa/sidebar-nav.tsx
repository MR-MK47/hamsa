"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { HandIcon, LogOutIcon } from "lucide-react";
import { cn } from "cn";
import { signOut } from "@/actions/auth";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { isNavActive, NAV_ITEMS } from "@/components/hamsa/nav-items";

type SidebarNavProps = {
  ownerEmail: string | null;
};

export function SidebarNav({ ownerEmail }: SidebarNavProps) {
  const pathname = usePathname();

  return (
    <aside className="hidden md:sticky md:top-0 md:flex md:h-screen md:w-64 md:shrink-0 md:flex-col md:border-r md:bg-sidebar md:text-sidebar-foreground">
      <div className="flex h-16 items-center gap-2.5 px-5">
        <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <HandIcon className="size-4" />
        </div>
        <div className="flex flex-col leading-tight">
          <span className="text-sm font-semibold tracking-tight">Hamsa</span>
          <span className="text-xs text-muted-foreground">Outreach Hub</span>
        </div>
      </div>

      <Separator />

      <nav
        aria-label="Primary navigation"
        className="flex flex-1 flex-col gap-1 p-3"
      >
        {NAV_ITEMS.map((item) => {
          const active = isNavActive(pathname, item.href);
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                active
                  ? "bg-sidebar-accent text-sidebar-accent-foreground"
                  : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground"
              )}
            >
              <Icon className="size-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <Separator />

      <div className="flex flex-col gap-3 p-4">
        {ownerEmail ? (
          <div className="flex flex-col gap-0.5 px-1">
            <span className="text-xs font-medium text-muted-foreground">
              Signed in
            </span>
            <span className="truncate text-xs font-medium text-sidebar-foreground">
              {ownerEmail}
            </span>
          </div>
        ) : null}

        <form action={signOut}>
          <Button type="submit" variant="outline" size="sm" className="w-full">
            <LogOutIcon data-icon="inline-start" />
            Sign out
          </Button>
        </form>
      </div>
    </aside>
  );
}
