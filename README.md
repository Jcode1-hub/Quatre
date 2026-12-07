# Quatre

Quatre is a personal AI workspace that coordinates several model providers around a person’s task. Ask in ordinary language, choose **Just answer**, **Compare answers**, **Ask several perspectives**, or **Let Quatre decide**. Compare runs independent answers and synthesizes the returned responses. Panel has an initial perspective round, a peer-reply round, and an attributed synthesis. Auto selects Solo, Compare, or Panel from comparison, collaboration, and complexity cues.

## Run locally

Requirements: Node.js 20.12+ and pnpm 11.

```bash
pnpm install
pnpm dev
```

Open http://localhost:3000. The workspace does not generate simulated AI responses. Live requests require configured credentials, authentication, and provider safety eligibility. Guest conversations remain local to this browser.

## Configure providers and accounts

Copy `.env.example` to `.env.local`. Configure only the services you want to use. Never expose AI provider credentials using `NEXT_PUBLIC_` variables or commit `.env.local`.

| Variable | Used for |
| --- | --- |
| `OPENAI_API_KEY` | OpenAI Responses API (server only) |
| `OPENAI_MODEL_ID` | Optional OpenAI model override; defaults to `gpt-6.2-astra` |
| `ANTHROPIC_API_KEY` | Anthropic Messages API (server only) |
| `ANTHROPIC_MODEL_ID` | Optional Anthropic model override; defaults to `claude-sonnet-5-5` |
| `XAI_API_KEY` | xAI Responses API (server only) |
| `XAI_MODEL_ID` | Optional xAI model override; defaults to `grok-4.7` |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase Auth and client connection |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase browser-safe key; database access is restricted by RLS |
| `DATABASE_URL` | Optional Drizzle migration tooling |
| `QUATRE_GATEWAY_URL`, `QUATRE_GATEWAY_API_KEY` | Reserved for a future managed provider gateway; not yet used |

Provider keys are read only in server modules. Model IDs can be changed without editing the registry. The current intended starting models are GPT-6.2 Astra, Claude Sonnet 5.5, Grok 4.7, and Gemini 4 Hydrogen; only eligible providers with credentials and an authorized account can become selectable. Grok and Gemini remain represented in the four-provider registry, but they are not exposed as working providers for this under-18 consumer workspace. OpenAI prompt and response moderation is implemented server-side and fails closed. Live inference remains fail-closed until age-appropriate safeguards, account eligibility, and an AI-specific reporting and escalation path are verified. Recent conversation turns are sent only when the user enables context sharing. Guest conversation storage stays separate from each signed-in account. Configure Google OAuth, email OTP/magic-link redirect URLs, and the site URL in Supabase Auth before enabling sign-in.

The repository contains migrations `0001` through `0006`. The existing Supabase project has tables but no recorded migration history, so do not run `pnpm db:migrate` against it until the live schema and migration state have been reconciled. No database migration was applied during this audit.

The migrations create a profile and a personal workspace when Supabase Auth creates a user. Guest history is retained in browser storage and is not automatically copied into an account. Signed-in conversation history is stored under that account's local key and synchronized to its RLS-protected cloud workspace. Sign-out keeps each account's local copy separate. A database function limits live prompts to 5 per minute and 20 per hour per account.

## Architecture

- `src/app/page.tsx`: responsive conversation experience, local guest history, settings, appearance, account UI, command palette, streamed progress, and cloud sync.
- `src/app/api/chat/route.ts`: size-limited, validated SSE endpoint for authenticated provider requests. It isolates provider failures and has no simulated response path.
- `src/app/api/models/route.ts`: exposes only currently available models, never credential values or blocked-provider diagnostics.
- `src/lib/models.ts`: central provider/model registry, readable mode labels, and deterministic Auto routing without mock response generation.
- `src/lib/providers/`: server-only provider adapters, request/error handling, moderation, and SSE parsing.
- `src/app/api/providers/openai/health/route.ts`: authenticated OpenAI model-list check; it does not test generation.
- `src/lib/supabase/`: browser/server auth clients and RLS-scoped conversation synchronization.
- `src/features/onboarding/`, `src/features/profile/`, and `src/features/community/`: optional first-use preferences, editable profile, private avatar storage, opted-in profile discovery, connection requests, message requests, blocking, reporting, and privacy controls.
- `src/features/notifications/`: authenticated notification center with private server-created events, category preferences, unread state, polling, and in-app destinations.
- `src/db/schema.ts`, `drizzle/`: Drizzle schema and Supabase migrations for profiles, workspaces, conversations, messages, grants, and RLS policies.
- `src/lib/env.ts`: server-only environment validation. Placeholder values in `.env.example` do not enable providers.

For Compare and Panel, individual provider streams remain separate. Quatre then asks a configured model to call out agreement, meaningful disagreement, complementary ideas, and uncertainty. No synthesis is created from placeholder responses.

## Checks

```bash
pnpm lint
pnpm test
pnpm build
```

## Current limits

Google OAuth and email magic link flows require Supabase dashboard configuration. Provider model IDs are centralized and should be reviewed against provider catalogs during routine maintenance. There is no billing, usage analytics, AI conversation attachments, vector search, background work, realtime collaboration, or native mobile app. The provider adapters currently submit the active prompt plus a bounded recent text transcript; they do not yet have tool use, attachments, or server-side conversation retrieval. Authentication, rate limiting, cloud sync, and cloud profiles require valid Supabase credentials and applied migrations to exercise end-to-end.

## Profile and Community

Apply the Drizzle migrations before using cloud profiles, Community, or notifications. `0004_profiles_community.sql` adds optional profile preferences and a private `quatre-avatars` storage bucket with a 4 MB image limit. `0005_notifications.sql` creates private notifications, server-side event triggers, and preference fields. `0006_notification_visibility.sql` hides events from blocked or muted actors and debounces rapid message notices. Profiles are private by default; users must opt in to discovery. Search runs through an authenticated, bounded RPC rather than open profile-table access. Connection requests, message requests, private reports, and blocks are protected with RLS and block-aware database guards. Community shows only opted-in members; it does not create sample people or imply that a member network already exists.

Guest profile preferences stay in browser storage. Cloud profile edits and uploaded photos require Supabase sign-in and the applied migration. Profile photos are stored in Supabase Storage and served with expiring signed URLs. Notification creation runs through database triggers; the client cannot insert notifications for itself or others. The center refreshes on focus and polls every 45 seconds; it does not use Realtime. Community messaging is a request-based foundation, not an open direct-message inbox or moderation service. The existing `consume_quatre_request_limit` function is a request throttle (5 per minute and 20 per hour), not a credit ledger or plan-specific allowance. Account plan cards are informational only; billing, credits, cost classes, and usage metering are not implemented.
