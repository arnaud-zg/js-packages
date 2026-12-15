import type { CodeHostPort, SourceControlPort } from "shiplane";
import type { CatalogEntry } from "shiplane/plugin";
import { z } from "shiplane";
import { adapterEntry, featureEntry, serviceIn } from "shiplane/plugin";

import { gitHubActionsCiPipeline } from "./github-actions-ci-pipeline.adapter";
import { gitHubCodeHost } from "./github-code-host.adapter";
import { releaseCommentPresets } from "./issues";
import { projectBoard } from "./project-board.feature";
import { projectBoardOptions } from "./project-board.options";
import { releaseComments } from "./release-comments.feature";

type PresetName = keyof typeof releaseCommentPresets;

/**
 * What a shiplane.yml names from this plugin: `codeHost: github`, `ciPipeline: github-actions`,
 * and the `release-comments` feature.
 */
export const catalog: readonly CatalogEntry[] = [
  adapterEntry({
    name: "github",
    port: "codeHost",
    description: "Pull requests, releases and deploy records on GitHub, through the gh CLI",
    options: z.object({}),
    make: () => gitHubCodeHost(),
  }),
  adapterEntry({
    name: "github-actions",
    port: "ciPipeline",
    description: "Ships through a GitHub Actions workflow, through the gh CLI",
    options: z.object({
      shipWorkflow: z
        .string()
        .optional()
        .describe("The workflow a ship through CI dispatches: ship.yml by default"),
    }),
    make: (options) => gitHubActionsCiPipeline(options),
  }),
  featureEntry({
    name: "release-comments",
    description: "Comments on each pull request and issue a ship releases",
    options: z.object({
      apps: z
        .array(z.string())
        .optional()
        .describe("The apps whose ships comment; every app when absent"),
      comment: z
        .union([
          z.enum(Object.keys(releaseCommentPresets) as [PresetName, ...PresetName[]]),
          z.object({ pr: z.string(), issue: z.string() }),
        ])
        .optional()
        .describe(
          `The comment's text: a ready-made one (${Object.keys(releaseCommentPresets).join(", ")}), or { pr, issue } with {versions}, {environment}, {prs}, {links} and {packages}. Unset: the one-line comment`,
        ),
      commentOnReleasesTo: z
        .array(z.string())
        .optional()
        .describe(
          "The steps whose releases post comments: these and no other. One comment per pull request for its test versions, edited at each step, and one for its release; issues only hear at the last step. Unset: the last step only",
        ),
    }),
    slots: {
      codeHost: { port: "codeHost" },
      sourceControl: { port: "sourceControl" },
    },
    make: ({ apps, comment, commentOnReleasesTo }, { codeHost, sourceControl }) => {
      if (!codeHost || !sourceControl) {
        throw new Error("release-comments needs a codeHost and a sourceControl");
      }
      return releaseComments({
        codeHost: serviceIn<CodeHostPort>(codeHost),
        sourceControl: serviceIn<SourceControlPort>(sourceControl),
        ...(apps ? { apps } : {}),
        ...(comment
          ? { comment: typeof comment === "string" ? releaseCommentPresets[comment] : comment }
          : {}),
        ...(commentOnReleasesTo ? { commentOnReleasesTo } : {}),
      });
    },
  }),
  featureEntry({
    name: "project-board",
    description:
      "Moves each issue a ship carries on a GitHub project, and keeps its statuses in step",
    options: projectBoardOptions,
    slots: {
      codeHost: { port: "codeHost" },
      sourceControl: { port: "sourceControl" },
    },
    make: (options, { codeHost, sourceControl }) => {
      if (!codeHost || !sourceControl) {
        throw new Error("project-board needs a codeHost and a sourceControl");
      }
      return projectBoard({
        codeHost: serviceIn<CodeHostPort>(codeHost),
        sourceControl: serviceIn<SourceControlPort>(sourceControl),
        ...options,
      });
    },
  }),
];
