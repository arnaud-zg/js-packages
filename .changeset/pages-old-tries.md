---
"@shiplane/cloudflare-pages": patch
---

Removing a try no longer reports it gone while it is still online. wrangler lists only the newest
uploads: when none is of that branch, shiplane now says to remove it in the Cloudflare dashboard.
