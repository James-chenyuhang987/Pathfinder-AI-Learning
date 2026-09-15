# Pathfinder web application

React/Vite frontend for Pathfinder. Authentication, persistence, realtime chat,
forum operations, and AI requests are backed by Supabase.

## Local development

1. Copy `.env.example` to `.env.local`.
2. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
3. Run `npm install`.
4. Run `npm run dev`.

The anon/publishable key is intentionally public and is protected by database Row
Level Security. Never put `SUPABASE_SERVICE_ROLE_KEY` or an AI provider key in a
`VITE_` variable.

## Supabase backend

The repository-level `supabase/` directory contains the database migration and
the `ai` Edge Function.

```bash
supabase link --project-ref YOUR_PROJECT_REF
supabase db push
supabase secrets set \
  AI_API_KEY=YOUR_KEY \
  AI_BASE_URL=https://api.openai.com/v1 \
  AI_MODEL=gpt-4o-mini \
  ALLOWED_ORIGINS=https://pathfinder-ai-learning.pages.dev
supabase functions deploy ai
```

`AI_BASE_URL` may point to another OpenAI-compatible Chat Completions endpoint.
Set `AI_JSON_SCHEMA_MODE=enabled` only when that provider supports OpenAI's strict
JSON Schema response format. Other providers must support JSON object mode for
structured responses.

In Supabase Auth URL Configuration, set the site URL and allowed redirect URL to:

```text
https://pathfinder-ai-learning.pages.dev/
```

Pathfinder supports email/password accounts and GitHub OAuth. Email registration
requires confirmation before sign-in, and passwords must contain at least eight
characters. Configure a reliable custom SMTP provider in Supabase before enabling
production registration. Magic Link and email password recovery are not exposed
in the current UI.

Create a GitHub OAuth App with the production site as its homepage and the
following authorization callback URL:

```text
https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback
```

Then enable the GitHub provider in Supabase Auth Providers and enter the OAuth
App client ID and client secret there. Never commit the client secret. Keep the
hosted Auth settings aligned with `supabase/config.toml`, including enabled
email confirmation, a configured production SMTP provider, and the eight-character
password minimum. Promote
administrators only through a trusted SQL/service-role operation:

```sql
update public.profiles set role = 'admin' where email = 'admin@example.com';
```

## Cloudflare Pages

Add these public values as GitHub Actions repository variables:

```text
VITE_SUPABASE_URL
VITE_SUPABASE_ANON_KEY
CLOUDFLARE_ACCOUNT_ID
```

Create a Cloudflare API token with **Account / Cloudflare Pages / Edit**
permission and add it as the `CLOUDFLARE_API_TOKEN` GitHub Actions repository
secret. Also create a Supabase Access Token and add it as the
`SUPABASE_ACCESS_TOKEN` repository secret. Pushes to `main` run the frontend
checks and build, deploy the `ai` Edge Function, and then publish to Cloudflare
Pages; a failed Edge Function deploy blocks the frontend release. Hash-based routing
keeps deep links working without server-side route rewrites.
