import { fakeContext, questContract, sampleSubject } from "maturity-score/testing";

import { changelog } from "../changelog.quest";

questContract("changelog", () => changelog(), {
  subject: sampleSubject({ id: "tidy", names: ["tidy"] }),
  context: fakeContext({ run: { "git tag --list tidy@*": "2026-09-02T10:00:00Z tidy@0.1.0" } }),
});
