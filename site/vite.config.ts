import { plugin } from "effect/ui/html/HtmlServerVite";
import { defineConfig, type Plugin } from "vite";

import { siteConfig } from "./src/config.ts";

const stripTrailingSlash = (): Plugin => ({
  configureServer(server) {
    return () => {
      server.middlewares.use((request, _response, next) => {
        const url = request.url;
        if (url !== undefined) {
          const [pathname, query] = url.split("?");
          if (
            pathname !== undefined &&
            pathname !== "/" &&
            pathname.endsWith("/")
          ) {
            const withoutSlash = pathname.replace(/\/+$/, "");
            const rewritten =
              query === undefined ? withoutSlash : `${withoutSlash}?${query}`;
            request.url = rewritten;
            request.originalUrl = rewritten;
          }
        }
        next();
      });
    };
  },
  name: "docs-strip-trailing-slash",
});

export default defineConfig({
  base: siteConfig.basePath,
  build: {
    emptyOutDir: true,
    outDir: "dist",
  },
  plugins: [stripTrailingSlash(), plugin({ entry: "/src/entry.server.ts" })],
  root: import.meta.dirname,
});
