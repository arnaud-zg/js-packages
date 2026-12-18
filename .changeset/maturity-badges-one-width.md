---
"maturity-score": patch
---

Every badge has the same width, set by the widest level. The name sits on the left, and the XP steps
sit in a column after the widest name, all filled at the top level. The steps are drawn boxes, so no
font can stretch or crop them. The icon sits in its own box. `badgeSvg({ colors, width })` takes a
palette by name, such as `"accessible"`, or your own colours; `width: "own"` sizes a badge shown
alone.
