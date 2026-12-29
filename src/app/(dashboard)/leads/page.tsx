import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PageHeader } from "@/components/hamsa/page-header";

export default function LeadsPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Leads"
        description="Search, inspect, and update lead statuses across WhatsApp, LinkedIn, and Cold Email."
      />
      <Card>
        <CardHeader>
          <Badge variant="secondary">Coming in Phase 2</Badge>
          <CardTitle>Leads directory</CardTitle>
          <CardDescription>
            Lead listing, status filtering, detail views, and activity timelines will live here.
          </CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
