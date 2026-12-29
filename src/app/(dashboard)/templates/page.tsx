import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PageHeader } from "@/components/hamsa/page-header";

export default function TemplatesPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Templates"
        description="Manage reusable WhatsApp and LinkedIn message templates with merge fields."
      />
      <Card>
        <CardHeader>
          <Badge variant="secondary">Coming in Phase 2</Badge>
          <CardTitle>Message templates</CardTitle>
          <CardDescription>
            Template creation, editing, and preview helpers will live here.
          </CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
