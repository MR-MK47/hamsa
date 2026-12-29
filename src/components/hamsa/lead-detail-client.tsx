"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeftIcon,
  CalendarIcon,
  CopyIcon,
  Loader2Icon,
  MessageSquarePlusIcon,
  SaveIcon,
  SendIcon,
  Trash2Icon,
} from "lucide-react";
import { toast } from "sonner";
import { addLeadNote, deleteLead, updateLead } from "@/actions/leads";
import { LEAD_STATUS_META, type LeadStatus } from "@/lib/constants";
import type { Tables } from "@/types/database";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { LeadStatusSelect } from "@/components/hamsa/lead-status-select";
import { BulkQueueDialog } from "@/components/hamsa/bulk-queue-dialog";

export type TaskWithSender = Tables<"outreach_tasks"> & {
  sender_accounts: Pick<Tables<"sender_accounts">, "label" | "color_hex"> | null;
};

type LeadDetailClientProps = {
  lead: Tables<"leads">;
  activities: Tables<"activity_logs">[];
  tasks: TaskWithSender[];
  senderAccounts: Tables<"sender_accounts">[];
  templates: Tables<"message_templates">[];
};

const NOTE_CHANNEL_ITEMS = [
  { label: "WhatsApp", value: "whatsapp" },
  { label: "LinkedIn", value: "linkedin" },
  { label: "Email", value: "email" },
] as const;

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function channelLabel(channel: string): string {
  if (channel === "whatsapp") return "WhatsApp";
  if (channel === "linkedin") return "LinkedIn";
  return "Email";
}

function taskStatusVariant(
  status: string
): "default" | "secondary" | "outline" | "destructive" {
  if (status === "sent") return "default";
  if (status === "cancelled" || status === "failed") return "destructive";
  if (status === "notified") return "secondary";
  return "outline";
}

export function LeadDetailClient({
  lead,
  activities,
  tasks,
  senderAccounts,
  templates,
}: LeadDetailClientProps) {
  const router = useRouter();
  const [isSaving, startSaving] = useTransition();
  const [isAddingNote, startAddingNote] = useTransition();
  const [isDeleting, startDeleting] = useTransition();
  const [queueOpen, setQueueOpen] = useState(false);

  const [fullName, setFullName] = useState(lead.full_name);
  const [firstName, setFirstName] = useState(lead.first_name ?? "");
  const [company, setCompany] = useState(lead.company ?? "");
  const [role, setRole] = useState(lead.role ?? "");
  const [phone, setPhone] = useState(lead.phone_e164 ?? "");
  const [email, setEmail] = useState(lead.email ?? "");
  const [linkedinUrl, setLinkedinUrl] = useState(lead.linkedin_url ?? "");
  const [countryCode, setCountryCode] = useState(lead.country_code ?? "");
  const [notes, setNotes] = useState(lead.notes ?? "");

  const [noteChannel, setNoteChannel] = useState<string>(
    lead.phone_e164 ? "whatsapp" : lead.linkedin_url ? "linkedin" : "email"
  );
  const [noteText, setNoteText] = useState("");

  async function copyValue(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`Copied ${label}.`);
    } catch {
      toast.error(`Failed to copy ${label}.`);
    }
  }

  function handleSaveLead(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    startSaving(async () => {
      const result = await updateLead(lead.id, {
        full_name: fullName,
        first_name: firstName,
        company,
        role,
        phone,
        email,
        linkedin_url: linkedinUrl,
        country_code: countryCode,
        notes,
      });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      setPhone(result.data.phone_e164 ?? "");
      setEmail(result.data.email ?? "");
      setLinkedinUrl(result.data.linkedin_url ?? "");
      setCountryCode(result.data.country_code ?? "");
      setFirstName(result.data.first_name ?? "");
      toast.success("Lead saved.");
      router.refresh();
    });
  }

  function handleAddNote(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!noteText.trim()) return;

    startAddingNote(async () => {
      const result = await addLeadNote(lead.id, noteChannel, noteText);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setNoteText("");
      toast.success("Note added to timeline.");
      router.refresh();
    });
  }

  function handleDeleteLead() {
    const confirmed = window.confirm(
      `Delete ${lead.full_name}? All tasks and activity logs for this lead will be removed.`
    );
    if (!confirmed) return;

    startDeleting(async () => {
      const result = await deleteLead(lead.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Lead deleted.");
      router.push("/leads");
    });
  }

  const statusMeta =
    LEAD_STATUS_META[lead.global_status as LeadStatus] ?? LEAD_STATUS_META.new;

  const channelItems = NOTE_CHANNEL_ITEMS.map((item) => ({
    label: item.label,
    value: item.value,
  }));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-2">
          <Link
            href="/leads"
            className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <ArrowLeftIcon className="size-4" />
            Back to Leads
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">
              {lead.full_name}
            </h1>
            <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
            {lead.country_code ? (
              <Badge variant="outline">{lead.country_code}</Badge>
            ) : null}
          </div>
          {(lead.role || lead.company) ? (
            <p className="text-sm text-muted-foreground">
              {[lead.role, lead.company].filter(Boolean).join(" · ")}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={() => setQueueOpen(true)}>
            <SendIcon data-icon="inline-start" />
            Queue Message
          </Button>
          <LeadStatusSelect
            leadId={lead.id}
            status={lead.global_status}
            size="default"
            onStatusChanged={() => router.refresh()}
          />
          <Button
            variant="outline"
            size="sm"
            onClick={handleDeleteLead}
            disabled={isDeleting}
          >
            <Trash2Icon data-icon="inline-start" />
            Delete
          </Button>
        </div>
      </div>

      <BulkQueueDialog
        open={queueOpen}
        onOpenChange={setQueueOpen}
        selectedLeads={[lead]}
        senderAccounts={senderAccounts}
        templates={templates}
      />

      {/* Quick Copy Bar (Copy-First) */}
      <div className="flex flex-wrap items-center gap-2">
        {lead.phone_e164 ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => copyValue(lead.phone_e164!, "phone number")}
          >
            <CopyIcon data-icon="inline-start" />
            Copy Phone ({lead.phone_e164})
          </Button>
        ) : null}
        {lead.email ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => copyValue(lead.email!, "email")}
          >
            <CopyIcon data-icon="inline-start" />
            Copy Email ({lead.email})
          </Button>
        ) : null}
        {lead.linkedin_url ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => copyValue(lead.linkedin_url!, "LinkedIn URL")}
          >
            <CopyIcon data-icon="inline-start" />
            Copy LinkedIn
          </Button>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Editable Lead Card */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Lead Details</CardTitle>
            <CardDescription>
              Edit contact details and notes. Changing status to Replied,
              Booked, or DNC automatically cancels queued tasks.
            </CardDescription>
          </CardHeader>

          <form onSubmit={handleSaveLead}>
            <CardContent className="flex flex-col gap-4">
              <FieldGroup className="gap-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor="detail-full-name">
                      Full Name *
                    </FieldLabel>
                    <Input
                      id="detail-full-name"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="detail-first-name">
                      First Name
                    </FieldLabel>
                    <Input
                      id="detail-first-name"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                    />
                  </Field>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor="detail-company">Company</FieldLabel>
                    <Input
                      id="detail-company"
                      value={company}
                      onChange={(e) => setCompany(e.target.value)}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="detail-role">Role</FieldLabel>
                    <Input
                      id="detail-role"
                      value={role}
                      onChange={(e) => setRole(e.target.value)}
                    />
                  </Field>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <Field className="sm:col-span-2">
                    <FieldLabel htmlFor="detail-phone">
                      Phone (E.164)
                    </FieldLabel>
                    <Input
                      id="detail-phone"
                      placeholder="+96891234567"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="detail-country">Country</FieldLabel>
                    <Input
                      id="detail-country"
                      placeholder="OM"
                      value={countryCode}
                      onChange={(e) => setCountryCode(e.target.value)}
                    />
                  </Field>
                </div>

                <Field>
                  <FieldLabel htmlFor="detail-email">Email</FieldLabel>
                  <Input
                    id="detail-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="detail-linkedin">
                    LinkedIn URL
                  </FieldLabel>
                  <Input
                    id="detail-linkedin"
                    placeholder="https://linkedin.com/in/..."
                    value={linkedinUrl}
                    onChange={(e) => setLinkedinUrl(e.target.value)}
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="detail-notes">Notes</FieldLabel>
                  <Textarea
                    id="detail-notes"
                    rows={4}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </Field>
              </FieldGroup>
            </CardContent>

            <CardFooter className="mt-4 justify-between">
              <span className="text-xs text-muted-foreground">
                Updated {formatDateTime(lead.updated_at)}
              </span>
              <Button type="submit" disabled={isSaving}>
                {isSaving ? (
                  <Loader2Icon
                    data-icon="inline-start"
                    className="animate-spin"
                  />
                ) : (
                  <SaveIcon data-icon="inline-start" />
                )}
                Save Changes
              </Button>
            </CardFooter>
          </form>
        </Card>

        {/* Timeline & Tasks Column */}
        <div className="flex flex-col gap-6 lg:col-span-7">
          {/* Add Note */}
          <Card>
            <CardHeader>
              <CardTitle>Add Note</CardTitle>
              <CardDescription>
                Log a call, reply, or manual touchpoint on the timeline.
              </CardDescription>
            </CardHeader>
            <form onSubmit={handleAddNote}>
              <CardContent className="flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <Select
                    items={channelItems}
                    value={noteChannel}
                    onValueChange={(val) => setNoteChannel(val ?? "whatsapp")}
                  >
                    <SelectTrigger className="w-[144px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                      <SelectGroup>
                        {channelItems.map((item) => (
                          <SelectItem key={item.value} value={item.value}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>
                <Textarea
                  placeholder="Write a note or summary of your conversation..."
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                />
              </CardContent>
              <CardFooter className="mt-3 justify-end">
                <Button
                  type="submit"
                  size="sm"
                  disabled={isAddingNote || !noteText.trim()}
                >
                  {isAddingNote ? (
                    <Loader2Icon
                      data-icon="inline-start"
                      className="animate-spin"
                    />
                  ) : (
                    <MessageSquarePlusIcon data-icon="inline-start" />
                  )}
                  Add Note
                </Button>
              </CardFooter>
            </form>
          </Card>

          {/* Outreach Tasks Preview */}
          <Card>
            <CardHeader>
              <CardTitle>Outreach Tasks ({tasks.length})</CardTitle>
              <CardDescription>
                Queued, sent, and cancelled tasks scheduled for this lead.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {tasks.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No outreach tasks yet. Click Queue Message above to schedule one.
                </p>
              ) : (
                <div className="flex flex-col gap-3">
                  {tasks.map((task) => (
                    <div
                      key={task.id}
                      className="flex flex-col gap-2 rounded-lg border p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge variant={taskStatusVariant(task.status)}>
                            {task.status}
                          </Badge>
                          <Badge variant="outline">
                            {channelLabel(task.channel)}
                          </Badge>
                          {task.sender_accounts ? (
                            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                              <span
                                className="size-2 rounded-full"
                                style={{
                                  backgroundColor:
                                    task.sender_accounts.color_hex,
                                }}
                              />
                              {task.sender_accounts.label}
                            </span>
                          ) : null}
                        </div>
                        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                          <CalendarIcon className="size-3.5" />
                          {formatDateTime(task.sent_at ?? task.scheduled_for)}
                        </span>
                      </div>
                      <p className="line-clamp-3 text-sm text-muted-foreground">
                        {task.message_body}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Unified Activity Timeline */}
          <Card>
            <CardHeader>
              <CardTitle>Activity Timeline ({activities.length})</CardTitle>
              <CardDescription>
                Chronological history across WhatsApp, LinkedIn, and Email.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {activities.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No activity logged yet.
                </p>
              ) : (
                <div className="flex flex-col gap-4">
                  {activities.map((item, idx) => (
                    <div key={item.id} className="flex flex-col gap-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge variant="secondary">
                            {channelLabel(item.channel)}
                          </Badge>
                          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                            {item.event_type.replace(/_/g, " ")}
                          </span>
                        </div>
                        <span className="text-xs text-muted-foreground">
                          {formatDateTime(item.created_at)}
                        </span>
                      </div>
                      {item.payload_text ? (
                        <p className="text-sm whitespace-pre-wrap">
                          {item.payload_text}
                        </p>
                      ) : null}
                      {idx < activities.length - 1 ? <Separator /> : null}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
