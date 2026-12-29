import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PageHeader } from "@/components/hamsa/page-header";

export default function QueuePage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Queue"
        description="Review scheduled WhatsApp and LinkedIn outreach tasks with Copy-First cards."
      />
      <Card>
        <CardHeader>
          <Badge variant="secondary">Coming in Phase 3</Badge>
          <CardTitle>Outreach queue</CardTitle>
          <CardDescription>
            Queued, notified, sent, and cancelled tasks across your sender accounts will live here.
          </CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
