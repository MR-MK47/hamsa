"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { HandIcon, LogOutIcon } from "lucide-react";
import { cn } from "cn";
import { signOut } from "@/actions/auth";
import { Button } from "@/components/ui/button";
import { isNavActive, NAV_ITEMS } from "@/components/hamsa/nav-items";

export function MobileTopBar() {
  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b bg-background/95 px-4 backdrop-blur md:hidden">
      <div className="flex items-center gap-2">
        <div className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
          <HandIcon className="size-4" />
        </div>
        <span className="text-sm font-semibold tracking-tight">Hamsa</span>
      </div>

      <form action={signOut}>
        <Button type="submit" variant="ghost" size="sm">
          <LogOutIcon data-icon="inline-start" />
          Sign out
        </Button>
      </form>
    </header>
  );
}

export function MobileBottomNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed inset-x-0 bottom-0 z-20 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <div className="grid grid-cols-6">
        {NAV_ITEMS.map((item) => {
          const active = isNavActive(pathname, item.href);
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex flex-col items-center justify-center gap-1 py-2 text-[10px] font-medium transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                active ? "text-foreground" : "text-muted-foreground"
              )}
            >
              <Icon className="size-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
