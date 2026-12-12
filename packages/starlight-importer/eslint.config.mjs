import tseslint from "typescript-eslint";

import rootConfig from "../../eslint.config.mjs";

/**
 * @type {import('typescript-eslint').Config}
 */
export default tseslint.config(rootConfig, {
  files: ["**/*.{js,ts}"],
  ignores: ["dist/**"],
});
