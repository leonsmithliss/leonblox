---
name: YouTube Analytics authorization
description: Keeping the YouTube Analytics refresh token durable for LeonBlox live-stat reporting.
---

Use an OAuth client whose consent screen is published to **Production**, and use the stable Render callback URL for the authorization flow.

**Why:** Google refresh tokens issued while an external OAuth consent screen remains in Testing can expire after seven days. When that happens the Analytics API returns `invalid_grant`, and public Data API totals undercount Shorts-related totals.

**How to apply:** Register the production callback URL in Google Cloud, set `YOUTUBE_OAUTH_REDIRECT_URI` on Render to that same URL, authorize as the channel owner, and save the resulting refresh token in the Render environment. The homepage polls the stats endpoint while open; its server-side cache controls API frequency.