import Link from "next/link";
import { redirect } from "next/navigation";
import { UploadIcon } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { AddLeadDialog } from "@/components/hamsa/add-lead-dialog";
import {
  LeadsTableClient,
  type LeadChannelActivity,
  type LeadRow,
} from "@/components/hamsa/leads-table-client";
import { PageHeader } from "@/components/hamsa/page-header";

const PAGE_SIZE = 25;

type LeadsPageProps = {
  searchParams: Promise<{
    q?: string;
    status?: string;
    country?: string;
    channel?: string;
    page?: string;
  }>;
};

function sanitizeIlike(raw: string): string {
  return raw.replace(/[%_,()]/g, " ").trim();
}

export default async function LeadsPage({ searchParams }: LeadsPageProps) {
  const params = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const q = params.q?.trim() ?? "";
  const status = params.status?.trim() || "all";
  const country = params.country?.trim() || "all";
  const channel = params.channel?.trim() || "all";
  const parsedPage = Number.parseInt(params.page ?? "1", 10);
  const page = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;

  // Fetch distinct country codes, sender accounts, and templates in parallel
  const [
    { data: countryRows },
    { data: senderAccounts },
    { data: templates },
  ] = await Promise.all([
    supabase
      .from("leads")
      .select("country_code")
      .eq("owner_id", user.id)
      .not("country_code", "is", null),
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

  const countries = Array.from(
    new Set(
      (countryRows ?? [])
        .map((r) => r.country_code?.trim())
        .filter((v): v is string => Boolean(v))
    )
  ).sort();

  // Optional filter for touched_<channel>
  let touchedFilterIds: string[] | null = null;
  if (channel.startsWith("touched_")) {
    const ch = channel.replace("touched_", "");
    if (ch === "whatsapp" || ch === "linkedin" || ch === "email") {
      const [{ data: logRows }, taskResult] = await Promise.all([
        supabase
          .from("activity_logs")
          .select("lead_id")
          .eq("owner_id", user.id)
          .eq("channel", ch),
        ch === "email"
          ? Promise.resolve({ data: [] as { lead_id: string }[] })
          : supabase
              .from("outreach_tasks")
              .select("lead_id")
              .eq("owner_id", user.id)
              .eq("channel", ch)
              .eq("status", "sent"),
      ]);

      const idSet = new Set<string>();
      for (const row of logRows ?? []) idSet.add(row.lead_id);
      for (const row of taskResult.data ?? []) idSet.add(row.lead_id);
      touchedFilterIds = Array.from(idSet);
    }
  }

  let leadRows: LeadRow[] = [];
  let totalCount = 0;

  if (touchedFilterIds !== null && touchedFilterIds.length === 0) {
    leadRows = [];
    totalCount = 0;
  } else {
    let query = supabase
      .from("leads")
      .select("*", { count: "exact" })
      .eq("owner_id", user.id);

    if (q) {
      const safe = sanitizeIlike(q);
      if (safe) {
        query = query.or(
          `full_name.ilike.%${safe}%,company.ilike.%${safe}%,email.ilike.%${safe}%,phone_e164.ilike.%${safe}%`
        );
      }
    }

    if (status !== "all") {
      query = query.eq("global_status", status);
    }

    if (country !== "all") {
      query = query.eq("country_code", country);
    }

    if (channel === "has_whatsapp") {
      query = query.not("phone_e164", "is", null);
    } else if (channel === "has_linkedin") {
      query = query.not("linkedin_url", "is", null);
    } else if (channel === "has_email") {
      query = query.not("email", "is", null);
    } else if (touchedFilterIds !== null) {
      query = query.in("id", touchedFilterIds);
    }

    const from = (page - 1) * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;

    const { data, count, error } = await query
      .order("created_at", { ascending: false })
      .range(from, to);

    if (error) {
      throw new Error(error.message);
    }

    totalCount = count ?? 0;
    const pageLeads = data ?? [];
    const pageLeadIds = pageLeads.map((l) => l.id);

    const touchedMap = new Map<string, LeadChannelActivity>();
    if (pageLeadIds.length > 0) {
      const [{ data: logs }, { data: tasks }] = await Promise.all([
        supabase
          .from("activity_logs")
          .select("lead_id, channel")
          .eq("owner_id", user.id)
          .in("lead_id", pageLeadIds),
        supabase
          .from("outreach_tasks")
          .select("lead_id, channel, status")
          .eq("owner_id", user.id)
          .in("lead_id", pageLeadIds)
          .eq("status", "sent"),
      ]);

      const markTouched = (leadId: string, ch: string) => {
        const entry = touchedMap.get(leadId) ?? {
          whatsapp: false,
          linkedin: false,
          email: false,
        };
        if (ch === "whatsapp") entry.whatsapp = true;
        if (ch === "linkedin") entry.linkedin = true;
        if (ch === "email") entry.email = true;
        touchedMap.set(leadId, entry);
      };

      for (const row of logs ?? []) markTouched(row.lead_id, row.channel);
      for (const row of tasks ?? []) markTouched(row.lead_id, row.channel);
    }

    leadRows = pageLeads.map((lead) => ({
      ...lead,
      touched: touchedMap.get(lead.id) ?? {
        whatsapp: false,
        linkedin: false,
        email: false,
      },
    }));
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Leads"
        description="Unified CRM across WhatsApp, LinkedIn, and Cold Email."
        actions={
          <div className="flex items-center gap-2">
            <Button
              render={<Link href="/import" />}
              nativeButton={false}
              variant="outline"
            >
              <UploadIcon data-icon="inline-start" />
              Import CSV
            </Button>
            <AddLeadDialog />
          </div>
        }
      />

      <LeadsTableClient
        leads={leadRows}
        totalCount={totalCount}
        page={page}
        pageSize={PAGE_SIZE}
        countries={countries}
        filters={{ q, status, country, channel }}
        senderAccounts={senderAccounts ?? []}
        templates={templates ?? []}
      />
    </div>
  );
}
