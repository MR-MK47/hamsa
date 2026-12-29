"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CopyIcon,
  ExternalLinkIcon,
  MoreHorizontalIcon,
  SearchIcon,
  SendIcon,
  Trash2Icon,
  UploadIcon,
  UsersIcon,
  XIcon,
} from "lucide-react";
import { toast } from "sonner";
import { deleteLead } from "@/actions/leads";
import { CHANNEL_ITEMS, LEAD_STATUS_ITEMS } from "@/lib/constants";
import type { Tables } from "@/types/database";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { LeadStatusSelect } from "@/components/hamsa/lead-status-select";
import { BulkQueueDialog } from "@/components/hamsa/bulk-queue-dialog";

export type LeadChannelActivity = {
  whatsapp: boolean;
  linkedin: boolean;
  email: boolean;
};

export type LeadRow = Tables<"leads"> & {
  touched: LeadChannelActivity;
};

type LeadsTableClientProps = {
  leads: LeadRow[];
  totalCount: number;
  page: number;
  pageSize: number;
  countries: string[];
  filters: {
    q: string;
    status: string;
    country: string;
    channel: string;
  };
  senderAccounts: Tables<"sender_accounts">[];
  templates: Tables<"message_templates">[];
};

function ChannelPill({
  label,
  available,
  touched,
}: {
  label: string;
  available: boolean;
  touched: boolean;
}) {
  if (!available && !touched) {
    return (
      <Badge variant="outline" className="text-muted-foreground/50">
        {label}
      </Badge>
    );
  }

  if (touched) {
    return (
      <Badge
        variant="default"
        title={`${label}: contact available & touched`}
      >
        {label} ✓
      </Badge>
    );
  }

  return (
    <Badge variant="secondary" title={`${label}: contact available`}>
      {label}
    </Badge>
  );
}

export function LeadsTableClient({
  leads,
  totalCount,
  page,
  pageSize,
  countries,
  filters,
  senderAccounts,
  templates,
}: LeadsTableClientProps) {
  const router = useRouter();
  const [isNavigating, startTransition] = useTransition();
  const [searchText, setSearchText] = useState(filters.q);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [queueOpen, setQueueOpen] = useState(false);

  const selectedLeads = leads.filter((l) => selectedIds.includes(l.id));

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const startIndex = totalCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const endIndex = Math.min(totalCount, page * pageSize);

  const statusItems = [
    { label: "All statuses", value: "all" },
    ...LEAD_STATUS_ITEMS.map((item) => ({
      label: item.label,
      value: item.value,
    })),
  ];

  const countryItems = [
    { label: "All countries", value: "all" },
    ...countries.map((code) => ({ label: code, value: code })),
  ];

  const channelItems = CHANNEL_ITEMS.map((item) => ({
    label: item.label,
    value: item.value,
  }));

  function pushParams(next: Partial<typeof filters> & { page?: number }) {
    const merged = {
      q: next.q ?? filters.q,
      status: next.status ?? filters.status,
      country: next.country ?? filters.country,
      channel: next.channel ?? filters.channel,
      page: next.page ?? 1,
    };

    const params = new URLSearchParams();
    if (merged.q.trim()) params.set("q", merged.q.trim());
    if (merged.status && merged.status !== "all") {
      params.set("status", merged.status);
    }
    if (merged.country && merged.country !== "all") {
      params.set("country", merged.country);
    }
    if (merged.channel && merged.channel !== "all") {
      params.set("channel", merged.channel);
    }
    if (merged.page > 1) params.set("page", String(merged.page));

    const qs = params.toString();
    startTransition(() => {
      router.push(qs ? `/leads?${qs}` : "/leads");
    });
  }

  function handleSearchSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    pushParams({ q: searchText, page: 1 });
  }

  function clearFilters() {
    setSearchText("");
    startTransition(() => {
      router.push("/leads");
    });
  }

  const hasActiveFilters =
    Boolean(filters.q) ||
    filters.status !== "all" ||
    filters.country !== "all" ||
    filters.channel !== "all";

  const visibleIds = leads.map((l) => l.id);
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));

  function toggleSelectAll(checked: boolean) {
    if (checked) {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    } else {
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    }
  }

  function toggleRow(id: string, checked: boolean) {
    if (checked) {
      setSelectedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    } else {
      setSelectedIds((prev) => prev.filter((item) => item !== id));
    }
  }

  async function copyText(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`Copied ${label}.`);
    } catch {
      toast.error(`Failed to copy ${label}.`);
    }
  }

  function handleDelete(lead: LeadRow) {
    const confirmed = window.confirm(
      `Delete ${lead.full_name}? This will also remove their queued tasks and activity logs.`
    );
    if (!confirmed) return;

    startTransition(async () => {
      const result = await deleteLead(lead.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setSelectedIds((prev) => prev.filter((id) => id !== lead.id));
      toast.success(`Deleted ${lead.full_name}.`);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <form
          onSubmit={handleSearchSubmit}
          className="flex flex-1 items-center gap-2"
        >
          <div className="relative flex-1">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search name, company, email, or phone..."
              className="pl-8"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />
          </div>
          <Button type="submit" variant="secondary" disabled={isNavigating}>
            Search
          </Button>
        </form>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            items={statusItems}
            value={filters.status}
            onValueChange={(val) =>
              pushParams({ status: val ?? "all", page: 1 })
            }
          >
            <SelectTrigger className="w-[144px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectGroup>
                {statusItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>

          <Select
            items={countryItems}
            value={filters.country}
            onValueChange={(val) =>
              pushParams({ country: val ?? "all", page: 1 })
            }
          >
            <SelectTrigger className="w-[136px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectGroup>
                {countryItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>

          <Select
            items={channelItems}
            value={filters.channel}
            onValueChange={(val) =>
              pushParams({ channel: val ?? "all", page: 1 })
            }
          >
            <SelectTrigger className="w-[164px]">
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

          {hasActiveFilters ? (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              <XIcon data-icon="inline-start" />
              Clear
            </Button>
          ) : null}
        </div>
      </div>

      {selectedIds.length > 0 ? (
        <div className="sticky bottom-16 z-20 flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card px-3 py-2.5 text-sm shadow-sm md:bottom-4">
          <span>
            <strong>{selectedIds.length}</strong> lead
            {selectedIds.length === 1 ? "" : "s"} selected
          </span>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              onClick={() => setQueueOpen(true)}
            >
              <SendIcon data-icon="inline-start" />
              Add to Queue
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setSelectedIds([])}
            >
              Clear
            </Button>
          </div>
        </div>
      ) : null}

      <BulkQueueDialog
        open={queueOpen}
        onOpenChange={setQueueOpen}
        selectedLeads={selectedLeads}
        senderAccounts={senderAccounts}
        templates={templates}
        onQueued={(report) => {
          if (report.queued > 0) {
            setSelectedIds([]);
          }
        }}
      />

      {leads.length === 0 ? (
        <Empty className="border py-12">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <UsersIcon />
            </EmptyMedia>
            <EmptyTitle>
              {hasActiveFilters ? "No matching leads" : "No leads yet"}
            </EmptyTitle>
            <EmptyDescription>
              {hasActiveFilters
                ? "Try adjusting your search or clearing active filters."
                : "Import a CSV file or add your first lead manually to start tracking outreach."}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            {hasActiveFilters ? (
              <Button variant="outline" onClick={clearFilters}>
                Clear Filters
              </Button>
            ) : (
              <Button
                render={<Link href="/import" />}
                nativeButton={false}
                variant="outline"
              >
                <UploadIcon data-icon="inline-start" />
                Import CSV
              </Button>
            )}
          </EmptyContent>
        </Empty>
      ) : (
        <div
          className={cn(
            "rounded-lg border bg-card",
            isNavigating && "opacity-70 transition-opacity"
          )}
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox
                    aria-label="Select all visible leads"
                    checked={allVisibleSelected}
                    onCheckedChange={(checked) =>
                      toggleSelectAll(Boolean(checked))
                    }
                  />
                </TableHead>
                <TableHead>Lead</TableHead>
                <TableHead>Country</TableHead>
                <TableHead>Channels</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-12 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {leads.map((lead) => {
                const isSelected = selectedIds.includes(lead.id);
                const subtitleParts = [lead.role, lead.company].filter(Boolean);

                return (
                  <TableRow
                    key={lead.id}
                    data-state={isSelected ? "selected" : undefined}
                  >
                    <TableCell>
                      <Checkbox
                        aria-label={`Select ${lead.full_name}`}
                        checked={isSelected}
                        onCheckedChange={(checked) =>
                          toggleRow(lead.id, Boolean(checked))
                        }
                      />
                    </TableCell>

                    <TableCell className="max-w-[280px] whitespace-normal">
                      <Link
                        href={`/leads/${lead.id}`}
                        className="font-medium hover:underline"
                      >
                        {lead.full_name}
                      </Link>
                      {subtitleParts.length > 0 ? (
                        <p className="truncate text-xs text-muted-foreground">
                          {subtitleParts.join(" · ")}
                        </p>
                      ) : null}
                    </TableCell>

                    <TableCell>
                      {lead.country_code ? (
                        <Badge variant="outline">{lead.country_code}</Badge>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>

                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <ChannelPill
                          label="WA"
                          available={Boolean(lead.phone_e164)}
                          touched={lead.touched.whatsapp}
                        />
                        <ChannelPill
                          label="LI"
                          available={Boolean(lead.linkedin_url)}
                          touched={lead.touched.linkedin}
                        />
                        <ChannelPill
                          label="Email"
                          available={Boolean(lead.email)}
                          touched={lead.touched.email}
                        />
                      </div>
                    </TableCell>

                    <TableCell>
                      <LeadStatusSelect
                        leadId={lead.id}
                        status={lead.global_status}
                      />
                    </TableCell>

                    <TableCell className="text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <Button variant="ghost" size="icon-sm">
                              <MoreHorizontalIcon />
                              <span className="sr-only">Lead actions</span>
                            </Button>
                          }
                        />
                        <DropdownMenuContent align="end" className="w-44">
                          <DropdownMenuGroup>
                            <DropdownMenuItem
                              render={<Link href={`/leads/${lead.id}`} />}
                            >
                              <ExternalLinkIcon />
                              View Details
                            </DropdownMenuItem>
                            {lead.phone_e164 ? (
                              <DropdownMenuItem
                                onClick={() =>
                                  copyText(lead.phone_e164!, "phone number")
                                }
                              >
                                <CopyIcon />
                                Copy Phone
                              </DropdownMenuItem>
                            ) : null}
                            {lead.email ? (
                              <DropdownMenuItem
                                onClick={() => copyText(lead.email!, "email")}
                              >
                                <CopyIcon />
                                Copy Email
                              </DropdownMenuItem>
                            ) : null}
                            {lead.linkedin_url ? (
                              <DropdownMenuItem
                                onClick={() =>
                                  copyText(lead.linkedin_url!, "LinkedIn URL")
                                }
                              >
                                <CopyIcon />
                                Copy LinkedIn
                              </DropdownMenuItem>
                            ) : null}
                          </DropdownMenuGroup>
                          <DropdownMenuSeparator />
                          <DropdownMenuGroup>
                            <DropdownMenuItem
                              variant="destructive"
                              onClick={() => handleDelete(lead)}
                            >
                              <Trash2Icon />
                              Delete Lead
                            </DropdownMenuItem>
                          </DropdownMenuGroup>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <div className="flex flex-col items-center justify-between gap-2 text-sm text-muted-foreground sm:flex-row">
        <span>
          {totalCount === 0
            ? "0 leads"
            : `Showing ${startIndex}–${endIndex} of ${totalCount} lead${totalCount === 1 ? "" : "s"}`}
        </span>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1 || isNavigating}
            onClick={() => pushParams({ page: page - 1 })}
          >
            <ChevronLeftIcon data-icon="inline-start" />
            Previous
          </Button>
          <span className="px-1 text-xs">
            Page {page} of {totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= totalPages || isNavigating}
            onClick={() => pushParams({ page: page + 1 })}
          >
            Next
            <ChevronRightIcon data-icon="inline-end" />
          </Button>
        </div>
      </div>
    </div>
  );
}
