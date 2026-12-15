---
"shiplane": minor
"@shiplane/eas": minor
---

Mobile apps follow the release path. A step before users gets a store build or an over-the-air
update, picked from what EAS says testers run. The app itself says `3.1.0`, while the tag and the
record say `3.1.0-preview.0`. A build stays in progress until EAS says how it went, and the next run
never starts a second one. `shiplane try` publishes an app's update on an EAS branch of its own, and
leaves the app out when its native code changed.
