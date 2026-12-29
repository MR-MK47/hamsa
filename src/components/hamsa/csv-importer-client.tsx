"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import Papa from "papaparse";
import {
  AlertCircleIcon,
  CheckCircle2Icon,
  FileSpreadsheetIcon,
  Loader2Icon,
  RotateCcwIcon,
  UploadIcon,
  UsersIcon,
} from "lucide-react";
import { toast } from "sonner";
import {
  importLeadsBatch,
  type ImportLeadRow,
  type ImportReport,
} from "@/actions/leads";
import { CSV_TARGET_FIELDS, type CsvTargetField } from "@/lib/constants";
import {
  DEFAULT_COUNTRY_PREFIX_OPTIONS,
  deriveFirstName,
  extractCountryCode,
  normalizeEmail,
  normalizeLinkedinUrl,
  normalizePhoneE164,
} from "@/lib/phone";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type RawCsvRow = Record<string, string>;

const TARGET_FIELD_ITEMS = CSV_TARGET_FIELDS.map((f) => ({
  label: f.label,
  value: f.key,
}));

const PREFIX_ITEMS = DEFAULT_COUNTRY_PREFIX_OPTIONS.map((opt) => ({
  label: opt.label,
  value: opt.value,
}));

function autoMapHeader(header: string): CsvTargetField {
  const norm = header.trim().toLowerCase().replace(/[_-]+/g, " ");

  if (["full name", "fullname", "name", "contact name", "lead name"].includes(norm)) {
    return "full_name";
  }
  if (["first name", "firstname", "fname", "first"].includes(norm)) {
    return "first_name";
  }
  if (["last name", "lastname", "lname", "last", "surname"].includes(norm)) {
    return "last_name";
  }
  if (
    ["company", "company name", "organization", "org", "account", "business"].includes(
      norm
    )
  ) {
    return "company";
  }
  if (
    ["title", "job title", "role", "position", "designation", "headline"].includes(
      norm
    )
  ) {
    return "role";
  }
  if (
    ["email", "e mail", "email address", "work email", "personal email"].includes(
      norm
    ) ||
    norm.includes("email")
  ) {
    return "email";
  }
  if (
    [
      "phone",
      "phone number",
      "mobile",
      "mobile number",
      "whatsapp",
      "whatsapp number",
      "cell",
      "tel",
      "telephone",
    ].includes(norm) ||
    norm.includes("whatsapp") ||
    norm.includes("phone")
  ) {
    return "phone";
  }
  if (norm.includes("linkedin")) {
    return "linkedin_url";
  }
  if (["country", "country code", "region"].includes(norm)) {
    return "country_code";
  }
  if (["notes", "note", "comment", "comments", "description"].includes(norm)) {
    return "notes";
  }

  return "skip";
}

function buildMappedRow(
  rawRow: RawCsvRow,
  mapping: Record<string, CsvTargetField>
): ImportLeadRow {
  let fullName = "";
  let firstName = "";
  let lastName = "";
  let company = "";
  let role = "";
  let email = "";
  let phone = "";
  let linkedinUrl = "";
  let countryCode = "";
  let notes = "";

  for (const [header, target] of Object.entries(mapping)) {
    if (target === "skip") continue;
    const value = (rawRow[header] ?? "").trim();
    if (!value) continue;

    switch (target) {
      case "full_name":
        if (!fullName) fullName = value;
        break;
      case "first_name":
        if (!firstName) firstName = value;
        break;
      case "last_name":
        if (!lastName) lastName = value;
        break;
      case "company":
        if (!company) company = value;
        break;
      case "role":
        if (!role) role = value;
        break;
      case "email":
        if (!email) email = value;
        break;
      case "phone":
        if (!phone) phone = value;
        break;
      case "linkedin_url":
        if (!linkedinUrl) linkedinUrl = value;
        break;
      case "country_code":
        if (!countryCode) countryCode = value;
        break;
      case "notes":
        notes = notes ? `${notes}\n${value}` : value;
        break;
    }
  }

  const combinedName =
    fullName || [firstName, lastName].filter(Boolean).join(" ").trim();

  return {
    full_name: combinedName,
    first_name: firstName || null,
    company: company || null,
    role: role || null,
    email: email || null,
    phone_e164: phone || null,
    linkedin_url: linkedinUrl || null,
    country_code: countryCode || null,
    notes: notes || null,
  };
}

export function CsvImporterClient() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<RawCsvRow[]>([]);
  const [mapping, setMapping] = useState<Record<string, CsvTargetField>>({});
  const [defaultPrefix, setDefaultPrefix] = useState<string>("none");
  const [report, setReport] = useState<ImportReport | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function resetAll() {
    setFileName(null);
    setHeaders([]);
    setRawRows([]);
    setMapping({});
    setReport(null);
    setParseError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function handleFile(file: File | null | undefined) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv") && file.type !== "text/csv") {
      setParseError("Please upload a valid .csv file.");
      return;
    }

    setParseError(null);
    setReport(null);

    Papa.parse<RawCsvRow>(file, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h) => h.trim(),
      complete: (results) => {
        if (results.errors.length > 0 && results.data.length === 0) {
          setParseError(results.errors[0]?.message ?? "Failed to parse CSV.");
          return;
        }

        const detectedHeaders = (results.meta.fields ?? []).filter(Boolean);
        if (detectedHeaders.length === 0 || results.data.length === 0) {
          setParseError("CSV file has no headers or rows to import.");
          return;
        }

        const usedTargets = new Set<CsvTargetField>();
        const initialMapping: Record<string, CsvTargetField> = {};

        for (const h of detectedHeaders) {
          const guessed = autoMapHeader(h);
          if (guessed !== "skip" && guessed !== "notes" && usedTargets.has(guessed)) {
            initialMapping[h] = "skip";
          } else {
            initialMapping[h] = guessed;
            if (guessed !== "skip" && guessed !== "notes") {
              usedTargets.add(guessed);
            }
          }
        }

        setFileName(file.name);
        setHeaders(detectedHeaders);
        setRawRows(results.data);
        setMapping(initialMapping);
      },
      error: (err) => {
        setParseError(err.message || "Failed to read CSV file.");
      },
    });
  }

  const mappedValues = Object.values(mapping);
  const hasNameMapping =
    mappedValues.includes("full_name") || mappedValues.includes("first_name");

  const previewRows = useMemo(() => {
    const prefixArg = defaultPrefix === "none" ? null : defaultPrefix;
    return rawRows.slice(0, 5).map((raw, idx) => {
      const mapped = buildMappedRow(raw, mapping);
      const phoneE164 = normalizePhoneE164(mapped.phone_e164, prefixArg);
      const email = normalizeEmail(mapped.email);
      const linkedinUrl = normalizeLinkedinUrl(mapped.linkedin_url);
      const countryCode = extractCountryCode(phoneE164, mapped.country_code);
      const firstName = deriveFirstName(mapped.full_name, mapped.first_name);

      return {
        index: idx + 1,
        full_name: mapped.full_name,
        first_name: firstName,
        company: mapped.company,
        role: mapped.role,
        email,
        rawPhone: mapped.phone_e164,
        phone_e164: phoneE164,
        linkedin_url: linkedinUrl,
        country_code: countryCode,
      };
    });
  }, [rawRows, mapping, defaultPrefix]);

  function handleImport() {
    if (!hasNameMapping) {
      toast.error("Map at least Full Name or First Name before importing.");
      return;
    }

    const mappedRows = rawRows.map((row) => buildMappedRow(row, mapping));
    const prefixArg = defaultPrefix === "none" ? null : defaultPrefix;

    startTransition(async () => {
      const result = await importLeadsBatch(mappedRows, prefixArg);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      setReport(result.data);
      toast.success(
        `Import complete: ${result.data.inserted} inserted, ${result.data.skippedDuplicates} duplicates skipped.`
      );
    });
  }

  return (
    <div className="flex flex-col gap-6">
      {parseError ? (
        <Alert variant="destructive">
          <AlertCircleIcon />
          <AlertTitle>Could not read CSV</AlertTitle>
          <AlertDescription>{parseError}</AlertDescription>
        </Alert>
      ) : null}

      {/* Step 1: Upload CSV */}
      {rawRows.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Upload CSV File</CardTitle>
            <CardDescription>
              Drag and drop a scraped lead CSV or pick one from your device.
              Parsed 100% locally in your browser before deduplicated import.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                handleFile(e.dataTransfer.files?.[0]);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={cn(
                "flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-12 text-center transition-colors",
                isDragging
                  ? "border-primary bg-muted/60"
                  : "border-muted-foreground/25 hover:border-primary/50 hover:bg-muted/30"
              )}
            >
              <div className="flex size-12 items-center justify-center rounded-full bg-muted">
                <UploadIcon className="size-6 text-muted-foreground" />
              </div>
              <div className="flex flex-col gap-1">
                <p className="text-sm font-medium">
                  Drop your .csv file here, or click to browse
                </p>
                <p className="text-xs text-muted-foreground">
                  Supports Apollo, LinkedIn, Clay, Google Maps, and custom CSV
                  headers.
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                className="sr-only"
                onChange={(e) => handleFile(e.target.files?.[0])}
              />
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Import Report */}
      {report ? (
        <Alert>
          <CheckCircle2Icon />
          <AlertTitle>Import complete</AlertTitle>
          <AlertDescription className="flex flex-col gap-3">
            <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-3">
              <div className="rounded-lg border bg-card p-3">
                <p className="text-xs text-muted-foreground">Inserted</p>
                <p className="text-2xl font-semibold text-foreground">
                  {report.inserted}
                </p>
              </div>
              <div className="rounded-lg border bg-card p-3">
                <p className="text-xs text-muted-foreground">
                  Skipped (Duplicates)
                </p>
                <p className="text-2xl font-semibold text-foreground">
                  {report.skippedDuplicates}
                </p>
              </div>
              <div className="rounded-lg border bg-card p-3">
                <p className="text-xs text-muted-foreground">
                  Skipped (Invalid / No Name)
                </p>
                <p className="text-2xl font-semibold text-foreground">
                  {report.skippedInvalid}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                render={<Link href="/leads" />}
                nativeButton={false}
                size="sm"
              >
                <UsersIcon data-icon="inline-start" />
                View Leads
              </Button>
              <Button variant="outline" size="sm" onClick={resetAll}>
                <RotateCcwIcon data-icon="inline-start" />
                Import Another CSV
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      ) : null}

      {/* Step 2: Column Mapping & Default Prefix */}
      {rawRows.length > 0 && !report ? (
        <>
          <Card>
            <CardHeader>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-col gap-1">
                  <CardTitle className="flex items-center gap-2">
                    <FileSpreadsheetIcon className="size-4 text-muted-foreground" />
                    {fileName}
                  </CardTitle>
                  <CardDescription>
                    Detected {rawRows.length} row
                    {rawRows.length === 1 ? "" : "s"} and {headers.length}{" "}
                    column{headers.length === 1 ? "" : "s"}. Map columns to
                    Hamsa fields below.
                  </CardDescription>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={resetAll}
                  disabled={isPending}
                >
                  <RotateCcwIcon data-icon="inline-start" />
                  Choose Different File
                </Button>
              </div>
            </CardHeader>

            <CardContent className="flex flex-col gap-6">
              <div className="max-w-xs">
                <Field>
                  <FieldLabel>
                    Default Country Code (for numbers missing +)
                  </FieldLabel>
                  <Select
                    items={PREFIX_ITEMS}
                    value={defaultPrefix}
                    onValueChange={(val) => setDefaultPrefix(val ?? "none")}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                      <SelectGroup>
                        {PREFIX_ITEMS.map((item) => (
                          <SelectItem key={item.value} value={item.value}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {headers.map((header) => (
                  <div
                    key={header}
                    className="flex flex-col gap-1.5 rounded-lg border p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium">
                        {header}
                      </span>
                      <Badge variant="outline" className="shrink-0">
                        CSV
                      </Badge>
                    </div>
                    <p className="truncate text-xs text-muted-foreground">
                      e.g. {rawRows[0]?.[header] || "—"}
                    </p>
                    <Select
                      items={TARGET_FIELD_ITEMS}
                      value={mapping[header] ?? "skip"}
                      onValueChange={(val) =>
                        setMapping((prev) => ({
                          ...prev,
                          [header]: (val as CsvTargetField) ?? "skip",
                        }))
                      }
                    >
                      <SelectTrigger size="sm" className="mt-1 w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent alignItemWithTrigger={false}>
                        <SelectGroup>
                          {TARGET_FIELD_ITEMS.map((item) => (
                            <SelectItem key={item.value} value={item.value}>
                              {item.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Step 3: Live Normalized Preview */}
          <Card>
            <CardHeader>
              <CardTitle>Preview (First {previewRows.length} Normalized Rows)</CardTitle>
              <CardDescription>
                Duplicates are automatically skipped within this CSV and against
                existing leads by lowercase email, E.164 phone, or normalized
                LinkedIn URL.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Full Name</TableHead>
                      <TableHead>Company / Role</TableHead>
                      <TableHead>Phone (E.164)</TableHead>
                      <TableHead>Country</TableHead>
                      <TableHead>Email</TableHead>
                      <TableHead>LinkedIn</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {previewRows.map((row) => (
                      <TableRow key={row.index}>
                        <TableCell className="font-medium">
                          {row.full_name || (
                            <Badge variant="destructive">Missing name</Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {[row.role, row.company].filter(Boolean).join(" · ") ||
                            "—"}
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {row.phone_e164 ? (
                            row.phone_e164
                          ) : row.rawPhone ? (
                            <span className="text-destructive">
                              Unparsed: {row.rawPhone}
                            </span>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell>
                          {row.country_code ? (
                            <Badge variant="outline">{row.country_code}</Badge>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell className="text-xs">
                          {row.email || "—"}
                        </TableCell>
                        <TableCell className="max-w-[200px] truncate text-xs">
                          {row.linkedin_url || "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
            <CardFooter className="flex flex-col items-stretch justify-between gap-3 sm:flex-row sm:items-center">
              <p className="text-xs text-muted-foreground">
                {hasNameMapping
                  ? `Ready to process ${rawRows.length} row${rawRows.length === 1 ? "" : "s"}.`
                  : "Map Full Name or First Name to enable import."}
              </p>
              <Button
                onClick={handleImport}
                disabled={isPending || !hasNameMapping}
              >
                {isPending ? (
                  <Loader2Icon
                    data-icon="inline-start"
                    className="animate-spin"
                  />
                ) : (
                  <UploadIcon data-icon="inline-start" />
                )}
                Import {rawRows.length} Row{rawRows.length === 1 ? "" : "s"}
              </Button>
            </CardFooter>
          </Card>
        </>
      ) : null}
    </div>
  );
}
