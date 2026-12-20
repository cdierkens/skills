export const siteConfig = {
  basePath: "/",
  canonicalUrl: "https://skills.dierkens.dev",
  repositoryBranch: "main",
  repositoryUrl: "https://github.com/cdierkens/skills",
} as const;

export function canonicalPageUrl(path: string): string {
  if (path === "/") return `${siteConfig.canonicalUrl}/`;
  const suffix = path.startsWith("/") ? path : `/${path}`;
  return `${siteConfig.canonicalUrl}${suffix}`;
}

export function githubDocUrl(path: string): string {
  const clean = path.replace(/^\/+/, "");
  return `${siteConfig.repositoryUrl}/blob/${siteConfig.repositoryBranch}/${clean}`;
}
