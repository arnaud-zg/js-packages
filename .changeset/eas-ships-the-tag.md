---
"@shiplane/eas": minor
---

Breaking: **a mobile app's users get the version that was tested.** `shiplane promote` ships its
tag, not `main`, and asks EAS which binary users have: an update when it can run this code, else a
build. A build chosen when the version was made is a build for users too. `promote mobile@3.0.0`
goes back with an update, and says to release a fix when the native code changed since.
