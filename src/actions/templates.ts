"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/actions/leads";
import type { Tables } from "@/types/database";

export type TemplateInput = {
  name: string;
  channel: "whatsapp" | "linkedin";
  body: string;
};

const VALID_CHANNELS = new Set(["whatsapp", "linkedin"]);

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { supabase: null, user: null, error: "Unauthorized. Please sign in." };
  }

  return { supabase, user, error: null };
}

export async function createTemplate(
  input: TemplateInput
): Promise<ActionResult<Tables<"message_templates">>> {
  const { supabase, user, error: authError } = await requireUser();
  if (!supabase || !user) {
    return { ok: false, error: authError ?? "Unauthorized." };
  }

  const name = input.name.trim();
  const body = input.body.trim();

  if (!name) {
    return { ok: false, error: "Template name is required." };
  }
  if (!VALID_CHANNELS.has(input.channel)) {
    return { ok: false, error: "Invalid channel." };
  }
  if (!body) {
    return { ok: false, error: "Template message body is required." };
  }

  const { data, error } = await supabase
    .from("message_templates")
    .insert({
      owner_id: user.id,
      name,
      channel: input.channel,
      body,
    })
    .select("*")
    .single();

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/templates");
  revalidatePath("/leads");
  return { ok: true, data };
}

export async function updateTemplate(
  templateId: string,
  input: TemplateInput
): Promise<ActionResult<Tables<"message_templates">>> {
  const { supabase, user, error: authError } = await requireUser();
  if (!supabase || !user) {
    return { ok: false, error: authError ?? "Unauthorized." };
  }

  const name = input.name.trim();
  const body = input.body.trim();

  if (!name) {
    return { ok: false, error: "Template name is required." };
  }
  if (!VALID_CHANNELS.has(input.channel)) {
    return { ok: false, error: "Invalid channel." };
  }
  if (!body) {
    return { ok: false, error: "Template message body is required." };
  }

  const { data, error } = await supabase
    .from("message_templates")
    .update({
      name,
      channel: input.channel,
      body,
    })
    .eq("id", templateId)
    .eq("owner_id", user.id)
    .select("*")
    .single();

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/templates");
  revalidatePath("/leads");
  return { ok: true, data };
}

export async function deleteTemplate(
  templateId: string
): Promise<ActionResult> {
  const { supabase, user, error: authError } = await requireUser();
  if (!supabase || !user) {
    return { ok: false, error: authError ?? "Unauthorized." };
  }

  const { error } = await supabase
    .from("message_templates")
    .delete()
    .eq("id", templateId)
    .eq("owner_id", user.id);

  if (error) {
    return { ok: false, error: error.message };
  }

  revalidatePath("/templates");
  revalidatePath("/leads");
  return { ok: true, data: undefined };
}
