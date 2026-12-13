// The plain Starlight site the docs are checked against: the same Starlight as arnaud-zg.github.io,
// with every internal link and #anchor validated. Its pages come from `pnpm docs`.
import fs from "node:fs";
import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";
import starlightLinksValidator from "starlight-links-validator";

const sidebar = JSON.parse(fs.readFileSync(new URL("./sidebar.json", import.meta.url), "utf8"));

export default defineConfig({
  site: "https://arnaud-zg.github.io",
  base: "/js-packages",
  integrations: [
    starlight({
      title: "js-packages",
      sidebar,
      plugins: [starlightLinksValidator()],
    }),
  ],
});
