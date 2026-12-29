import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/hamsa/page-header";
import { SettingsClient } from "@/components/hamsa/settings-client";

export default async function SettingsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: accounts, error } = await supabase
    .from("sender_accounts")
    .select("*")
    .eq("owner_id", user.id)
    .order("created_at", { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  const envUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  let appUrl = envUrl ? envUrl.replace(/\/+$/, "") : "";
  if (!appUrl) {
    const reqHeaders = await headers();
    const host =
      reqHeaders.get("x-forwarded-host") ?? reqHeaders.get("host") ?? "";
    const proto =
      reqHeaders.get("x-forwarded-proto") ??
      (host.startsWith("localhost") || host.startsWith("127.0.0.1")
        ? "http"
        : "https");
    appUrl = host ? `${proto}://${host}` : "http://localhost:3000";
  }

  const integrations = {
    telegramBotToken: Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim()),
    telegramChatId: Boolean(process.env.TELEGRAM_CHAT_ID?.trim()),
    cronSecret: Boolean(process.env.CRON_SECRET?.trim()),
    plusvibeWebhookSecret: Boolean(process.env.PLUSVIBE_WEBHOOK_SECRET?.trim()),
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Settings"
        description="Manage your sender accounts, integrations, sending windows, and local backups."
      />
      <SettingsClient
        accounts={accounts ?? []}
        appUrl={appUrl}
        integrations={integrations}
      />
    </div>
  );
}
