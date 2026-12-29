import { ClockIcon, GlobeIcon, SmartphoneIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { Tables } from "@/types/database";

type SenderAccountCardProps = {
  account: Tables<"sender_accounts">;
  queuedToday?: number;
  sentToday?: number;
};

function formatHour(hour: number): string {
  return `${String(hour).padStart(2, "0")}:00`;
}

export function SenderAccountCard({
  account,
  queuedToday = 0,
  sentToday = 0,
}: SenderAccountCardProps) {
  const usedToday = queuedToday + sentToday;
  const channelLabel =
    account.channel === "whatsapp"
      ? "WhatsApp"
      : account.channel === "linkedin"
        ? "LinkedIn"
        : "Email";

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span
              className="size-3 shrink-0 rounded-full"
              style={{ backgroundColor: account.color_hex }}
              aria-hidden="true"
            />
            <CardTitle>{account.label}</CardTitle>
          </div>
          <Badge variant={account.is_active ? "secondary" : "outline"}>
            {account.is_active ? "Active" : "Paused"}
          </Badge>
        </div>
        <CardDescription className="flex flex-wrap items-center gap-2 pt-1">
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
      </CardHeader>

      <CardContent className="flex flex-col gap-2 text-xs text-muted-foreground">
        <div className="flex items-center gap-2">
          <GlobeIcon className="size-3.5 shrink-0" />
          <span className="truncate">{account.timezone}</span>
        </div>
        <div className="flex items-center gap-2">
          <ClockIcon className="size-3.5 shrink-0" />
          <span>
            Window: {formatHour(account.window_start_hour)} –{" "}
            {formatHour(account.window_end_hour)}
          </span>
        </div>
        {account.android_package ? (
          <div className="flex items-center gap-2">
            <SmartphoneIcon className="size-3.5 shrink-0" />
            <span className="truncate font-mono">
              {account.android_package}
            </span>
          </div>
        ) : null}
      </CardContent>

      <CardFooter className="justify-between text-xs">
        <span className="text-muted-foreground">
          Today ({queuedToday} queued · {sentToday} sent)
        </span>
        <span className="font-semibold tabular-nums text-foreground">
          {usedToday} / {account.daily_limit}
        </span>
      </CardFooter>
    </Card>
  );
}
