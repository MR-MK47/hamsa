# Hamsa — Project Rules

## Purpose
Personal, single-owner, human-in-the-loop outreach hub for managing leads across 3 WhatsApp numbers (Oman, India, US), LinkedIn, and Cold Email (synced via PlusVibe webhooks).

## Non-Negotiable Architecture Rules
1. **Copy-First, Zero Auto-Sending:** Never integrate unofficial WhatsApp bots (Baileys, whatsapp-web.js) or LinkedIn scrapers. Every mobile task card must lead with prominent **Copy Message** and **Copy Number** buttons so the user can open apps their own way, plus an optional secondary launch link.
2. **Next.js 16 Config & Conventions:**
   - Keep `cacheComponents: false` (or unset) in `next.config.ts` so cookie-authenticated routes and `new Date()`/`Math.random()` never fail prerendering.
   - Always `await` `params`, `searchParams`, `cookies()`, and `headers()`.
   - Use `src/proxy.ts` exporting `async function proxy(request: NextRequest)` (NEVER `middleware.ts`).
3. **Supabase SSR Auth & RLS:**
   - Use ONLY `@supabase/ssr` with `getAll`/`setAll` cookie handlers (support `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? NEXT_PUBLIC_SUPABASE_ANON_KEY`).
   - Refresh and validate sessions in `src/proxy.ts` via `supabase.auth.getClaims()` and preserve refreshed cookies on outgoing responses/redirects. Exclude `/login`, `/api/dispatch`, `/api/webhooks/email`, `/manifest.webmanifest`, and static assets from login redirects.
   - Also verify auth inside Server Components/Actions and enforce strict Supabase RLS (`auth.uid() = owner_id`) on every table.
   - Keep `SUPABASE_SERVICE_ROLE_KEY` strictly in server-only API routes (`/api/dispatch`, `/api/webhooks/email`).
4. **Frontend UI Structure:**
   - Install UI primitives via shadcn/ui MCP into `src/components/ui/` (including `sonner` with `<Toaster />` in `src/app/layout.tsx`).
   - Put feature components in `src/components/hamsa/` and thin Server Actions in `src/actions/`.
   - Include clean `loading.tsx` and `error.tsx` boundaries under `(dashboard)`.
5. **Notifications & Auto-Stop:**
   - Send due alerts via Private Telegram Bot API (`TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID`) with minimal text and an inline URL button to `/task/[id]`.
   - When any lead becomes `replied`, `booked`, or `dnc`, cancel all remaining `queued`/`notified` tasks for that `lead_id`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
