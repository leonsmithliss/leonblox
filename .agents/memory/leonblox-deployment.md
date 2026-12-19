---
name: LeonBlox Render Deployment
description: Gotchas and decisions for the LeonBlox site deployed on Render with Supabase and YouTube API
---

## Render deployment

- Build command: `npm install -g pnpm@10.26.1 --prefix $HOME && export PATH=$HOME/bin:$PATH && pnpm install --no-frozen-lockfile && BASE_PATH=/ pnpm --filter @workspace/leonblox run build && pnpm --filter @workspace/api-server run build`
- Start command: `node artifacts/api-server/dist/index.mjs`
- Live at: `https://leonblox.onrender.com`

## Supabase database

- Connection must use the **connection pooler URL** (port 6543), not the direct connection URL — Render resolves the direct hostname to IPv6 which is unreachable.
- Pooler URL format: `postgresql://postgres.[project-ref]:[password]@aws-1-us-east-1.pooler.supabase.com:6543/postgres`
- SSL must be enabled: `ssl: { rejectUnauthorized: false }` in the pg Pool config.
- `family: 4` is set in the pool config to force IPv4.
- `drizzle-kit push` requires a TTY and cannot run in Render's CI build. Run migrations manually from Replit using pg directly, or via Supabase SQL editor.
- The `signups` table was created manually by running SQL directly against Supabase.

**Why:** Render's network resolves some Supabase hostnames to IPv6 addresses it cannot route to. The pooler URL uses an IPv4-only proxy.

## YouTube API

- Channel ID hardcoded as `UCbFQZPkuFWjp_Zf_Czh0tLQ` (forHandle lookup returns 400 on Render).
- Uploads playlist: `UUbFQZPkuFWjp_Zf_Czh0tLQ`.
- `YOUTUBE_API_KEY` env var must be set to just the API key value — no extra text appended.

## Stripe webhook

- Webhook endpoint: `https://leonblox.onrender.com/api/stripe/webhook`
- `STRIPE_WEBHOOK_SECRET` must be the signing secret from the Render-specific webhook endpoint in Stripe dashboard.
