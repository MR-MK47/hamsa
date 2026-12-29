import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PageHeader } from "@/components/hamsa/page-header";

export default function SettingsPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Settings"
        description="Configure sender account daily limits, sending windows, and notification preferences."
      />
      <Card>
        <CardHeader>
          <Badge variant="secondary">Coming in Phase 3</Badge>
          <CardTitle>Workspace settings</CardTitle>
          <CardDescription>
            Sender account rules, timezone windows, and Telegram/webhook controls will live here.
          </CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
