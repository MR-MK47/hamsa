import { redirect } from "next/navigation";
import {
  CheckCircle2Icon,
  ClockIcon,
  UsersIcon,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PageHeader } from "@/components/hamsa/page-header";
import { SenderAccountCard } from "@/components/hamsa/sender-account-card";

export default async function OverviewPage() {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();

  if (!claimsData?.claims) {
    redirect("/login");
  }

  const now = new Date();
  const startOfTodayUtc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  );
  const startOfTomorrowUtc = new Date(startOfTodayUtc);
  startOfTomorrowUtc.setUTCDate(startOfTomorrowUtc.getUTCDate() + 1);

  const [
    totalLeadsResult,
    queuedTodayResult,
    sentTodayResult,
    senderAccountsResult,
  ] = await Promise.all([
    supabase.from("leads").select("*", { count: "exact", head: true }),
    supabase
      .from("outreach_tasks")
      .select("*", { count: "exact", head: true })
      .in("status", ["queued", "notified"])
      .gte("scheduled_for", startOfTodayUtc.toISOString())
      .lt("scheduled_for", startOfTomorrowUtc.toISOString()),
    supabase
      .from("outreach_tasks")
      .select("*", { count: "exact", head: true })
      .eq("status", "sent")
      .gte("sent_at", startOfTodayUtc.toISOString())
      .lt("sent_at", startOfTomorrowUtc.toISOString()),
    supabase
      .from("sender_accounts")
      .select("*")
      .order("channel", { ascending: false })
      .order("label", { ascending: true }),
  ]);

  if (totalLeadsResult.error) throw totalLeadsResult.error;
  if (queuedTodayResult.error) throw queuedTodayResult.error;
  if (sentTodayResult.error) throw sentTodayResult.error;
  if (senderAccountsResult.error) throw senderAccountsResult.error;

  const totalLeads = totalLeadsResult.count ?? 0;
  const queuedToday = queuedTodayResult.count ?? 0;
  const sentToday = sentTodayResult.count ?? 0;
  const senderAccounts = senderAccountsResult.data ?? [];

  const metrics = [
    {
      label: "Total Leads",
      value: totalLeads,
      description: "Saved across all channels",
      icon: UsersIcon,
    },
    {
      label: "Queued Today",
      value: queuedToday,
      description: "Scheduled for today (UTC)",
      icon: ClockIcon,
    },
    {
      label: "Sent Today",
      value: sentToday,
      description: "Marked sent today (UTC)",
      icon: CheckCircle2Icon,
    },
  ];

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Overview"
        description="Live summary of your leads, daily queue, and configured sender accounts."
      />

      <section
        aria-label="Key metrics"
        className="grid gap-4 sm:grid-cols-3"
      >
        {metrics.map((metric) => {
          const Icon = metric.icon;

          return (
            <Card key={metric.label}>
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardDescription>{metric.label}</CardDescription>
                  <Icon className="size-4 text-muted-foreground" />
                </div>
                <CardTitle className="text-3xl font-semibold tabular-nums">
                  {metric.value}
                </CardTitle>
                <CardDescription className="text-xs">
                  {metric.description}
                </CardDescription>
              </CardHeader>
            </Card>
          );
        })}
      </section>

      <section aria-label="Sender accounts" className="flex flex-col gap-4">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold tracking-tight">
            Sender Accounts
          </h2>
          <span className="text-xs text-muted-foreground">
            {senderAccounts.length} configured
          </span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {senderAccounts.map((account) => (
            <SenderAccountCard key={account.id} account={account} />
          ))}
        </div>
      </section>
    </div>
  );
}
