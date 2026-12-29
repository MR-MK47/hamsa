import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  LeadDetailClient,
  type TaskWithSender,
} from "@/components/hamsa/lead-detail-client";

type LeadDetailPageProps = {
  params: Promise<{ id: string }>;
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function LeadDetailPage({ params }: LeadDetailPageProps) {
  const { id } = await params;

  if (!UUID_REGEX.test(id)) {
    notFound();
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const [
    { data: lead, error: leadError },
    { data: activities },
    { data: tasks },
    { data: senderAccounts },
    { data: templates },
  ] = await Promise.all([
    supabase
      .from("leads")
      .select("*")
      .eq("id", id)
      .eq("owner_id", user.id)
      .single(),
    supabase
      .from("activity_logs")
      .select("*")
      .eq("lead_id", id)
      .eq("owner_id", user.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("outreach_tasks")
      .select("*, sender_accounts(label, color_hex)")
      .eq("lead_id", id)
      .eq("owner_id", user.id)
      .order("scheduled_for", { ascending: false }),
    supabase
      .from("sender_accounts")
      .select("*")
      .eq("owner_id", user.id)
      .order("channel", { ascending: false })
      .order("label", { ascending: true }),
    supabase
      .from("message_templates")
      .select("*")
      .eq("owner_id", user.id)
      .order("created_at", { ascending: false }),
  ]);

  if (leadError || !lead) {
    notFound();
  }

  return (
    <LeadDetailClient
      lead={lead}
      activities={activities ?? []}
      tasks={(tasks ?? []) as TaskWithSender[]}
      senderAccounts={senderAccounts ?? []}
      templates={templates ?? []}
    />
  );
}
