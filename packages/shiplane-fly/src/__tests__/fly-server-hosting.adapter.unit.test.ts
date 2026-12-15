import { z } from "shiplane/plugin";
import { RecordingShell, TEST_FLOW, testUnit } from "shiplane/testing";
import { describe, expect, it } from "vitest";

import { flyServerHosting } from "../fly-server-hosting.adapter";

const fly = flyServerHosting();

type Folder = Parameters<NonNullable<typeof fly.detect>>[0];

const folder = (files: Record<string, string>): Folder => ({
  dir: "apps/api",
  name: "api",
  files: Object.keys(files),
  has: (file) => file in files,
  read: (file) => files[file] ?? null,
});

describe("recognising an app Fly ships", () => {
  it("given one fly.toml, when init looks at the folder, then it is found with the app the toml names", () => {
    expect(fly.detect?.(folder({ "fly.toml": 'app = "acme-api"\n' }))).toEqual({
      certainty: "found",
      reason: "fly.toml",
      options: { app: "acme-api" },
    });
  });

  it("given a toml per environment, when init looks at the folder, then each environment gets its own app and toml", () => {
    const found = fly.detect?.(
      folder({
        "fly-preview.toml": 'app = "acme-api-preview"\n',
        "fly-production.toml": 'app = "acme-api"\n',
      }),
    );

    expect(found?.options).toEqual({
      app: { preview: "acme-api-preview", production: "acme-api" },
      config: { preview: "fly-preview.toml", production: "fly-production.toml" },
    });
  });

  it("given tomls named by the repository's own environments, when init looks at the folder, then those name the map", () => {
    const found = fly.detect?.(
      folder({ "fly-eu-dev.toml": 'app = "a"\n', "fly-live-eu.toml": 'app = "b"\n' }),
    );

    expect(found?.environments).toEqual(["eu-dev", "live-eu"]);
    expect(found?.options).toEqual({
      app: { "eu-dev": "a", "live-eu": "b" },
      config: { "eu-dev": "fly-eu-dev.toml", "live-eu": "fly-live-eu.toml" },
    });
  });

  it("given a Dockerfile and no fly.toml, when init looks at the folder, then Fly is only a possibility", () => {
    expect(fly.detect?.(folder({ Dockerfile: "FROM node:24\n" }))?.certainty).toBe("possible");
  });
  it("given a Dockerfile and no fly.toml, when shiplane init scans the app, then it asks for the Fly app and suggests one named after the repository and the folder", () => {
    const at = folder({ Dockerfile: "FROM node:24\n" });

    const found = fly.detect?.(at);
    const asked = fly.questions?.(at, found?.options ?? {}, "acme");

    expect(found).toEqual({ certainty: "possible", reason: "Dockerfile", options: {} });
    expect(asked).toEqual([{ key: "app", message: "Fly app?", initial: "acme-api" }]);
  });

  it("given a fly.toml that names no app, when shiplane init scans the app, then it still asks for the Fly app", () => {
    const at = folder({ "fly.toml": 'primary_region = "fra"\n' });

    const found = fly.detect?.(at);

    expect(found?.options).toEqual({ app: undefined });
    expect(fly.questions?.(at, found?.options ?? {}, "acme")).toHaveLength(1);
  });

  it("given a fly.toml that names its app, when shiplane init scans the app, then it asks nothing more", () => {
    const at = folder({ "fly.toml": 'app="acme-api"\nprimary_region = "fra"\n' });

    const found = fly.detect?.(at);

    expect(found?.options).toEqual({ app: "acme-api" });
    expect(fly.questions?.(at, found?.options ?? {}, "acme")).toEqual([]);
  });

  it("given only a preview toml, when shiplane init scans the app, then that toml configures a single Fly app", () => {
    const found = fly.detect?.(
      folder({ "fly-preview.toml": 'app =  "acme-api-preview"\n', Dockerfile: "FROM node:24\n" }),
    );

    expect(found).toEqual({
      certainty: "found",
      reason: "fly-preview.toml",
      options: { app: "acme-api-preview", config: "fly-preview.toml" },
    });
  });

  it("given a toml per environment, one with a commented-out app line, when shiplane init scans the app, then it names both tomls and reads each live app name", () => {
    const found = fly.detect?.(
      folder({
        "fly-production.toml": 'app = "acme-api"\n',
        "fly-preview.toml": '# app = "old"\napp = "acme-api-preview"\n',
      }),
    );

    expect(found?.reason).toBe("fly-preview.toml, fly-production.toml");
    expect(found?.options).toMatchObject({
      app: { preview: "acme-api-preview", production: "acme-api" },
    });
  });

  it("given only a backup and a renamed toml next to a Dockerfile, when shiplane init scans the app, then Fly is only a possibility", () => {
    const found = fly.detect?.(
      folder({
        "fly.toml.bak": 'app = "acme-api"\n',
        "legacy-fly.toml": 'app = "acme-legacy"\n',
        Dockerfile: "FROM node:24\n",
      }),
    );

    expect(found?.certainty).toBe("possible");
  });
});

describe("checking this machine can deploy to Fly", () => {
  it("given an app shipped with Fly, when shiplane doctor checks the machine, then it checks flyctl is signed in, offers flyctl auth login, and says how a runner installs flyctl and signs in", () => {
    expect(fly.requirements?.(testUnit("api", { module: "backend-service" }))).toEqual([
      {
        label: "flyctl",
        check: { command: "flyctl", args: ["auth", "whoami"] },
        fix: { command: "flyctl", args: ["auth", "login"] },
        install: {
          command: { command: "sh", args: ["-c", "curl -fsSL https://fly.io/install.sh | sh"] },
          path: "$HOME/.fly/bin",
        },
        secrets: ["FLY_API_TOKEN"],
        tools: [expect.objectContaining({ name: "flyctl", minimum: "0.1.0" })],
      },
    ]);
  });

  it("given build secrets, when shiplane doctor checks the ship workflow, then the workflow must pass each one, and signing in checks none", () => {
    const unit = testUnit("api", {
      module: "backend-service",
      options: { app: "acme-api", buildSecrets: ["SENTRY_AUTH_TOKEN", "POSTHOG_API_KEY"] },
    });

    expect(fly.passes?.(unit)).toEqual(["SENTRY_AUTH_TOKEN", "POSTHOG_API_KEY"]);
    expect(fly.requirements?.(unit).flatMap(({ secrets = [] }) => secrets)).toEqual([
      "FLY_API_TOKEN",
    ]);
  });
});

describe("writing a Fly unit file with editor help", () => {
  it("given a unit file opened in an editor, when the editor reads the fly plugin's schema, then each key explains what it is for", () => {
    const keys = z.toJSONSchema(fly.settings, { io: "input" }).properties ?? {};
    const described = Object.fromEntries(
      Object.entries(keys).map(([key, property]) => [
        key,
        typeof property === "object" ? property.description : undefined,
      ]),
    );

    expect(fly.name).toBe("fly");
    expect(described).toEqual({
      app: "The Fly app, per environment",
      config: "Its fly.toml, relative to the unit's folder",
      dockerfile: "Relative to the unit's folder; the image builds from the repository root",
      url: "Where it answers, for other units to read",
      buildSecrets: "Variables its image build reads as secrets, passed by name when set",
    });
  });
});

describe("deploying to Fly", () => {
  const port = fly.create({ root: "/repo", shell: new RecordingShell() });

  it("given build secrets, when the deploy job is built, then each is passed by name and never by value", () => {
    const unit = testUnit("api", { module: "backend-service" });
    const [job] = port.jobs({
      flow: TEST_FLOW,
      unit,
      tag: "api@1.0.0",
      environment: "preview",
      commit: "abc1234",
      defaultBranch: "main",
      options: {
        app: "acme-api-preview",
        config: "fly.toml",
        dockerfile: "Dockerfile",
        buildSecrets: ["SENTRY_AUTH_TOKEN"],
      },
    });

    expect(job?.local[0]?.secrets).toEqual([{ flag: "--build-secret", name: "SENTRY_AUTH_TOKEN" }]);
    expect(job?.record).toBe(true);
  });

  it("given a unit file that sets only its app, when the app ships to preview, then flyctl deploys that app by name, whatever the unit's fly.toml says", () => {
    const unit = testUnit("api", { module: "backend-service", dir: "apps/api" });
    const options = fly.settings.parse({ app: "acme-api-preview" });

    const [job] = port.jobs({
      flow: TEST_FLOW,
      unit,
      tag: "api@1.0.0",
      environment: "preview",
      commit: "abc1234",
      defaultBranch: "main",
      options,
    });

    expect(job).toEqual({
      label: "deploy api@1.0.0 to acme-api-preview (Fly)",
      local: [
        {
          command: "flyctl",
          args: [
            "deploy",
            "--remote-only",
            "--app",
            "acme-api-preview",
            "--config",
            "apps/api/fly.toml",
            "--dockerfile",
            "apps/api/Dockerfile",
          ],
          secrets: [],
        },
      ],
      ci: { ref: "api@1.0.0" },
      record: true,
    });
  });
});

describe("what a Fly deploy record names", () => {
  const targetOf = (options: Record<string, unknown>) =>
    fly.create({ root: "/repo", shell: new RecordingShell() }).target?.({
      flow: TEST_FLOW,
      unit: testUnit("api", { module: "backend-service" }),
      tag: "api@1.0.0",
      environment: "preview",
      commit: "abc1234",
      defaultBranch: "main",
      options: fly.settings.parse({ app: "acme-api-preview", ...options }),
    });

  it("given a unit with no address of its own, when it ships, then the record holds the app and its fly.dev address", () => {
    expect(targetOf({})).toEqual({
      name: "acme-api-preview",
      url: "https://acme-api-preview.fly.dev",
    });
  });

  it("given a unit with its own address, when it ships, then the record holds that one", () => {
    expect(targetOf({ url: "https://api.acme.com" })?.url).toBe("https://api.acme.com");
  });
});
