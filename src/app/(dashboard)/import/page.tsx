import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { CsvImporterClient } from "@/components/hamsa/csv-importer-client";
import { PageHeader } from "@/components/hamsa/page-header";

export default async function ImportPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Import CSV"
        description="Map columns, normalize phone numbers to E.164, and deduplicate leads automatically."
      />
      <CsvImporterClient />
    </div>
  );
}
