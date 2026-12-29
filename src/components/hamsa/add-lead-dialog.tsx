"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2Icon, PlusIcon } from "lucide-react";
import { toast } from "sonner";
import { createLead } from "@/actions/leads";
import { DEFAULT_COUNTRY_PREFIX_OPTIONS } from "@/lib/phone";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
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
import { Textarea } from "@/components/ui/textarea";

const prefixItems = DEFAULT_COUNTRY_PREFIX_OPTIONS.map((opt) => ({
  label: opt.label,
  value: opt.value,
}));

export function AddLeadDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const [fullName, setFullName] = useState("");
  const [company, setCompany] = useState("");
  const [role, setRole] = useState("");
  const [phone, setPhone] = useState("");
  const [defaultPrefix, setDefaultPrefix] = useState("none");
  const [email, setEmail] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [countryCode, setCountryCode] = useState("");
  const [notes, setNotes] = useState("");

  function resetForm() {
    setFullName("");
    setCompany("");
    setRole("");
    setPhone("");
    setDefaultPrefix("none");
    setEmail("");
    setLinkedinUrl("");
    setCountryCode("");
    setNotes("");
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    startTransition(async () => {
      const result = await createLead({
        full_name: fullName,
        company,
        role,
        phone,
        default_country_prefix: defaultPrefix === "none" ? null : defaultPrefix,
        email,
        linkedin_url: linkedinUrl,
        country_code: countryCode,
        notes,
      });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success("Lead added.");
      resetForm();
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button />}>
        <PlusIcon data-icon="inline-start" />
        Add Lead
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add Lead</DialogTitle>
          <DialogDescription>
            Manually add a contact to Hamsa. Phone numbers are normalized to
            E.164 automatically.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <FieldGroup className="gap-3">
            <Field>
              <FieldLabel htmlFor="lead-full-name">Full Name *</FieldLabel>
              <Input
                id="lead-full-name"
                required
                placeholder="Jane Doe"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </Field>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="lead-company">Company</FieldLabel>
                <Input
                  id="lead-company"
                  placeholder="Acme Corp"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="lead-role">Role / Title</FieldLabel>
                <Input
                  id="lead-role"
                  placeholder="VP Sales"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                />
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="lead-phone">Phone / WhatsApp</FieldLabel>
                <Input
                  id="lead-phone"
                  placeholder="+968 9123 4567"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel>Default Prefix (if missing +)</FieldLabel>
                <Select
                  items={prefixItems}
                  value={defaultPrefix}
                  onValueChange={(val) => setDefaultPrefix(val ?? "none")}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    <SelectGroup>
                      {prefixItems.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Field className="sm:col-span-2">
                <FieldLabel htmlFor="lead-email">Email</FieldLabel>
                <Input
                  id="lead-email"
                  type="email"
                  placeholder="jane@acme.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="lead-country">Country</FieldLabel>
                <Input
                  id="lead-country"
                  placeholder="US / OM / IN"
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value)}
                />
              </Field>
            </div>

            <Field>
              <FieldLabel htmlFor="lead-linkedin">LinkedIn URL</FieldLabel>
              <Input
                id="lead-linkedin"
                placeholder="https://linkedin.com/in/janedoe"
                value={linkedinUrl}
                onChange={(e) => setLinkedinUrl(e.target.value)}
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="lead-notes">Notes</FieldLabel>
              <Textarea
                id="lead-notes"
                placeholder="Context, referral source, or talking points..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </Field>
          </FieldGroup>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? (
                <Loader2Icon
                  data-icon="inline-start"
                  className="animate-spin"
                />
              ) : null}
              Save Lead
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
