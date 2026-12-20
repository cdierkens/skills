export const docsDeployConfig = {
  domain: "skills.dierkens.dev",
  rootDir: "site",
  stackName: "ChrisSkillsDocs",
  websiteId: "Website",
} as const;

export interface DocsStackOutput<Url> {
  readonly url: Url;
}

export interface DocsWebsiteProps {
  readonly domain: string;
  readonly rootDir: string;
}

export function docsStackOutput<Url>(
  website: DocsStackOutput<Url>,
): DocsStackOutput<Url> {
  return { url: website.url };
}

export function docsWebsiteProps(): DocsWebsiteProps {
  return {
    domain: docsDeployConfig.domain,
    rootDir: docsDeployConfig.rootDir,
  };
}
