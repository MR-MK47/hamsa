"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Papa from "papaparse";
import {
  DatabaseBackupIcon,
  DownloadIcon,
  FileSpreadsheetIcon,
  Loader2Icon,
  SaveIcon,
} from "lucide-react";
import { toast } from "sonner";
import {
  exportFullBackup,
  exportLeadsForCsv,
  updateSenderAccount,
} from "@/actions/settings";
import { ANDROID_PACKAGE_OPTIONS, COMMON_TIMEZONES } from "@/lib/constants";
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
import { Switch } from "@/components/ui/switch";

type SenderAccountRow = Tables<"sender_accounts">;

const ANDROID_ITEMS = ANDROID_PACKAGE_OPTIONS.map((opt) => ({
  label: opt.label,
  value: opt.value,
}));

function formatTimestamp(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
}

function triggerDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function SenderAccountEditorCard({ account }: { account: SenderAccountRow }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [dailyLimit, setDailyLimit] = useState(String(account.daily_limit));
  const [timezone, setTimezone] = useState(account.timezone);
  const [startHour, setStartHour] = useState(String(account.window_start_hour));
  const [endHour, setEndHour] = useState(String(account.window_end_hour));
  const [androidPackage, setAndroidPackage] = useState(
    account.android_package ?? "none"
  );
  const [isActive, setIsActive] = useState(account.is_active);

  const timezoneItems = COMMON_TIMEZONES.some(
    (tz) => tz.value === account.timezone
  )
    ? COMMON_TIMEZONES.map((tz) => ({ label: tz.label, value: tz.value }))
    : [
        { label: account.timezone, value: account.timezone },
        ...COMMON_TIMEZONES.map((tz) => ({ label: tz.label, value: tz.value })),
      ];

  const channelLabel =
    account.channel === "whatsapp"
      ? "WhatsApp"
      : account.channel === "linkedin"
        ? "LinkedIn"
        : "Email";

  function handleSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    startTransition(async () => {
      const result = await updateSenderAccount(account.id, {
        daily_limit: Number(dailyLimit),
        timezone,
        window_start_hour: Number(startHour),
        window_end_hour: Number(endHour),
        android_package:
          account.channel === "whatsapp" ? androidPackage : null,
        is_active: isActive,
      });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(`Saved settings for ${account.label}.`);
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2.5">
              <span
                className="size-3 shrink-0 rounded-full"
                style={{ backgroundColor: account.color_hex }}
                aria-hidden="true"
              />
              <CardTitle>{account.label}</CardTitle>
            </div>
            <CardDescription className="flex flex-wrap items-center gap-2">
              <Badge
                variant="outline"
                style={{
                  borderColor: account.color_hex,
                  color: account.color_hex,
                }}
              >
                {channelLabel}
              </Badge>
              {account.country_prefix ? (
                <span className="font-mono text-xs text-muted-foreground">
                  {account.country_prefix}
                </span>
              ) : null}
            </CardDescription>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">
              {isActive ? "Active" : "Paused"}
            </span>
            <Switch
              aria-label={`Toggle ${account.label} active`}
              checked={isActive}
              onCheckedChange={(checked) => setIsActive(Boolean(checked))}
            />
          </div>
        </div>
      </CardHeader>

      <form onSubmit={handleSave}>
        <CardContent>
          <FieldGroup className="gap-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor={`limit-${account.id}`}>
                  Daily Limit
                </FieldLabel>
                <Input
                  id={`limit-${account.id}`}
                  type="number"
                  min={0}
                  max={500}
                  required
                  value={dailyLimit}
                  onChange={(e) => setDailyLimit(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel>Timezone</FieldLabel>
                <Select
                  items={timezoneItems}
                  value={timezone}
                  onValueChange={(val) => setTimezone(val ?? account.timezone)}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    <SelectGroup>
                      {timezoneItems.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field>
                <FieldLabel htmlFor={`start-${account.id}`}>
                  Window Start (0–23h)
                </FieldLabel>
                <Input
                  id={`start-${account.id}`}
                  type="number"
                  min={0}
                  max={23}
                  required
                  value={startHour}
                  onChange={(e) => setStartHour(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={`end-${account.id}`}>
                  Window End (1–24h)
                </FieldLabel>
                <Input
                  id={`end-${account.id}`}
                  type="number"
                  min={1}
                  max={24}
                  required
                  value={endHour}
                  onChange={(e) => setEndHour(e.target.value)}
                />
              </Field>
            </div>

            {account.channel === "whatsapp" ? (
              <Field>
                <FieldLabel>Android App Package</FieldLabel>
                <Select
                  items={ANDROID_ITEMS}
                  value={androidPackage}
                  onValueChange={(val) => setAndroidPackage(val ?? "none")}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    <SelectGroup>
                      {ANDROID_ITEMS.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
            ) : null}
          </FieldGroup>
        </CardContent>

        <CardFooter className="mt-4 justify-end">
          <Button type="submit" size="sm" disabled={isPending}>
            {isPending ? (
              <Loader2Icon
                data-icon="inline-start"
                className="animate-spin"
              />
            ) : (
              <SaveIcon data-icon="inline-start" />
            )}
            Save Account
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}

export function SettingsClient({
  accounts,
}: {
  accounts: SenderAccountRow[];
}) {
  const [isExportingJson, startJsonExport] = useTransition();
  const [isExportingCsv, startCsvExport] = useTransition();

  function handleFullJsonBackup() {
    startJsonExport(async () => {
      const result = await exportFullBackup();
      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      const json = JSON.stringify(result.data, null, 2);
      const filename = `hamsa-backup-${formatTimestamp()}.json`;
      triggerDownload(json, filename, "application/json");
      toast.success(
        `Exported ${result.data.tables.leads.length} leads and all workspace tables.`
      );
    });
  }

  function handleLeadsCsvExport() {
    startCsvExport(async () => {
      const result = await exportLeadsForCsv();
      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      const csv = Papa.unparse(result.data);
      const filename = `hamsa-leads-${formatTimestamp()}.csv`;
      triggerDownload(csv, filename, "text/csv;charset=utf-8;");
      toast.success(`Exported ${result.data.length} leads to CSV.`);
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">
            Sender Accounts
          </h2>
          <p className="text-sm text-muted-foreground">
            Configure daily sending limits, active hours, timezones, and Android
            app targeting for your outreach accounts.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {accounts.map((account) => (
            <SenderAccountEditorCard key={account.id} account={account} />
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <DatabaseBackupIcon className="size-5 text-muted-foreground" />
              <CardTitle>1-Click Backup &amp; Export</CardTitle>
            </div>
            <CardDescription>
              Supabase Free tier does not include automated backups. Download a
              local snapshot anytime—full JSON includes leads, sender accounts,
              message templates, outreach tasks, and activity logs.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-3">
            <Button
              onClick={handleFullJsonBackup}
              disabled={isExportingJson || isExportingCsv}
            >
              {isExportingJson ? (
                <Loader2Icon
                  data-icon="inline-start"
                  className="animate-spin"
                />
              ) : (
                <DownloadIcon data-icon="inline-start" />
              )}
              Download Full JSON Backup
            </Button>

            <Button
              variant="outline"
              onClick={handleLeadsCsvExport}
              disabled={isExportingJson || isExportingCsv}
            >
              {isExportingCsv ? (
                <Loader2Icon
                  data-icon="inline-start"
                  className="animate-spin"
                />
              ) : (
                <FileSpreadsheetIcon data-icon="inline-start" />
              )}
              Download Leads CSV
            </Button>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
