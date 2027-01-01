---
"shiplane": minor
"@shiplane/eas": minor
"@shiplane/github": minor
"@shiplane/npm": patch
---

**Open what you just released.** The address of each site, API and app is now on the GitHub run
page, in the release comments, at the end of the run in your terminal, and behind GitHub's "View
deployment" button. Cloudflare Pages, GitHub Pages and Fly need no setup; for EAS, set `url` in the
unit file.

A version staged on npm is now a success on GitHub once uploaded, described as `Waits for you: …`,
instead of staying in progress. Shiplane still counts it as out only once approved.
