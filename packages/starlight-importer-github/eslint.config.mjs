import tseslint from "typescript-eslint";

import rootConfig from "../../eslint.config.mjs";

/**
 * @type {import('typescript-eslint').Config}
 */
export default tseslint.config(
  rootConfig,
  // The check site's generated files: pages, sidebar and Astro's own.
  { ignores: ["site/.astro/**", "site/dist/**"] },
  {
    files: ["**/*.{js,ts}"],
    ignores: ["dist/**"],
  },
);
