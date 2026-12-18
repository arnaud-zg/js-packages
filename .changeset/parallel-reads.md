---
"shiplane": patch
"@shiplane/git": patch
"@shiplane/npm": patch
---

Reading what each step runs takes about half the time. Git and changesets are read while GitHub
answers, the tags are fetched once per read, and two reads at once share one fetch. A version
approved on npmjs.com while shiplane checks it now counts as published, no longer as refused.
