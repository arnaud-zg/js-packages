import { describe, expect, it } from "vitest";

import { notifyFeature } from "../../../../packages/shiplane/examples/notify-feature";

const environments = ["preview", "production"];

describe("the feature the Plugins page writes", () => {
  it("given a step releasePath does not name, when shiplane checks it, then it names the environments there are", () => {
    const notify = notifyFeature({ on: ["prodution"] });

    expect(notify.check?.({ environments })).toBe(
      "notify names prodution: the release ships to preview, production",
    );
  });

  it("given only steps releasePath names, when shiplane checks it, then it has nothing to say", () => {
    const notify = notifyFeature({ on: ["production"] });

    expect(notify.check?.({ environments })).toBeNull();
  });
});
