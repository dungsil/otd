import { assetName, build, platforms } from "./build-common.mjs";

// 한 대상이 실패해도 나머지 대상을 빌드해 실패 목록을 한 번에 보여 준다.
const failed = platforms.filter((platform) => {
  const output = `dist/exe/${assetName(platform)}`;
  console.log(`Building ${output} (bun-${platform})...`);
  return build("src/index.ts", "--compile", "--target", `bun-${platform}`, "--outfile", output);
});
if (failed.length) {
  console.error(`Failed to build: ${failed.join(", ")}`);
  process.exit(1);
}
console.log("\nAll executables built in dist/exe/");
