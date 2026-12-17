import { describe, expect, it } from "bun:test";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { assetName, platforms } from "../scripts/build-common.mjs";

type Step = {
  name: string;
  id?: string;
  run?: string;
  uses?: string;
  env?: Record<string, string>;
  with?: Record<string, string | boolean | number>;
};

type Job = { steps: Step[]; if?: string; permissions?: Record<string, string> };

function workflow(name: string) {
  return Bun.YAML.parse(readFileSync(`.github/workflows/${name}.yml`, "utf8")) as {
    jobs: Record<string, Job>;
    on: { pull_request: { paths: string[] } };
    concurrency?: { "cancel-in-progress": boolean };
  };
}

const ci = workflow("ci");
const pages = workflow("pages");
const preview = workflow("preview");
const release = workflow("release");
const nightly = workflow("nightly-release");
const workflows = { ci, pages, preview, release, nightly };

function script(job: Job, name: string) {
  const run = job.steps.find((step) => step.name === name)?.run;
  if (!run) throw new Error(`Missing script: ${name}`);
  return run;
}

function bash(input: string, flag = "-e") {
  const result = spawnSync("bash", [flag], { input, encoding: "utf8" });
  expect(result.status, `${result.error ?? result.stderr}\n${input}`).toBe(0);
  return result.stdout.trim().split(/\r?\n/);
}

function checkUpload(steps: Step[], step: Step, prerelease: boolean) {
  const tag = prerelease ? "NIGHTLY_TAG" : "RELEASE_TAG";
  expect(step.with?.draft).toBe(true);
  expect(step.with?.prerelease ?? false).toBe(prerelease);
  expect(step.with?.tag_name).toBe(`\${{ env.${tag} }}`);
  const files = String(step.with?.files).split("\n");
  expect(files.filter((file) => file.startsWith("dist/exe/")).sort()).toEqual(
    platforms.map((platform) => `dist/exe/${assetName(platform)}`).sort()
  );
  for (const asset of ["dist/index.html", "dist/openapi-to-document.js"]) {
    expect(files).toContain(asset);
  }
  const publish = steps
    .slice(steps.indexOf(step) + 1)
    .find(({ run }) => run?.includes("gh release edit"));
  expect(publish?.run?.trim()).toBe(
    `gh release edit "$${tag}" --draft=false${prerelease ? " --prerelease" : ""}`
  );
}

describe("GitHub Actions workflows", () => {
  it("rebuilds previews for converter and build source changes", () => {
    const paths = preview.on.pull_request.paths.map((pattern) => new Bun.Glob(pattern));
    for (const pattern of ["src/**/*", "scripts/build*.mjs"]) {
      for (const file of new Bun.Glob(pattern).scanSync({ onlyFiles: true })) {
        const path = file.replaceAll("\\", "/");
        if (path === "scripts/build-exe.mjs") continue;
        expect(
          paths.some((glob) => glob.match(path)),
          path
        ).toBe(true);
      }
    }
  });

  it("run blocks should be valid bash scripts", () => {
    const blocks: string[] = [];
    for (const [file, workflow] of Object.entries(workflows)) {
      for (const job of Object.values(workflow.jobs)) {
        for (const { name, run } of job.steps) {
          if (run) blocks.push(`# ${file}: ${name}\n(\n${run}\n)`);
        }
      }
    }
    expect(blocks.length).toBeGreaterThan(0);
    bash(blocks.join("\n"), "-n");
  }, 15_000);

  it("uploads assets to drafts before publishing the matching release", () => {
    for (const [file, workflow] of Object.entries(workflows)) {
      const prerelease = file === "nightly";
      const uploads = Object.values(workflow.jobs).flatMap(({ steps }) =>
        steps
          .filter(
            (step) => step.uses?.startsWith("softprops/action-gh-release@") && step.with?.files
          )
          .map((step) => ({ step, steps }))
      );
      expect(uploads, file).toHaveLength(prerelease || file === "release" ? 1 : 0);
      for (const { step, steps } of uploads) checkUpload(steps, step, prerelease);
    }
  });

  it("CI should validate the Gradle plugin", () => {
    const content = readFileSync(join(process.cwd(), ".github/workflows/ci.yml"), "utf8");

    expect(content).toContain("uses: actions/setup-java@v5");
    expect(content).toContain('java-version: "17"');
    expect(content).toContain("gradle-plugin/gradle/wrapper/gradle-wrapper.properties");
    expect(content).toContain("./gradle-plugin/gradlew -p gradle-plugin check");
  });

  it("installs Chromium before CI and nightly tests", () => {
    for (const job of [ci.jobs.build, nightly.jobs.nightly]) {
      const runs = job.steps.map(({ run }) => run);
      const install = runs.indexOf("bunx playwright install --with-deps chromium");
      expect(install).toBeGreaterThanOrEqual(0);
      expect(runs.indexOf("bun test")).toBeGreaterThan(install);
    }
  });

  it("pages workflow should deploy only the successful Build and Test artifact", () => {
    const pagesContent = readFileSync(join(process.cwd(), ".github/workflows/pages.yml"), "utf8");
    const ciContent = readFileSync(join(process.cwd(), ".github/workflows/ci.yml"), "utf8");

    expect(pages.concurrency?.["cancel-in-progress"]).toBe(false);
    expect(pagesContent).toContain("workflow_run:");
    expect(pagesContent).toContain("workflows: [Build and Test]");
    expect(pagesContent).toContain("types: [completed]");
    expect(pagesContent).toContain("branches: [main]");
    expect(pagesContent).toContain("github.event.workflow_run.conclusion == 'success'");
    expect(pagesContent).toContain("github.event.workflow_run.event == 'push'");
    expect(pagesContent).not.toContain("workflow_dispatch:");
    expect(pagesContent).not.toContain("\n  push:\n");
    expect(pagesContent).toContain("uses: actions/download-artifact@v4");
    expect(pagesContent).toContain("github-token: $" + "{{ secrets.GITHUB_TOKEN }}");
    expect(pagesContent).toContain("run-id: $" + "{{ github.event.workflow_run.id }}");
    expect(pagesContent).toContain("name: dist");
    expect(ciContent).toContain(
      "if: github.event_name == 'push' && github.ref == 'refs/heads/main'"
    );
    expect(ciContent).toContain("name: dist");
    expect(pagesContent).toContain("Deploy Pages to gh-pages");
    expect(pagesContent).toContain("actions: read");
    expect(pagesContent).toContain("contents: write");
    expect(pagesContent).toContain("git fetch --depth=1 origin gh-pages");
    expect(pagesContent).toContain("git push origin HEAD:gh-pages");
    expect(pagesContent).toContain("! -name preview ! -name CNAME");
    expect(pagesContent).not.toContain("actions/deploy-pages");
    expect(pagesContent).not.toContain("actions/upload-pages-artifact");
  });

  it("preview workflow should deploy without waiting for Build and Test", () => {
    const content = readFileSync(join(process.cwd(), ".github/workflows/preview.yml"), "utf8");

    expect(content).toContain("pull_request:");
    expect(content).toContain("- '.github/workflows/preview.yml'");
    expect(content).not.toContain("workflow_run:");
    expect(content).not.toContain("workflows: [Build and Test]");
    expect(preview.jobs["comment-preview"].permissions).toMatchObject({
      issues: "write",
      "pull-requests": "write",
    });
    for (const name of ["comment-preview", "deploy-preview", "cleanup"]) {
      expect(preview.jobs[name].if).toContain("github.event.pull_request.head.repo.fork == false");
    }
  });

  it.each([1, 12345])(
    "creates and updates matching preview and download URLs for PR #%i",
    async (number) => {
      const source = preview.jobs["comment-preview"].steps[0].with?.script;
      const dir = `preview/pr-${number}`;
      for (const name of ["deploy-preview", "cleanup"]) {
        const step = preview.jobs[name].steps.find(({ env }) => env?.PREVIEW_DIR);
        expect(
          step?.env?.PREVIEW_DIR.replace(`\${{ github.event.pull_request.number }}`, String(number))
        ).toBe(dir);
        expect(step?.run).toContain('rm -rf "$PREVIEW_DIR"');
      }
      for (const base of [undefined, "  ", " https://example.org/docs/// "]) {
        const context = {
          repo: { owner: "owner", repo: "project" },
          issue: { number },
          runId: number + 100,
        };
        const env = { ARTIFACT_ID: String(number + 200), PAGES_BASE_URL: base };
        const comments: { id: number; body: string }[] = [];
        const issues = {
          listComments: () => ({ data: comments }),
          createComment: ({ body, issue_number }: { body: string; issue_number: number }) => {
            expect(issue_number).toBe(number);
            comments.push({ id: 42, body });
          },
          updateComment: ({ body, comment_id }: { body: string; comment_id: number }) => {
            expect(comment_id).toBe(42);
            comments[0].body = body;
          },
        };
        for (let attempt = 0; attempt < 2; attempt++) {
          await runInNewContext(`(async () => {${source}})()`, {
            context,
            process: { env },
            github: { rest: { issues } },
          });
          expect(comments).toHaveLength(1);
          const root = base?.trim()
            ? "https://example.org/docs"
            : "https://owner.github.io/project";
          expect(comments[0].body).toContain(
            `](${root}/${dir}/?url=https://petstore3.swagger.io/api/v3/openapi.json)`
          );
          expect(comments[0].body).toContain(
            `](https://github.com/owner/project/actions/runs/${context.runId}/artifacts/${env.ARTIFACT_ID})`
          );
          context.runId++;
          env.ARTIFACT_ID = String(number + 201);
        }
      }
    }
  );

  it("release and nightly workflows should inject the build date automatically", () => {
    const releaseWorkflowFiles = [
      ".github/workflows/release.yml",
      ".github/workflows/nightly-release.yml",
    ];

    for (const file of releaseWorkflowFiles) {
      const content = readFileSync(join(process.cwd(), file), "utf8");

      expect(content, `${file} should calculate the UTC build date`).toContain(
        "OTD_BUILD_DATE=$(date -u +%F)"
      );
      expect(content, `${file} should export the build date to later build steps`).toContain(
        'echo "OTD_BUILD_DATE=$OTD_BUILD_DATE"'
      );
    }
  });

  it("creates only missing manual tags and checks out the selected tag", () => {
    const job = release.jobs.release;
    expect(job.steps[0].with?.["fetch-depth"]).toBe(0);
    const cases = ["push", "workflow_dispatch"].flatMap((event) =>
      [0, 1].map((missing) => ({ event, missing }))
    );
    const traces = cases.map(
      ({ event, missing }, i) => `(
      GITHUB_EVENT_NAME=${event}
      RELEASE_TAG=v1.0.${i}
      git() {
        case "$1" in
          config) return 0 ;;
          rev-parse) [[ "$*" == "rev-parse --verify --quiet refs/tags/$RELEASE_TAG" ]] && return ${missing} ;;
          *) echo "$*" ;;
        esac
      }
      ${script(job, "Ensure release tag exists")}
    )`
    );
    expect(bash(traces.join("\n"))).toEqual(
      cases.flatMap(({ event, missing }, i) => [
        "fetch --force --tags origin",
        ...(event === "workflow_dispatch" && missing
          ? [`tag v1.0.${i}`, `push origin refs/tags/v1.0.${i}`]
          : []),
        `checkout --detach v1.0.${i}`,
      ])
    );
  });

  it("nightly release should skip tag creation when the latest nightly tag targets HEAD", () => {
    expect(nightly.jobs.changes.steps[0].with?.["fetch-depth"]).toBe(0);
    expect(nightly.jobs.changes.steps.map((step) => step.id)).toContain("nightly-change-check");
    expect(nightly.jobs.nightly.if).toBe("needs.changes.outputs.should_release == 'true'");
    const cases = ["abc", "def"].flatMap((head) =>
      ["", "abc", "def"].map((previous) => ({ head, previous }))
    );
    const checks = cases.map(
      ({ head, previous }) => `(
      git() {
        case "$1" in
          for-each-ref) echo "${previous && "nightly-1"}" ;;
          rev-list) [[ "$*" == "rev-list -n 1 nightly-1" ]] && echo "${previous}" ;;
          rev-parse) echo ${head} ;;
        esac
      }
      ${script(nightly.jobs.changes, "Check for nightly changes")}
    ) > /dev/null`
    );
    expect(
      bash(`GITHUB_OUTPUT=$(mktemp)
      trap 'unlink "$GITHUB_OUTPUT"' EXIT
      ${checks.join("\n")}
      while read -r line; do echo "$line"; done < "$GITHUB_OUTPUT"`)
    ).toEqual(cases.map(({ head, previous }) => `should_release=${head !== previous}`));
  });
});
