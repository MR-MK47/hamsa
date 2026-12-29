import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { MobileBottomNav, MobileTopBar } from "@/components/hamsa/mobile-nav";
import { SidebarNav } from "@/components/hamsa/sidebar-nav";

export default async function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();

  if (!data?.claims) {
    redirect("/login");
  }

  const ownerEmail =
    typeof data.claims.email === "string" ? data.claims.email : null;

  return (
    <div className="flex min-h-screen flex-1 flex-col md:flex-row">
      <SidebarNav ownerEmail={ownerEmail} />
      <div className="flex min-w-0 flex-1 flex-col">
        <MobileTopBar />
        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6 pb-24 md:px-8 md:py-8 md:pb-8">
          {children}
        </main>
      </div>
      <MobileBottomNav />
    </div>
  );
}
