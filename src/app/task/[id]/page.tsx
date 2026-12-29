import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { TaskExecutionClient } from "@/components/hamsa/task-execution-client";

export default async function TaskExecutionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: task, error: taskError } = await supabase
    .from("outreach_tasks")
    .select("*")
    .eq("id", id)
    .eq("owner_id", user.id)
    .single();

  if (taskError || !task) {
    notFound();
  }

  const [leadRes, senderRes, logsRes] = await Promise.all([
    supabase
      .from("leads")
      .select("*")
      .eq("id", task.lead_id)
      .eq("owner_id", user.id)
      .single(),
    supabase
      .from("sender_accounts")
      .select("*")
      .eq("id", task.sender_account_id)
      .eq("owner_id", user.id)
      .single(),
    supabase
      .from("activity_logs")
      .select("*")
      .eq("lead_id", task.lead_id)
      .eq("owner_id", user.id)
      .order("created_at", { ascending: false })
      .limit(5),
  ]);

  if (leadRes.error || !leadRes.data || senderRes.error || !senderRes.data) {
    notFound();
  }

  return (
    <TaskExecutionClient
      task={task}
      lead={leadRes.data}
      sender={senderRes.data}
      recentLogs={logsRes.data ?? []}
    />
  );
}
