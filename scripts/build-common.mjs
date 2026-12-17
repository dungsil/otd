import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const version =
  process.env.OTD_VERSION ??
  JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;
const date = process.env.OTD_BUILD_DATE ?? new Date().toISOString().slice(0, 10);
const defines = [
  "--define",
  `OTD_VERSION=${JSON.stringify(version)}`,
  "--define",
  `OTD_BUILD_DATE=${JSON.stringify(date)}`,
];

export function build(entry, ...args) {
  const flags = entry === "src/index.ts" ? defines : [];
  const result = spawnSync("bun", ["build", entry, ...args, ...flags], { stdio: "inherit" });
  if (result.error) console.error(`Failed to build ${entry}:`, result.error);
  return result.status ?? 1;
}

export const platforms = ["linux-x64", "linux-arm64", "darwin-x64", "darwin-arm64", "windows-x64"];
export const assetName = (platform) =>
  `otd-${platform}${platform.startsWith("windows-") ? ".exe" : ""}`;
