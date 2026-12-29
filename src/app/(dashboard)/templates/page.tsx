import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/hamsa/page-header";
import { TemplatesClient } from "@/components/hamsa/templates-client";

export default async function TemplatesPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: templates, error } = await supabase
    .from("message_templates")
    .select("*")
    .eq("owner_id", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Templates"
        description="Reusable WhatsApp and LinkedIn messages with variables and spintax."
      />
      <TemplatesClient templates={templates ?? []} />
    </div>
  );
}
