import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { PageHeader } from "@/components/hamsa/page-header";

export default function ImportPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Import"
        description="Upload CSV lead lists, normalize phone numbers, and deduplicate automatically."
      />
      <Card>
        <CardHeader>
          <Badge variant="secondary">Coming in Phase 2</Badge>
          <CardTitle>CSV importer</CardTitle>
          <CardDescription>
            Column mapping, E.164 phone parsing, and safe batch lead imports will live here.
          </CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
