import { describe, expect, it } from "@effect/vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { siteConfig } from "../../site/src/config";
import {
  docsDeployConfig,
  docsStackOutput,
  docsWebsiteProps,
} from "../../site/src/deploy-config";

const root = process.cwd();
const forbiddenDeployCommand = ["alchemy", "deploy"].join(" ");

function isAllowlisted(file: string): boolean {
  return (
    /\.mdx?$/i.test(file) ||
    (file.startsWith("docs/reports/") && file.endsWith(".report.json")) ||
    file.startsWith("site/src/content/") ||
    file === "site/src/pages/reference.ts"
  );
}

function isScannedFile(file: string): boolean {
  if (isAllowlisted(file)) return false;
  return /\.(?:[cm]?[jt]sx?|json|ya?ml)$/i.test(file);
}

function repoFiles(): string[] {
  return execFileSync(
    "git",
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    { cwd: root, encoding: "utf8" },
  )
    .split("\0")
    .filter((file) => file !== "");
}

describe("docs deploy config", () => {
  it("exposes site rootDir, custom domain, and stack URL output shape", () => {
    expect(docsDeployConfig.rootDir).toBe("site");
    expect(docsDeployConfig.domain).toBe("skills.dierkens.dev");
    expect(docsDeployConfig.domain).toBe(new URL(siteConfig.canonicalUrl).hostname);
    expect(docsDeployConfig.stackName.length).toBeGreaterThan(0);
    expect(docsDeployConfig.websiteId.length).toBeGreaterThan(0);
    expect(docsWebsiteProps()).toEqual({
      domain: "skills.dierkens.dev",
      rootDir: "site",
    });
    expect(docsStackOutput({ url: "https://skills.dierkens.dev" })).toEqual({
      url: "https://skills.dierkens.dev",
    });
  });

  it("wires the root Alchemy stack to Cloudflare.Website.EffectUI and site typecheck", () => {
    const stackSource = readFileSync(join(root, "alchemy.run.ts"), "utf8");
    expect(stackSource).toContain('from "alchemy"');
    expect(stackSource).toContain('from "@alchemy.run/cloudflare"');
    expect(stackSource).toContain("docsDeployConfig.websiteId");
    expect(stackSource).toContain("docsWebsiteProps()");
    expect(stackSource).toContain("Cloudflare.Website.EffectUI(");
    expect(stackSource).toContain("Alchemy.Stack(");
    expect(stackSource).toContain("Cloudflare.providers()");
    expect(stackSource).toContain("Cloudflare.state()");
    expect(stackSource).toContain("yield* Website");
    expect(stackSource).toContain("docsStackOutput(worker)");
    expect(stackSource).not.toContain(forbiddenDeployCommand);

    const siteTsconfig = readFileSync(
      join(root, "site", "tsconfig.json"),
      "utf8",
    );
    expect(siteTsconfig).toContain('"../alchemy.run.ts"');
  });

  it("has no tracked executable or config source invoking the manual deploy command", () => {
    const files = repoFiles();
    const scanned = files.filter(isScannedFile);
    expect(scanned).toContain("package.json");
    expect(scanned).toContain("alchemy.run.ts");
    expect(scanned).toContain("site/src/deploy-config.ts");
    expect(scanned).toContain("site/vite.config.ts");
    expect(scanned).toContain("vitest.config.ts");
    expect(scanned).toContain("tsdown.config.ts");
    expect(scanned).toContain("eslint.config.js");
    expect(scanned).toContain(".github/workflows/ci.yml");
    expect(scanned).not.toContain("README.md");
    expect(scanned).not.toContain("docs/reports/implement-ticket-28.report.json");

    const violations = scanned.filter((file) =>
      readFileSync(join(root, file), "utf8").includes(forbiddenDeployCommand),
    );
    expect(violations).toEqual([]);
  });

  it("uses root Alchemy devDependencies and does not define a deploy script", () => {
    const packageJson = readFileSync(join(root, "package.json"), "utf8");
    expect(packageJson).toContain('"alchemy": "2.0.0-beta.88"');
    expect(packageJson).toContain(
      '"@alchemy.run/cloudflare": "2.0.0-beta.88"',
    );
    expect(packageJson).toContain(
      '"@alchemy.run/frontend-frameworks": "2.0.0-beta.88"',
    );
    expect(packageJson).toContain('"@cloudflare/workers-types":');
    expect(packageJson).not.toContain('"docs:deploy"');
    expect(packageJson).not.toContain(forbiddenDeployCommand);
  });
});
