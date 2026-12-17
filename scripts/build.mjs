import { copyFileSync } from "node:fs";
import { build } from "./build-common.mjs";

const status =
  build("src/index.ts", "--outdir", "dist", "--target", "node") ||
  build(
    "src/static/openapi-browser.ts",
    "--target",
    "browser",
    "--outfile",
    "dist/openapi-to-document.js"
  );
if (status) process.exit(status);
copyFileSync("src/static/index.html", "dist/index.html");
